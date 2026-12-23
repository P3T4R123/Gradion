import { NextResponse } from "next/server";
import * as XLSX from "xlsx-js-style";
import { checkApiRateLimit, logDownload } from "@/lib/api-guard";
import { writeAuditLog } from "@/lib/audit";
import {
  normalizeConstructionBookEntries,
  safeArithmeticExpression,
  toSheetName,
  type ConstructionBookLine
} from "@/lib/construction-book";
import { createClient, getRequestUser } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils/date";

export const runtime = "nodejs";

type ItemType = "category" | "section" | "item" | "subitem";

type CostSheetItem = {
  id: string;
  position: number | string | null;
  item_type: string | null;
  parent_item_id: string | null;
  code: string | null;
  sub_label: string | null;
  description: string | null;
  unit: string | null;
  quantity: number | string | null;
  unit_price: number | string | null;
};

function toItemType(value: string | null): ItemType {
  if (value === "category" || value === "section" || value === "subitem") return value;
  return "item";
}

function toNumber(value: unknown) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function roundQty(value: number) {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function safeName(value: string) {
  return (value
    .replace(/[^\p{L}\p{N}-]+/gu, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64) || "gradevinska-knjiga");
}

async function authAdmin() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await getRequestUser(supabase);

  if (!user) return { supabase, userId: null as string | null, allowed: false };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  return {
    supabase,
    userId: user.id,
    allowed: profile?.role === "admin" || profile?.role === "voditelj"
  };
}

function hasSubitems(item: CostSheetItem, childrenByParent: Map<string, CostSheetItem[]>) {
  return (childrenByParent.get(item.id) ?? []).some((child) => toItemType(child.item_type) === "subitem");
}

function itemDisplayCode(item: CostSheetItem, index: number) {
  const subLabel = String(item.sub_label ?? "").trim();
  if (subLabel) return subLabel.toUpperCase();
  return String(item.code ?? "").trim() || String(index + 1);
}

function buildDefaultLines(quantity: number): ConstructionBookLine[] {
  if (quantity <= 0) return [];
  return [
    {
      id: "line-1",
      description: "Performed in this progress certificate",
      count: String(roundQty(quantity)),
      length: "",
      width: "",
      height: ""
    }
  ];
}

function toExcelExpression(value: string) {
  return safeArithmeticExpression(value);
}

function addWorksheetCell(
  sheet: XLSX.WorkSheet,
  address: string,
  value: string | number,
  formula?: string
) {
  const cell: XLSX.CellObject = typeof value === "number" ? { t: "n", v: value } : { t: "s", v: value };
  if (formula) {
    cell.f = formula;
    cell.t = "n";
    cell.v = 0;
  }
  sheet[address] = cell;
}

type CellStyle = NonNullable<XLSX.CellObject["s"]>;

const thinBorder = {
  top: { style: "thin", color: { rgb: "808080" } },
  right: { style: "thin", color: { rgb: "808080" } },
  bottom: { style: "thin", color: { rgb: "808080" } },
  left: { style: "thin", color: { rgb: "808080" } }
};

function styleCell(sheet: XLSX.WorkSheet, address: string, style: CellStyle) {
  if (!sheet[address]) sheet[address] = { t: "s", v: "" };
  sheet[address].s = {
    ...(sheet[address].s ?? {}),
    ...style
  };
}

function styleRange(sheet: XLSX.WorkSheet, range: string, style: CellStyle) {
  const decoded = XLSX.utils.decode_range(range);
  for (let row = decoded.s.r; row <= decoded.e.r; row += 1) {
    for (let col = decoded.s.c; col <= decoded.e.c; col += 1) {
      styleCell(sheet, XLSX.utils.encode_cell({ r: row, c: col }), style);
    }
  }
}

function styleConstructionBookSheet(sheet: XLSX.WorkSheet, dataLastRow: number) {
  const baseFont = { name: "Arial", sz: 10, color: { rgb: "000000" } };
  styleRange(sheet, `A1:F${dataLastRow}`, {
    font: baseFont,
    alignment: { vertical: "top", wrapText: true }
  });
  styleRange(sheet, "A1:F3", {
    font: { ...baseFont, bold: true },
    alignment: { vertical: "center", wrapText: true }
  });
  styleRange(sheet, "A4:F10", {
    font: baseFont,
    alignment: { vertical: "top", wrapText: true },
    border: thinBorder
  });
  styleRange(sheet, "A11:F12", {
    font: { ...baseFont, bold: true },
    alignment: { horizontal: "center", vertical: "center", wrapText: true },
    border: thinBorder,
    fill: { fgColor: { rgb: "F2F2F2" } }
  });
  styleRange(sheet, "A15:F16", {
    font: { ...baseFont, bold: true },
    alignment: { horizontal: "center", vertical: "center", wrapText: true },
    border: thinBorder,
    fill: { fgColor: { rgb: "EDEDED" } }
  });
  styleRange(sheet, `A${17}:F${dataLastRow}`, {
    font: baseFont,
    alignment: { vertical: "center", wrapText: true },
    border: thinBorder
  });
  styleRange(sheet, `B17:F${dataLastRow}`, {
    alignment: { horizontal: "right", vertical: "center", wrapText: true },
    border: thinBorder
  });
  styleRange(sheet, `E${Math.max(17, dataLastRow - 1)}:F${dataLastRow}`, {
    font: { ...baseFont, bold: true },
    alignment: { horizontal: "right", vertical: "center", wrapText: true },
    border: thinBorder,
    fill: { fgColor: { rgb: "F8F8F8" } }
  });
}

function addInputCell(sheet: XLSX.WorkSheet, address: string, rawValue: string | number) {
  const raw = String(rawValue ?? "").trim();
  const expression = toExcelExpression(raw);
  if (!expression) {
    addWorksheetCell(sheet, address, "");
    return;
  }
  const parsed = Number(expression);
  if (Number.isFinite(parsed) && String(parsed) === expression) {
    addWorksheetCell(sheet, address, parsed);
    return;
  }
  addWorksheetCell(sheet, address, 0, expression);
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, userId, allowed } = await authAdmin();
  if (!allowed || !userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rateLimit = await checkApiRateLimit({
    userId,
    endpoint: "/api/situations/[id]/construction-book/export",
    maxRequests: 20,
    windowSeconds: 60
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter) } }
    );
  }

  const certificateId = (await context.params).id;
  if (!certificateId) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const { data: certificate, error: certificateError } = await supabase
    .from("progress_certificates")
    .select("id, name, created_at, period_from, period_to, cost_sheet_id, projects(name), cost_sheets(name)")
    .eq("id", certificateId)
    .single();

  if (certificateError || !certificate) {
    return NextResponse.json(
      { error: certificateError?.message ?? "No progress certificate found." },
      { status: 404 }
    );
  }

  const [
    { data: allItems, error: allItemsError },
    { data: currentItems, error: currentItemsError },
    { data: previousCertificate, error: previousCertificateError },
    constructionBookResult
  ] = await Promise.all([
    supabase
      .from("cost_sheet_items")
      .select("id, position, item_type, parent_item_id, code, sub_label, description, unit, quantity, unit_price")
      .eq("cost_sheet_id", certificate.cost_sheet_id)
      .is("deleted_at", null)
      .order("position", { ascending: true }),
    supabase
      .from("progress_certificate_items")
      .select("cost_sheet_item_id, executed_quantity, unit_price")
      .eq("certificate_id", certificateId),
    supabase
      .from("progress_certificates")
      .select("id")
      .eq("cost_sheet_id", certificate.cost_sheet_id)
      .lt("created_at", certificate.created_at)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("construction_book_entries")
      .select("cost_sheet_item_id, lines")
      .eq("certificate_id", certificateId)
  ]);

  if (allItemsError) return NextResponse.json({ error: allItemsError.message }, { status: 500 });
  if (currentItemsError) return NextResponse.json({ error: currentItemsError.message }, { status: 500 });
  if (previousCertificateError) {
    return NextResponse.json({ error: previousCertificateError.message }, { status: 500 });
  }

  let previousItems: Array<{ cost_sheet_item_id: string; executed_quantity: number | string | null }> = [];
  if (previousCertificate?.id) {
    const { data, error } = await supabase
      .from("progress_certificate_items")
      .select("cost_sheet_item_id, executed_quantity")
      .eq("certificate_id", previousCertificate.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    previousItems = data ?? [];
  }

  const constructionEntries = constructionBookResult.error
    ? []
    : normalizeConstructionBookEntries(
        (constructionBookResult.data ?? []).map((row: { cost_sheet_item_id: string; lines: unknown }) => ({
          cost_sheet_item_id: row.cost_sheet_item_id,
          lines: row.lines
        }))
      );
  const linesByItemId = new Map(constructionEntries.map((entry) => [entry.cost_sheet_item_id, entry.lines]));

  const currentByItemId = new Map(
    (currentItems ?? []).map((row) => [
      row.cost_sheet_item_id,
      {
        quantity: toNumber(row.executed_quantity),
        unitPrice: toNumber(row.unit_price)
      }
    ])
  );
  const previousByItemId = new Map(
    previousItems.map((row) => [row.cost_sheet_item_id, toNumber(row.executed_quantity)])
  );

  const itemById = new Map((allItems ?? []).map((row) => [row.id, row as CostSheetItem]));
  const childrenByParent = new Map<string, CostSheetItem[]>();
  for (const row of (allItems ?? []) as CostSheetItem[]) {
    if (!row.parent_item_id) continue;
    const children = childrenByParent.get(row.parent_item_id) ?? [];
    children.push(row);
    childrenByParent.set(row.parent_item_id, children);
  }

  let currentCategory = "";
  const categoryByItemId = new Map<string, string>();
  for (const item of (allItems ?? []) as CostSheetItem[]) {
    const type = toItemType(item.item_type);
    if (type === "category" || type === "section") {
      currentCategory = `${item.code ? `${item.code}` : ""}${item.description ?? ""}`.trim();
    }
    categoryByItemId.set(item.id, currentCategory);
  }

  const bookItems = ((allItems ?? []) as CostSheetItem[])
    .filter((item) => {
      const type = toItemType(item.item_type);
      if (type === "subitem") return true;
      if (type !== "item") return false;
      return !hasSubitems(item, childrenByParent);
    })
    .map((item, index) => {
      const current = currentByItemId.get(item.id);
      const previous = previousByItemId.get(item.id) ?? 0;
      const currentQuantity = current?.quantity ?? 0;
      const situationQuantity = roundQty(Math.max(0, currentQuantity - previous));
      const parent = item.parent_item_id ? itemById.get(item.parent_item_id) : null;
      const descriptionPrefix = parent ? `${parent.code ? `${parent.code} ` : ""}${parent.description ?? ""}` : "";
      return {
        item,
        index,
        rb: itemDisplayCode(item, index),
        category: categoryByItemId.get(item.id) ?? "",
        description: `${descriptionPrefix}${item.description ?? ""}`.trim(),
        unit: String(item.unit ?? "-"),
        totalQuantity: toNumber(item.quantity),
        unitPrice: current?.unitPrice ?? toNumber(item.unit_price),
        situationQuantity
      };
    })
    .filter((row) => row.situationQuantity > 0);

  const workbook = XLSX.utils.book_new();
  const summaryRows = [
    ["Construction log", certificate.name],
    ["Projekt", (certificate.projects as { name?: string } | null)?.name ?? "-"],
    ["Bill of quantities", (certificate.cost_sheets as { name?: string } | null)?.name ?? "-"],
    ["Period", `${formatDate(certificate.period_from)} - ${formatDate(certificate.period_to)}`],
    ["Date of export", formatDate(new Date())],
    [],
    ["GK", "Ordinal number", "Description", "JM", "The amount of this progress certificate", "Dokaznica"]
  ];

  bookItems.forEach((row, index) => {
    summaryRows.push([
      `GK${index + 1}`,
      row.rb,
      row.description,
      row.unit,
      row.situationQuantity,
      `GK${index + 1}_${row.rb}`
    ]);
  });
  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  summarySheet["!cols"] = [{ wch: 16 }, { wch: 18 }, { wch: 70 }, { wch: 10 }, { wch: 22 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, "POPIS");

  const usedSheetNames = new Set(["POPIS"]);
  bookItems.forEach((row, index) => {
    const sheetRows: Array<Array<string | number>> = [
      ["BUILDING:", (certificate.projects as { name?: string } | null)?.name ?? "-", "", "", "Page:", index + 1],
      ["DESCRIPTION OF WORK:", certificate.name, "", row.category],
      ["", row.category],
      [row.description],
      [],
      [],
      [],
      [],
      [],
      [],
      ["Serial number of the invoice:", "Jedinica mjere :", "Total quantity according to the estimate:", "Unit price:", "Completed amount of works:", ""],
      [row.rb, row.unit, row.totalQuantity, row.unitPrice, "monthly", "ukupno"],
      ["", "", "", "DONOS:", "", ""],
      [],
      ["Dokaznica mjera", "", "", "", "", "Amount"],
      ["Description", "Number", "Length", "Width", "Height", "In total"]
    ];
    const lines = linesByItemId.get(row.item.id)?.length
      ? linesByItemId.get(row.item.id) ?? []
      : buildDefaultLines(row.situationQuantity);
    const firstLineRow = sheetRows.length + 1;
    for (const line of lines) {
      sheetRows.push([
        line.description,
        line.count,
        line.length,
        line.width,
        line.height,
        ""
      ]);
    }
    if (lines.length === 0) {
      sheetRows.push(["", "", "", "", "", ""]);
    }
    const totalRow = sheetRows.length + 1;
    sheetRows.push(["", "", "", "", "TOTAL RECEIPTS:", ""]);
    sheetRows.push(["", "", "", "", "QUANTITY IN THE progress certificate:", row.situationQuantity]);

    const sheet = XLSX.utils.aoa_to_sheet(sheetRows);
    sheet["!cols"] = [
      { wch: 44 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 14 }
    ];
    sheet["!rows"] = [
      { hpt: 22 },
      { hpt: 22 },
      { hpt: 24 },
      { hpt: 110 },
      { hpt: 18 },
      { hpt: 18 },
      { hpt: 18 },
      { hpt: 18 },
      { hpt: 18 },
      { hpt: 18 },
      { hpt: 24 },
      { hpt: 24 },
      { hpt: 22 },
      { hpt: 16 },
      { hpt: 24 },
      { hpt: 24 }
    ];
    sheet["!merges"] = [
      { s: { r: 0, c: 1 }, e: { r: 0, c: 3 } },
      { s: { r: 3, c: 0 }, e: { r: 9, c: 5 } },
      { s: { r: 10, c: 4 }, e: { r: 10, c: 5 } }
    ];
    sheet["!margins"] = {
      left: 0.35,
      right: 0.35,
      top: 0.45,
      bottom: 0.45,
      header: 0.2,
      footer: 0.2
    };
    (sheet as XLSX.WorkSheet & { "!pageSetup"?: Record<string, unknown>; "!printHeader"?: unknown })["!pageSetup"] = {
      orientation: "landscape",
      fitToWidth: 1,
      fitToHeight: 1,
      paperSize: 9
    };
    lines.forEach((line, lineIndex) => {
      const excelRow = firstLineRow + lineIndex;
      addInputCell(sheet, `B${excelRow}`, line.count);
      addInputCell(sheet, `C${excelRow}`, line.length);
      addInputCell(sheet, `D${excelRow}`, line.width);
      addInputCell(sheet, `E${excelRow}`, line.height);
      addWorksheetCell(
        sheet,
        `F${excelRow}`,
        0,
        `IF(B${excelRow}="",0,B${excelRow})*IF(C${excelRow}="",1,C${excelRow})*IF(D${excelRow}="",1,D${excelRow})*IF(E${excelRow}="",1,E${excelRow})`
      );
    });
    addWorksheetCell(sheet, `F${totalRow}`, 0, `SUM(F${firstLineRow}:F${Math.max(firstLineRow, totalRow - 1)})`);
    styleConstructionBookSheet(sheet, totalRow + 1);

    const baseName = toSheetName(`GK${index + 1}_${row.rb}`, `GK${index + 1}`);
    let sheetName = baseName;
    let suffix = 2;
    while (usedSheetNames.has(sheetName)) {
      sheetName = toSheetName(`${baseName.slice(0, 27)}_${suffix}`, `GK${index + 1}`);
      suffix += 1;
    }
    usedSheetNames.add(sheetName);
    XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  });

  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  const filename = `${safeName(`building-book- ${certificate.name ?? "situacija"}`)}.xlsx`;

  await Promise.all([
    logDownload({
      userId,
      endpoint: "/api/situations/[id]/construction-book/export",
      params: { id: certificateId }
    }),
    writeAuditLog({
      userId,
      entity: "progress_certificate",
      entityId: certificateId,
      action: "construction_book_export_xlsx",
      payload: { sheets: bookItems.length, rows: bookItems.length }
    })
  ]);

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`
    }
  });
}
