import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { checkApiRateLimit, logDownload } from "@/lib/api-guard";
import { getPublicAppSettings } from "@/lib/app-settings";
import { writeAuditLog } from "@/lib/audit";
import { createClient, getRequestUser } from "@/lib/supabase/server";
import { rowsToCsv } from "@/lib/cost-sheets/io";

export const runtime = "nodejs";

type ExportLine = {
  line_no: number;
  item_type: "category" | "section" | "item" | "subitem";
  code: string;
  parent_code: string;
  sub_label: string;
  description: string;
  unit: string;
  quantity: number;
  unit_price: number;
  note: string;
};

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

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await assertAdmin();
  if (!auth.allowed || !auth.userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rateLimit = await checkApiRateLimit({
    userId: auth.userId,
    endpoint: "/api/cost-sheets/[id]/export",
    maxRequests: 40,
    windowSeconds: 60
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter) } }
    );
  }

  const sheetId = (await context.params).id;
  if (!sheetId) {
    return NextResponse.json({ error: "Missing sheet id" }, { status: 400 });
  }

  const url = new URL(request.url);
  const formatRaw = (url.searchParams.get("format") || "xlsx").toLowerCase();
  const format = formatRaw === "json" || formatRaw === "csv" ? formatRaw : "xlsx";
  const settings = await getPublicAppSettings();

  const supabase = await createClient();
  const { data: sheet, error: sheetError } = await supabase
    .from("cost_sheets")
    .select("id, name, notes, status, created_at, project_id, projects(name)")
    .eq("id", sheetId)
    .single();

  if (sheetError || !sheet) {
    return NextResponse.json({ error: sheetError?.message ?? "Cost sheet not found" }, { status: 404 });
  }

  const { data: items, error: itemsError } = await supabase
    .from("cost_sheet_items")
    .select("id, position, item_type, parent_item_id, sub_label, code, description, unit, quantity, unit_price")
    .eq("cost_sheet_id", sheetId)
    .is("deleted_at", null)
    .order("position", { ascending: true });

  if (itemsError) {
    return NextResponse.json({ error: itemsError.message }, { status: 500 });
  }

  const codeByItemId = new Map<string, string>();
  for (const item of items ?? []) {
    codeByItemId.set(item.id, String(item.code ?? "").trim());
  }

  const lines: ExportLine[] = (items ?? []).map((item) => ({
    line_no: Number(item.position ?? 0),
    item_type:
      item.item_type === "category" ||
      item.item_type === "section" ||
      item.item_type === "subitem"
        ? item.item_type
        : "item",
    code: String(item.code ?? ""),
    parent_code: item.parent_item_id ? String(codeByItemId.get(item.parent_item_id) ?? "") : "",
    sub_label: String(item.sub_label ?? ""),
    description: String(item.description ?? ""),
    unit: String(item.unit ?? ""),
    quantity: Number(item.quantity ?? 0),
    unit_price: Number(item.unit_price ?? 0),
    note: ""
  }));

  const header = {
    sheet_name: String(sheet.name ?? ""),
    project_code: String((sheet.projects as { name?: string } | null)?.name ?? ""),
    status: String(sheet.status ?? "draft"),
    currency: settings.default_currency
  };

  const safeName = header.sheet_name
    .replace(/[^\w\d-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64) || "cost-sheet";

  if (format === "json") {
    await Promise.all([
      logDownload({
        userId: auth.userId,
        endpoint: "/api/cost-sheets/[id]/export",
        params: { sheetId, format: "json" }
      }),
      writeAuditLog({
        userId: auth.userId,
        entity: "cost_sheet",
        entityId: sheetId,
        action: "export_json"
      })
    ]);
    return new NextResponse(
      JSON.stringify(
        {
          header,
          lines
        },
        null,
        2
      ),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${safeName}.json"`
        }
      }
    );
  }

  if (format === "csv") {
    const csv = rowsToCsv(lines);
    await Promise.all([
      logDownload({
        userId: auth.userId,
        endpoint: "/api/cost-sheets/[id]/export",
        params: { sheetId, format: "csv" }
      }),
      writeAuditLog({
        userId: auth.userId,
        entity: "cost_sheet",
        entityId: sheetId,
        action: "export_csv"
      })
    ]);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeName}.csv"`
      }
    });
  }

  const workbook = XLSX.utils.book_new();
  const headerSheet = XLSX.utils.json_to_sheet([header]);
  const linesSheet = XLSX.utils.json_to_sheet(lines);
  XLSX.utils.book_append_sheet(workbook, headerSheet, "HEADER");
  XLSX.utils.book_append_sheet(workbook, linesSheet, "LINES");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

  await Promise.all([
    logDownload({
      userId: auth.userId,
      endpoint: "/api/cost-sheets/[id]/export",
      params: { sheetId, format: "xlsx" }
    }),
    writeAuditLog({
      userId: auth.userId,
      entity: "cost_sheet",
      entityId: sheetId,
      action: "export_xlsx"
    })
  ]);

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${safeName}.xlsx"`
    }
  });
}
