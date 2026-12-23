import { NextResponse } from "next/server";
import { checkApiRateLimit, logDownload } from "@/lib/api-guard";
import { getPublicAppSettings } from "@/lib/app-settings";
import { buildUnfinishedCostSheetRows } from "@/lib/cost-sheet-progress";
import { writeAuditLog } from "@/lib/audit";
import { buildPdfBuffer } from "@/lib/pdf";
import { createClient, getRequestUser } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils/date";
import { formatAmount, formatMoney } from "@/lib/utils/money";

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

async function assertAdmin() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await getRequestUser(supabase);
  if (!user) return { allowed: false, userId: null as string | null };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  return {
    allowed: profile?.role === "admin" || profile?.role === "voditelj",
    userId: user.id
  };
}

export async function GET(request: Request) {
  const auth = await assertAdmin();
  if (!auth.allowed || !auth.userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const allowed = await checkApiRateLimit({
    userId: auth.userId,
    endpoint: "/api/cost-sheets/progress/pdf",
    maxRequests: 20,
    windowSeconds: 60
  });
  if (!allowed.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429, headers: { "Retry-After": String(allowed.retryAfter ?? 60) } }
    );
  }

  const url = new URL(request.url);
  const projectId = String(url.searchParams.get("projectId") ?? "").trim();
  if (!projectId) {
    return NextResponse.json({ error: "Missing projectId" }, { status: 400 });
  }

  const settings = await getPublicAppSettings();
  const supabase = await createClient();

  const [{ data: projects }, { data: sheets }] = await Promise.all([
    supabase.from("projects").select("id, name"),
    supabase
      .from("cost_sheets")
      .select("id, name, project_id, projects(name)")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
  ]);

  const sheetIds = (sheets ?? []).map((sheet) => sheet.id);
  const [{ data: items }, { data: certificates }] = await Promise.all([
    sheetIds.length > 0
      ? supabase
          .from("cost_sheet_items")
          .select("id, cost_sheet_id, position, item_type, parent_item_id, code, sub_label, description, unit, quantity, unit_price")
          .in("cost_sheet_id", sheetIds)
          .is("deleted_at", null)
          .order("position", { ascending: true })
      : Promise.resolve({ data: [] }),
    sheetIds.length > 0
      ? supabase.from("progress_certificates").select("id, cost_sheet_id").in("cost_sheet_id", sheetIds)
      : Promise.resolve({ data: [] })
  ]);

  const certificateIds = (certificates ?? []).map((row) => row.id);
  const { data: certificateItems } =
    certificateIds.length > 0
      ? await supabase
          .from("progress_certificate_items")
          .select("certificate_id, cost_sheet_item_id, executed_quantity")
          .in("certificate_id", certificateIds)
      : { data: [] };

  const progressData = buildUnfinishedCostSheetRows({
    sheets:
      (sheets ?? []).map((sheet) => ({
        id: sheet.id,
        name: sheet.name,
        project_id: sheet.project_id,
        project_name: (sheet.projects as { name?: string } | null)?.name ?? "-"
      })) ?? [],
    items: items ?? [],
    certificates: certificates ?? [],
    certificateItems: certificateItems ?? []
  });
  const exportSelection = url.searchParams.get("exportSelection") === "1";
  const selectedItemIds = new Set(
    url.searchParams
      .getAll("itemId")
      .map((value) => value.trim())
      .filter(Boolean)
  );
  const exportRows = exportSelection
    ? progressData.rows.filter((row) => selectedItemIds.has(row.id))
    : progressData.rows;
  const exportTotalRemainingQty = exportRows.reduce((acc, row) => acc + row.quantity, 0);
  const exportTotalRemainingAmount = exportRows.reduce((acc, row) => acc + row.lineTotal, 0);
  const exportSheetCount = new Set(exportRows.map((row) => row.sheetId)).size;

  const selectedProjectName =
    (projects ?? []).find((project) => project.id === projectId)?.name ?? "Projekt";

  const qty = (value: number) =>
    formatAmount(value, {
      format: settings.amount_format,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  const money = (value: number) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  const categoryTotals = new Map<string, number>();
  for (const row of exportRows) {
    categoryTotals.set(row.categoryKey, (categoryTotals.get(row.categoryKey) ?? 0) + row.lineTotal);
  }

  const recapRows = [
    ["PROJECT:", toAsciiText(selectedProjectName)],
    ["UNFINISHED ITEMS:", String(exportRows.length)],
    ["REMAINING QUANTITY:", qty(exportTotalRemainingQty)],
    ["REMAINING AMOUNT:", money(exportTotalRemainingAmount)]
  ];

  const tableRows: string[][] = [];
  const detailBoldRowIndexes: number[] = [];
  let lastSheetId: string | null = null;
  let lastParentItemId: string | null = null;
  for (let index = 0; index < exportRows.length; index += 1) {
    const row = exportRows[index];
    const next = exportRows[index + 1];

    if (exportSheetCount > 1 && row.sheetId !== lastSheetId) {
      tableRows.push(["", `COST ACCOUNT: ${toAsciiText(row.sheetName)}`, "", "", "", ""]);
      detailBoldRowIndexes.push(tableRows.length - 1);
      lastSheetId = row.sheetId;
      lastParentItemId = null;
    }

    if (row.parentItemId && row.parentItemId !== lastParentItemId) {
      tableRows.push([
        toAsciiText(row.parentDisplayCode ?? "-"),
        toAsciiText(row.parentDescription ?? "Item"),
        "",
        "",
        "",
        ""
      ]);
      lastParentItemId = row.parentItemId;
    }

    if (!row.parentItemId) {
      lastParentItemId = null;
    }

    tableRows.push([
      toAsciiText(row.displayCode),
      toAsciiText(row.description),
      toAsciiText(row.unit),
      qty(row.quantity),
      money(row.unitPrice),
      money(row.lineTotal)
    ]);

    if (!next || next.categoryKey !== row.categoryKey) {
      tableRows.push([
        "",
        toAsciiText(row.categorySummaryLabel),
        "",
        "",
        "",
        money(categoryTotals.get(row.categoryKey) ?? 0)
      ]);
      detailBoldRowIndexes.push(tableRows.length - 1);
    }
  }

  const docNumber = `NED-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
  const pdf = await buildPdfBuffer({
    title: toAsciiText(`Incomplete items ${docNumber}`),
    subtitle: toAsciiText(`Project: ${selectedProjectName}`),
    lines: [
      { label: "Number", value: toAsciiText(docNumber) },
      { label: "Project", value: toAsciiText(selectedProjectName) },
      { label: "Date", value: toAsciiText(formatDate(new Date())) }
    ],
    table: {
      title: "REKAPITULACIJA",
      headers: ["ITEM", "VALUE"],
      rows: recapRows,
      columnWidths: [5, 2],
      aligns: ["left", "right"],
      boldRowIndexes: [0, 1, 2, 3]
    },
    extraTables: [
      {
        title: "ITEMS",
        headers: ["R.B.", "Description", "JM", "Amount", "Price", "Amount"],
        rows:
          tableRows.length > 0
            ? tableRows
            : [["-", "There are no unfinished items for the selected project.", "-", qty(0), money(0), money(0)]],
        columnWidths: [1.1, 5.5, 1, 1.4, 1.6, 1.8],
        aligns: ["left", "left", "left", "right", "right", "right"],
        boldRowIndexes: detailBoldRowIndexes
      }
    ],
    footerNote: toAsciiText(`Document ${docNumber} | Generated by ${formatDate(new Date())}`)
  });

  await Promise.all([
    logDownload({
      userId: auth.userId,
      endpoint: "/api/cost-sheets/progress/pdf",
      params: {
        projectId,
        rows: exportRows.length,
        selectedRows: exportSelection ? selectedItemIds.size : null
      }
    }),
    writeAuditLog({
      userId: auth.userId,
      entity: "cost_sheet",
      entityId: projectId,
      action: "progress_export_pdf",
      payload: {
        projectId,
        rows: exportRows.length,
        selectedRows: exportSelection ? selectedItemIds.size : null,
        totalRemainingQty: exportTotalRemainingQty,
        totalRemainingAmount: exportTotalRemainingAmount
      }
    })
  ]);

  return new NextResponse(new Uint8Array(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${docNumber}.pdf"`
    }
  });
}
