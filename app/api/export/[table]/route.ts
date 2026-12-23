import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { checkApiRateLimit, logDownload } from "@/lib/api-guard";
import { writeAuditLog } from "@/lib/audit";
import { createClient } from "@/lib/supabase/server";
import { formatDateForExport } from "@/lib/utils/date";

export const runtime = "nodejs";

const allowedTables = ["projects", "expenses", "income"] as const;

type AllowedTable = (typeof allowedTables)[number];

function looksLikeDateField(field: string) {
  return field === "date" || field.endsWith("_date") || field.endsWith("_at");
}

function normalizeExportRow(row: Record<string, unknown>) {
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (looksLikeDateField(key)) {
      next[key] = formatDateForExport(value);
    } else {
      next[key] = value;
    }
  }
  return next;
}

async function assertAdmin() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    return { allowed: false, userId: null as string | null };
  }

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
  _request: Request,
  context: { params: Promise<{ table: string }> }
) {
  const auth = await assertAdmin();
  if (!auth.allowed || !auth.userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rateLimit = await checkApiRateLimit({
    userId: auth.userId,
    endpoint: "/api/export/[table]",
    maxRequests: 40,
    windowSeconds: 60
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter) } }
    );
  }

  const table = (await context.params).table as AllowedTable;
  if (!allowedTables.includes(table)) {
    return NextResponse.json({ error: "Invalid table" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from(table).select("*");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const exportRows = (data ?? []).map((row) => normalizeExportRow(row as Record<string, unknown>));

  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet(exportRows);
  XLSX.utils.book_append_sheet(workbook, worksheet, table);
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

  await Promise.all([
    logDownload({
      userId: auth.userId,
      endpoint: `/api/export/${table}`,
      params: { rows: exportRows.length }
    }),
    writeAuditLog({
      userId: auth.userId,
      entity: "export",
      action: "table_download",
      payload: { table, rows: exportRows.length }
    })
  ]);

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${table}-${Date.now()}.xlsx"`
    }
  });
}
