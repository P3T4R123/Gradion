import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type SearchResult = {
  id: string;
  type:
    | "project"
    | "worker"
    | "invoice"
    | "cost_sheet"
    | "expense"
    | "situation"
    | "asset"
    | "material"
    | "archive";
  label: string;
  subtitle: string;
  href: string;
};

function trimQuery(value: string | null) {
  return String(value ?? "").trim();
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const q = trimQuery(request.nextUrl.searchParams.get("q"));
  if (q.length < 2) {
    return NextResponse.json({ results: [] as SearchResult[] });
  }

  const safeLike = `%${q.replace(/[%_,()]/g, "").slice(0, 64)}%`;

  const [
    projectsRes,
    workersRes,
    invoicesRes,
    sheetsRes,
    situationsRes,
    expensesRes,
    assetsRes,
    materialsRes,
    archivesRes
  ] = await Promise.all([
    supabase.from("projects").select("id, name, client").or(`name.ilike.${safeLike},client.ilike.${safeLike}`).limit(6),
    supabase.from("workers").select("id, name").ilike("name", safeLike).limit(6),
    supabase.from("invoices").select("id, invoice_no, project_id, projects(name)").ilike("invoice_no", safeLike).limit(6),
    supabase.from("cost_sheets").select("id, name, projects(name)").ilike("name", safeLike).limit(6),
    supabase.from("progress_certificates").select("id, name, projects(name)").ilike("name", safeLike).limit(6),
    supabase
      .from("expenses")
      .select("id, description, category, scope, projects(name)")
      .is("deleted_at", null)
      .or(`description.ilike.${safeLike},category.ilike.${safeLike}`)
      .limit(6),
    supabase.from("asset_items").select("id, name, category, projects(name)").ilike("name", safeLike).limit(6),
    supabase
      .from("material_price_catalog")
      .select("id, name, supplier")
      .or(`name.ilike.${safeLike},supplier.ilike.${safeLike}`)
      .limit(6),
    supabase.from("legacy_situation_archives").select("id, title, projects(name)").ilike("title", safeLike).limit(6)
  ]);

  const results: SearchResult[] = [];

  for (const row of projectsRes.data ?? []) {
    results.push({
      id: row.id,
      type: "project",
      label: row.name,
      subtitle: row.client ? `Project |  ${row.client}` : "Project",
      href: `/projects/${row.id}/overview`
    });
  }

  for (const row of workersRes.data ?? []) {
    results.push({
      id: row.id,
      type: "worker",
      label: row.name,
      subtitle: "Worker",
      href: "/workers"
    });
  }

  for (const row of invoicesRes.data ?? []) {
    results.push({
      id: row.id,
      type: "invoice",
      label: row.invoice_no,
      subtitle: `Account |  ${(row.projects as { name?: string } | null)?.name ?? "-"}`,
      href: `/receipts/${row.id}/preview`
    });
  }

  for (const row of sheetsRes.data ?? []) {
    results.push({
      id: row.id,
      type: "cost_sheet",
      label: row.name,
      subtitle: `Bill of quantities |  ${(row.projects as { name?: string } | null)?.name ?? "-"}`,
      href: `/cost-sheets/${row.id}`
    });
  }

  for (const row of situationsRes.data ?? []) {
    results.push({
      id: row.id,
      type: "situation",
      label: row.name,
      subtitle: `Progress certificate |  ${(row.projects as { name?: string } | null)?.name ?? "-"}`,
      href: `/situations/${row.id}`
    });
  }

  for (const row of expensesRes.data ?? []) {
    results.push({
      id: row.id,
      type: "expense",
      label: row.description || row.category || "Expense",
      subtitle:
        row.scope === "overhead"
          ? "Cost | overhead"
          : `Cost |  ${(row.projects as { name?: string } | null)?.name ?? "-"}`,
      href: "/expenses"
    });
  }

  for (const row of assetsRes.data ?? []) {
    results.push({
      id: row.id,
      type: "asset",
      label: row.name,
      subtitle: `Property |  ${(row.projects as { name?: string } | null)?.name ?? row.category ?? "-"}`,
      href: `/assets/${row.category}`
    });
  }

  for (const row of materialsRes.data ?? []) {
    results.push({
      id: row.id,
      type: "material",
      label: row.name,
      subtitle: `Material |  ${row.supplier ?? "Price catalog"}`,
      href: "/material-prices"
    });
  }

  for (const row of archivesRes.data ?? []) {
    results.push({
      id: row.id,
      type: "archive",
      label: row.title,
      subtitle: `PDF archive |  ${(row.projects as { name?: string } | null)?.name ?? "-"}`,
      href: "/situations"
    });
  }

  return NextResponse.json({ results: results.slice(0, 30) });
}
