import { receiptDownloadUrl } from "@/lib/receipt-download";
import { NextResponse } from "next/server";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { checkApiRateLimit, logDownload } from "@/lib/api-guard";
import { writeAuditLog } from "@/lib/audit";
import { formatDateForExport } from "@/lib/utils/date";
import { toCsv } from "@/lib/export/csv";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

async function assertAdmin() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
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

function monthRange(month: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]);
  const monthNum = Number(match[2]);
  const from = `${year}-${String(monthNum).padStart(2, "0")}-01`;
  const end = new Date(year, monthNum, 0);
  const to = `${year}-${String(monthNum).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
  return { from, to };
}

function normalizeDateFields(row: Record<string, unknown>) {
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (key === "date" || key.endsWith("_date") || key.endsWith("_at")) {
      next[key] = formatDateForExport(value);
    } else {
      next[key] = value;
    }
  }
  return next;
}

export async function GET(request: Request) {
  const auth = await assertAdmin();
  if (!auth.allowed || !auth.userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rateLimit = await checkApiRateLimit({
    userId: auth.userId,
    endpoint: "/api/accounting/export",
    maxRequests: 20,
    windowSeconds: 60
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter) } }
    );
  }

  const url = new URL(request.url);
  const month = String(url.searchParams.get("month") ?? "").trim();
  const range = monthRange(month);
  if (!range) {
    return NextResponse.json({ error: "Invalid month. Use YYYY-MM." }, { status: 400 });
  }

  const supabase = await createClient();
  const [{ data: expenses }, { data: income }, { data: workLogs }, { data: projects }] = await Promise.all([
    supabase
      .from("expenses")
      .select("id, project_id, scope, amount, category, description, date, image_url, projects(name)")
      .is("deleted_at", null)
      .gte("date", range.from)
      .lte("date", range.to),
    supabase
      .from("income")
      .select("id, project_id, amount, date, note, projects(name)")
      .is("deleted_at", null)
      .gte("date", range.from)
      .lte("date", range.to),
    supabase
      .from("work_logs")
      .select("id, project_id, worker_id, hours, date, note, projects(name), workers(name)")
      .is("deleted_at", null)
      .gte("date", range.from)
      .lte("date", range.to),
    supabase.from("projects").select("id, name, client, contract_value, status")
  ]);

  const expensesRows = (expenses ?? []).map((row) =>
    normalizeDateFields({
      id: row.id,
      scope: row.scope ?? "project",
      project:
        row.scope === "overhead"
          ? "Opći trošak"
          : (row.projects as { name?: string } | null)?.name ?? row.project_id,
      amount: Number(row.amount ?? 0),
      category: row.category,
      description: row.description,
      date: row.date,
      receipt_url: row.image_url ? new URL(receiptDownloadUrl(row.image_url), request.url).href : null
    })
  );
  const incomeRows = (income ?? []).map((row) =>
    normalizeDateFields({
      id: row.id,
      project: (row.projects as { name?: string } | null)?.name ?? row.project_id,
      amount: Number(row.amount ?? 0),
      date: row.date,
      note: row.note
    })
  );
  const workLogRows = (workLogs ?? []).map((row) =>
    normalizeDateFields({
      id: row.id,
      project: (row.projects as { name?: string } | null)?.name ?? row.project_id,
      worker: (row.workers as { name?: string } | null)?.name ?? row.worker_id,
      hours: Number(row.hours ?? 0),
      date: row.date,
      note: row.note
    })
  );
  const projectsRows = (projects ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    client: row.client,
    contract_value: Number(row.contract_value ?? 0),
    status: row.status
  }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(expensesRows), "expenses");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(incomeRows), "income");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(workLogRows), "work_logs");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(projectsRows), "projects");
  const workbookBuffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

  const summary = {
    month,
    range,
    totals: {
      expenses: expensesRows.reduce((acc, row) => acc + Number(row.amount ?? 0), 0),
      income: incomeRows.reduce((acc, row) => acc + Number(row.amount ?? 0), 0),
      work_hours: workLogRows.reduce((acc, row) => acc + Number(row.hours ?? 0), 0)
    }
  };

  const zip = new JSZip();
  zip.file(`accounting-${month}.xlsx`, workbookBuffer);
  zip.file("expenses.csv", toCsv(expensesRows));
  zip.file("income.csv", toCsv(incomeRows));
  zip.file("work_logs.csv", toCsv(workLogRows));
  zip.file("projects.csv", toCsv(projectsRows));
  zip.file("summary.json", JSON.stringify(summary, null, 2));

  const zipBuffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });

  await Promise.all([
    logDownload({
      userId: auth.userId,
      endpoint: "/api/accounting/export",
      params: { month }
    }),
    writeAuditLog({
      userId: auth.userId,
      entity: "export",
      action: "accounting_package_download",
      payload: { month }
    })
  ]);

  return new NextResponse(new Uint8Array(zipBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="accounting-package-${month}.zip"`
    }
  });
}
