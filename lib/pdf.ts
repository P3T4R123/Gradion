import PDFDocument from "pdfkit/js/pdfkit.standalone";
import { getPublicAppSettings } from "@/lib/app-settings";

type PdfOptions = {
  title: string;
  subtitle?: string;
  lines: Array<{ label: string; value: string }>;
  table?: {
    title?: string;
    subtitle?: string;
    headers: string[];
    rows: string[][];
    columnWidths?: number[];
    aligns?: Array<"left" | "right" | "center">;
    boldRowIndexes?: number[];
  };
  extraTables?: Array<{
    title: string;
    subtitle?: string;
    headers: string[];
    rows: string[][];
    columnWidths?: number[];
    aligns?: Array<"left" | "right" | "center">;
    boldRowIndexes?: number[];
  }>;
  footerNote?: string;
};

async function companyBrand() {
  const settings = await getPublicAppSettings();
  return {
    name: settings.company_name || settings.app_name,
    address: settings.company_address || "",
    oib: settings.company_oib || ""
  };
}

export async function buildPdfBuffer(options: PdfOptions) {
  const brand = await companyBrand();

  return await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 44, size: "A4" });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk) => chunks.push(chunk as Buffer));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(18).text(brand.name, { align: "left" });
    doc.moveDown(0.2);
    if (brand.address) {
      doc.fontSize(9).fillColor("#475569").text(brand.address);
    }
    if (brand.oib) {
      doc.fontSize(9).fillColor("#475569").text(`OIB: ${brand.oib}`);
    }
    doc.fillColor("#111827");
    doc.moveDown(0.9);

    doc.fontSize(16).text(options.title, { underline: false });
    if (options.subtitle) {
      doc.fontSize(10).fillColor("#475569").text(options.subtitle);
      doc.fillColor("#111827");
    }

    doc.moveDown(0.8);

    options.lines.forEach((line) => {
      doc.fontSize(10).fillColor("#334155").text(`${line.label}: `, { continued: true });
      doc.fontSize(10).fillColor("#0f172a").text(line.value);
    });

    doc.moveDown(0.8);

    const drawTableBlock = (table: {
      title?: string;
      subtitle?: string;
      headers: string[];
      rows: string[][];
      columnWidths?: number[];
      aligns?: Array<"left" | "right" | "center">;
      boldRowIndexes?: number[];
    }) => {
      if (table.title) {
        doc.fontSize(13).fillColor("#0f172a").text(table.title);
        doc.moveDown(0.25);
      }
      if (table.subtitle) {
        doc.fontSize(9).fillColor("#475569").text(table.subtitle);
        doc.moveDown(0.35);
      }

      const startX = doc.x;
      const maxWidth = 520;
      const colCount = Math.max(1, table.headers.length);
      const widthWeights =
        Array.isArray(table.columnWidths) &&
        table.columnWidths.length === colCount &&
        table.columnWidths.every((value) => Number.isFinite(value) && value > 0)
          ? table.columnWidths
          : Array.from({ length: colCount }, (_, index) => (index === 0 ? 3 : 1));
      const widthWeightSum = widthWeights.reduce((acc, value) => acc + value, 0) || colCount;
      const colWidths = widthWeights.map((weight) => (maxWidth * weight) / widthWeightSum);
      const colOffsets = colWidths.reduce<number[]>((acc, width, index) => {
        if (index === 0) {
          acc.push(0);
        } else {
          acc.push(acc[index - 1] + colWidths[index - 1]);
        }
        return acc;
      }, []);
      const bottomEdge = doc.page.height - 64;
      const cellPaddingX = 4;
      const cellPaddingY = 4;
      const minRowHeight = 18;

      const drawHeader = () => {
        const headerY = doc.y;
        doc.fontSize(9).fillColor("#0f172a");
        let headerHeight = minRowHeight;
        table.headers.forEach((header, index) => {
          const width = Math.max(20, colWidths[index] - cellPaddingX * 2);
          const align = table.aligns?.[index] ?? (index === 0 ? "left" : "right");
          const measured = doc.heightOfString(header, { width, align });
          headerHeight = Math.max(headerHeight, measured + cellPaddingY * 2);
        });

        table.headers.forEach((header, index) => {
          const width = Math.max(20, colWidths[index] - cellPaddingX * 2);
          const align = table.aligns?.[index] ?? (index === 0 ? "left" : "right");
          doc.text(header, startX + colOffsets[index] + cellPaddingX, headerY + cellPaddingY, {
            width,
            align
          });
        });

        doc.y = headerY + headerHeight;
        doc
          .strokeColor("#cbd5e1")
          .lineWidth(1)
          .moveTo(startX, doc.y)
          .lineTo(startX + maxWidth, doc.y)
          .stroke();
        doc.moveDown(0.3);
      };

      drawHeader();

      table.rows.forEach((row, rowIndex) => {
        const rowValues = table.headers.map((_, index) => String(row[index] ?? ""));
        const isBoldRow = table.boldRowIndexes?.includes(rowIndex) ?? false;

        doc.font(isBoldRow ? "Helvetica-Bold" : "Helvetica").fontSize(9).fillColor("#334155");
        let rowHeight = minRowHeight;
        rowValues.forEach((value, index) => {
          const width = Math.max(20, colWidths[index] - cellPaddingX * 2);
          const align = table.aligns?.[index] ?? (index === 0 ? "left" : "right");
          const measured = doc.heightOfString(value, { width, align });
          rowHeight = Math.max(rowHeight, measured + cellPaddingY * 2);
        });

        if (doc.y + rowHeight > bottomEdge) {
          doc.addPage();
          drawHeader();
        }

        const rowY = doc.y;
        rowValues.forEach((value, index) => {
          const width = Math.max(20, colWidths[index] - cellPaddingX * 2);
          const align = table.aligns?.[index] ?? (index === 0 ? "left" : "right");
          doc.font(isBoldRow ? "Helvetica-Bold" : "Helvetica").fontSize(9).fillColor("#334155").text(value, startX + colOffsets[index] + cellPaddingX, rowY + cellPaddingY, {
            width,
            align
          });
        });
        doc.y = rowY + rowHeight;
        doc.font("Helvetica");
      });
    };

    if (options.table) {
      drawTableBlock(options.table);
    }

    if (options.extraTables?.length) {
      options.extraTables.forEach((table) => {
        doc.addPage();
        drawTableBlock(table);
      });
    }

    doc.moveDown(1.2);
    doc
      .fontSize(8)
      .fillColor("#64748b")
      .text(options.footerNote || `Generirano iz ${brand.name}`, {
        align: "center"
      });

    doc.end();
  });
}
