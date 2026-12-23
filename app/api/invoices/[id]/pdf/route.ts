import { NextResponse } from "next/server";
import PDFDocument from "pdfkit/js/pdfkit.standalone";
import { createClient, getRequestUser } from "@/lib/supabase/server";
import { checkApiRateLimit, logDownload } from "@/lib/api-guard";
import { getPublicAppSettings } from "@/lib/app-settings";
import { writeAuditLog } from "@/lib/audit";
import { projectIdUsesReverseCharge } from "@/lib/tax";
import { formatDate } from "@/lib/utils/date";
import { formatMoney } from "@/lib/utils/money";
import { invoiceLinesFromRecap, type InvoiceLine } from "@/lib/invoice-lines";

export const runtime = "nodejs";

function toAsciiText(value: string | null | undefined) {
  const source = String(value ?? "");
  return source
    .replace(/Đ/g, "D")
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function drawLine(doc: PDFKit.PDFDocument, y: number) {
  doc
    .save()
    .strokeColor("#cbd5e1")
    .lineWidth(1)
    .moveTo(44, y)
    .lineTo(doc.page.width - 44, y)
    .stroke()
    .restore();
}

async function buildInvoicePdfBuffer(options: {
  companyName: string;
  companyAddress: string;
  companyOib: string;
  projectName: string;
  projectClient: string;
  invoiceNo: string;
  issueDate: string;
  dueDate: string;
  status: string;
  lines: InvoiceLine[];
  formatLineAmount: (amountCents: number) => string;
  netBase: string;
  vatAmount: string;
  totalWithVat: string;
  reverseCharge: boolean;
  note: string;
  comments: string[];
}) {
  return await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 44, size: "A4" });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(chunk as Buffer));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageRight = doc.page.width - 44;
    const contentWidth = pageRight - 44;
    const topY = 44;

    doc.font("Helvetica-Bold").fontSize(20).fillColor("#0f172a").text(options.companyName, 44, topY);
    let leftY = doc.y + 2;
    doc.font("Helvetica").fontSize(10).fillColor("#334155");
    if (options.companyAddress) {
      doc.text(options.companyAddress, 44, leftY, { width: contentWidth * 0.55 });
      leftY = doc.y + 1;
    }
    if (options.companyOib) {
      doc.text(`OIB: ${options.companyOib}`, 44, leftY, { width: contentWidth * 0.55 });
    }

    const rightX = 44 + contentWidth * 0.6;
    doc.font("Helvetica-Bold").fontSize(24).fillColor("#0f172a").text("ACCOUNT", rightX, topY, {
      width: contentWidth * 0.4,
      align: "right"
    });
    doc.font("Helvetica-Bold").fontSize(12).fillColor("#0f172a").text(options.invoiceNo, rightX, topY + 30, {
      width: contentWidth * 0.4,
      align: "right"
    });
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#475569")
      .text(`Status: ${options.status}`, rightX, topY + 48, {
        width: contentWidth * 0.4,
        align: "right"
      });

    const headerBottomY = Math.max(leftY + 18, topY + 74);
    drawLine(doc, headerBottomY);

    const blockTopY = headerBottomY + 14;
    const leftBlockWidth = contentWidth * 0.48;
    const rightBlockWidth = contentWidth * 0.48;
    const rightBlockX = pageRight - rightBlockWidth;

    doc.font("Helvetica-Bold").fontSize(10).fillColor("#0f172a").text("IZDAVATELJ", 44, blockTopY);
    doc.font("Helvetica").fontSize(10).fillColor("#1e293b");
    doc.text(options.companyName, 44, blockTopY + 14, { width: leftBlockWidth });
    if (options.companyAddress) {
      doc.text(options.companyAddress, 44, doc.y + 1, { width: leftBlockWidth });
    }
    if (options.companyOib) {
      doc.text(`OIB: ${options.companyOib}`, 44, doc.y + 1, { width: leftBlockWidth });
    }

    doc.font("Helvetica-Bold").fontSize(10).fillColor("#0f172a").text("KUPAC", rightBlockX, blockTopY, {
      width: rightBlockWidth,
      align: "right"
    });
    doc.font("Helvetica").fontSize(10).fillColor("#1e293b");
    doc.text(options.projectClient || "-", rightBlockX, blockTopY + 14, {
      width: rightBlockWidth,
      align: "right"
    });
    doc.text(options.projectName, rightBlockX, blockTopY + 29, {
      width: rightBlockWidth,
      align: "right"
    });

    const metaY = blockTopY + 64;
    drawLine(doc, metaY - 8);
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#64748b");
    doc.text("Projekt", 44, metaY, { width: 120 });
    doc.text("Date of issue", 250, metaY, { width: 120 });
    doc.text("Due date", 390, metaY, { width: 120 });
    doc.font("Helvetica").fontSize(10).fillColor("#0f172a");
    doc.text(options.projectName, 44, metaY + 12, { width: 180 });
    doc.text(options.issueDate, 250, metaY + 12, { width: 120 });
    doc.text(options.dueDate, 390, metaY + 12, { width: 120 });

    const tableTop = metaY + 38;
    drawLine(doc, tableTop - 8);

    const tableLeft = 44;
    const tableWidth = contentWidth;
    const tableWeights = [0.06, 0.42, 0.08, 0.12, 0.16, 0.16];
    const tableWidths = tableWeights.map((weight) => Math.round(tableWidth * weight));
    tableWidths[tableWidths.length - 1] +=
      tableWidth - tableWidths.reduce((acc, width) => acc + width, 0);
    const tableXs: number[] = [];
    let currentX = tableLeft;
    for (const width of tableWidths) {
      tableXs.push(currentX);
      currentX += width;
    }

    const columns = [
      { label: "Rb", x: tableXs[0], w: tableWidths[0], align: "left" as const },
      { label: "The name of the service", x: tableXs[1], w: tableWidths[1], align: "left" as const },
      { label: "JM", x: tableXs[2], w: tableWidths[2], align: "center" as const },
      { label: "Amount", x: tableXs[3], w: tableWidths[3], align: "right" as const },
      { label: "Net price", x: tableXs[4], w: tableWidths[4], align: "right" as const },
      { label: "Amount net", x: tableXs[5], w: tableWidths[5], align: "right" as const }
    ];

    doc.font("Helvetica-Bold").fontSize(9).fillColor("#334155");
    for (const col of columns) {
      doc.text(col.label, col.x, tableTop, { width: col.w, align: col.align });
    }
    drawLine(doc, tableTop + 14);

    let rowY = tableTop + 20;
    options.lines.forEach((line, index) => {
      const description = toAsciiText(line.description);
      doc.font("Helvetica").fontSize(9).fillColor("#0f172a");
      const height = Math.max(18, doc.heightOfString(description, { width: columns[1].w - 8 }) + 8);
      if (rowY + height > doc.page.height - 160) {
        doc.addPage();
        rowY = 52;
      }
      const cells = [String(index + 1), description, "grupa", "1,00", options.formatLineAmount(line.amountCents), options.formatLineAmount(line.amountCents)];
      cells.forEach((value, cellIndex) => {
        const col = columns[cellIndex];
        doc.text(value, col.x, rowY, { width: col.w - 4, align: col.align });
      });
      rowY += height;
      drawLine(doc, rowY);
      rowY += 5;
    });

    if (rowY > doc.page.height - 145) {
      doc.addPage();
      rowY = 52;
    }
    const totalsTop = rowY + 8;
    const totalsX = 44 + Math.round(contentWidth * 0.56);
    const totalsWidth = pageRight - totalsX;
    const labelWidth = Math.round(totalsWidth * 0.52);
    const valueWidth = totalsWidth - labelWidth;
    const totalRow = (label: string, value: string, y: number, bold = false) => {
      doc
        .font(bold ? "Helvetica-Bold" : "Helvetica")
        .fontSize(bold ? 11 : 10)
        .fillColor(bold ? "#0f172a" : "#334155")
        .text(label, totalsX, y, { width: labelWidth, align: "left" });
      doc
        .font(bold ? "Helvetica-Bold" : "Helvetica")
        .fontSize(bold ? 11 : 10)
        .fillColor(bold ? "#0f172a" : "#0f172a")
        .text(value, totalsX + labelWidth, y, { width: valueWidth, align: "right" });
    };

    totalRow("Total without tax:", options.netBase, totalsTop);
    totalRow(options.reverseCharge ? "VAT is not calculated:" : "+ PDV 25%:", options.vatAmount, totalsTop + 16);
    drawLine(doc, totalsTop + 34);
    totalRow("SVEUKUPNO (EUR):", options.totalWithVat, totalsTop + 40, true);

    let footerY = totalsTop + 72;
    if (footerY > doc.page.height - 115) {
      doc.addPage();
      footerY = 52;
    }
    if (options.reverseCharge) {
      doc.font("Helvetica-Bold").fontSize(9).fillColor("#334155").text("Prijenos porezne obveze:", 44, footerY);
      doc.font("Helvetica").fontSize(9).fillColor("#334155").text("VAT is not calculated based on the transfer of tax liability.", 44, footerY + 12, {
        width: contentWidth
      });
      footerY = doc.y + 8;
    }
    if (options.note) {
      doc.font("Helvetica-Bold").fontSize(9).fillColor("#334155").text("Remark:", 44, footerY);
      doc.font("Helvetica").fontSize(9).fillColor("#334155").text(options.note, 44, footerY + 12, {
        width: contentWidth
      });
      footerY = doc.y + 8;
    }

    if (options.comments.length > 0) {
      doc.font("Helvetica-Bold").fontSize(9).fillColor("#334155").text("Komentari:", 44, footerY);
      footerY += 12;
      for (const comment of options.comments.slice(0, 3)) {
        doc.font("Helvetica").fontSize(9).fillColor("#334155").text(`- ${comment}`, 44, footerY, {
          width: contentWidth
        });
        footerY = doc.y + 3;
      }
    }

    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor("#64748b")
      .text("Payment: transaction account. When paying, refer to the account number.", 44, doc.page.height - 56, {
        width: contentWidth,
        align: "left"
      });

    doc.end();
  });
}

async function authAdmin() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await getRequestUser(supabase);

  if (!user) return { supabase, user: null, isAdmin: false };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  return {
    supabase,
    user,
    isAdmin: profile?.role === "admin" || profile?.role === "voditelj"
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const settings = await getPublicAppSettings();
  const { supabase, user, isAdmin } = await authAdmin();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const allowed = await checkApiRateLimit({
    userId: user.id,
    endpoint: "invoice_pdf",
    maxRequests: 25,
    windowSeconds: 60
  });
  if (!allowed.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const params = await Promise.resolve((await context.params));
  const id = params?.id;
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const { data: invoice, error: invoiceError } = await supabase
    .from("invoices")
    .select("id, invoice_no, issue_date, due_date, amount, status, note, project_id, progress_certificate_id, projects(name, client)")
    .eq("id", id)
    .single();

  if (invoiceError) {
    return NextResponse.json({ error: invoiceError.message }, { status: 500 });
  }

  if (!invoice) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  const [{ data: comments }, { data: certificate }] = await Promise.all([
    supabase
      .from("invoice_comments")
      .select("comment, created_at")
      .eq("invoice_id", id)
      .order("created_at", { ascending: false })
      .limit(3),
    invoice.progress_certificate_id
      ? supabase
          .from("progress_certificates")
          .select("name, cost_sheet_id")
          .eq("id", invoice.progress_certificate_id)
          .maybeSingle()
      : Promise.resolve({ data: null })
  ]);

  const [{ data: sheetItems }, { data: certificateItems }] = certificate?.cost_sheet_id && invoice.progress_certificate_id
    ? await Promise.all([
        supabase.from("cost_sheet_items")
          .select("id, position, item_type, parent_item_id, code, description")
          .eq("cost_sheet_id", certificate.cost_sheet_id)
          .is("deleted_at", null)
          .order("position", { ascending: true }),
        supabase.from("progress_certificate_items")
          .select("cost_sheet_item_id, line_total")
          .eq("certificate_id", invoice.progress_certificate_id)
      ])
    : [{ data: [] }, { data: [] }];

  const totalWithVat = Number(invoice.amount ?? 0);
  const projectRef = Array.isArray(invoice.projects)
    ? ((invoice.projects[0] as { name?: string; client?: string } | undefined) ?? null)
    : ((invoice.projects as { name?: string; client?: string } | null) ?? null);
  const reverseCharge = projectIdUsesReverseCharge(invoice.project_id, settings);
  const netBase = reverseCharge ? totalWithVat : Number((totalWithVat / 1.25).toFixed(2));
  const vatAmount = reverseCharge ? 0 : Number((totalWithVat - netBase).toFixed(2));
  const money = (value: number) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  const situationName = String((certificate as { name?: string } | null)?.name ?? "").trim();
  const lines = invoiceLinesFromRecap(
    sheetItems ?? [],
    certificateItems ?? [],
    Math.round(netBase * 100),
    situationName ? `Construction works according to the progress certificate ${situationName}` : "Construction works according to the progress certificate"
  );
  const commentLines = (comments ?? []).map((row) =>
    toAsciiText(`${formatDate(row.created_at)} - ${String(row.comment ?? "")}`)
  );

  const pdf = await buildInvoicePdfBuffer({
    companyName: toAsciiText(settings.company_name || settings.app_name || "Tvrtka"),
    companyAddress: toAsciiText(settings.company_address || ""),
    companyOib: toAsciiText(settings.company_oib || ""),
    projectName: toAsciiText(projectRef?.name || "-"),
    projectClient: toAsciiText(projectRef?.client || ""),
    invoiceNo: toAsciiText(invoice.invoice_no),
    issueDate: toAsciiText(formatDate(invoice.issue_date)),
    dueDate: toAsciiText(formatDate(invoice.due_date)),
    status: toAsciiText(invoice.status || "-"),
    lines,
    formatLineAmount: (amountCents) => toAsciiText(money(amountCents / 100)),
    netBase: toAsciiText(money(netBase)),
    vatAmount: toAsciiText(money(vatAmount)),
    totalWithVat: toAsciiText(money(totalWithVat)),
    reverseCharge,
    note: invoice.progress_certificate_id
      ? toAsciiText(`Calculation of works according to the progress certificate ${situationName}. Items are linked to recap groups.`)
      : toAsciiText(invoice.note || ""),
    comments: commentLines
  });

  await Promise.all([
    logDownload({
      userId: user.id,
      endpoint: "/api/invoices/[id]/pdf",
      params: { id, invoice_no: invoice.invoice_no }
    }),
    writeAuditLog({
      userId: user.id,
      entity: "invoice",
      entityId: id,
      action: "pdf_export",
      payload: { invoice_no: invoice.invoice_no }
    })
  ]);

  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${invoice.invoice_no}.pdf"`
    }
  });
}
