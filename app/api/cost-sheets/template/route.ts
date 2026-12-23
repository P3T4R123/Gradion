import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { createClient } from "@/lib/supabase/server";
import { rowsToCsv, templateHeader, templateLines } from "@/lib/cost-sheets/io";

export const runtime = "nodejs";

async function assertAdmin() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  return profile?.role === "admin" || profile?.role === "voditelj";
}

export async function GET(request: Request) {
  const isAdmin = await assertAdmin();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(request.url);
  const formatRaw = (url.searchParams.get("format") || "xlsx").toLowerCase();
  const format = formatRaw === "json" || formatRaw === "csv" ? formatRaw : "xlsx";

  if (format === "json") {
    const payload = {
      header: templateHeader[0],
      lines: templateLines
    };
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="cost-sheet-template.json"'
      }
    });
  }

  if (format === "csv") {
    const csv = rowsToCsv(templateLines);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="cost-sheet-template.csv"'
      }
    });
  }

  const workbook = XLSX.utils.book_new();
  const headerSheet = XLSX.utils.json_to_sheet(templateHeader);
  const linesSheet = XLSX.utils.json_to_sheet(templateLines);
  XLSX.utils.book_append_sheet(workbook, headerSheet, "HEADER");
  XLSX.utils.book_append_sheet(workbook, linesSheet, "LINES");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="cost-sheet-template.xlsx"'
    }
  });
}
