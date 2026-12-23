import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SavedViews } from "@/components/saved-views";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

type SearchParams = {
  q?: string;
  type?: string;
};

type InvoiceProjectRef = { name?: string } | Array<{ name?: string }> | null;
type ProjectRef = { name?: string } | Array<{ name?: string }> | null;

function likeValue(q: string) {
  return `%${q.replace(/[%_,()]/g, "").slice(0, 64)}%`;
}

export default async function SearchPage(
  props: {
    searchParams?: Promise<SearchParams>;
  }
) {
  const searchParams = await props.searchParams;
  await requireUser();
  const supabase = await createClient();
  const q = String(searchParams?.q ?? "").trim();
  const type = String(searchParams?.type ?? "all").trim();

  let projectRows: Array<{ id: string; name: string; client: string | null }> = [];
  let workerRows: Array<{ id: string; name: string }> = [];
  let invoiceRows: Array<{ id: string; invoice_no: string; projects: InvoiceProjectRef }> = [];
  let sheetRows: Array<{ id: string; name: string }> = [];
  let assetRows: Array<{ id: string; name: string; category: string; projects: ProjectRef }> = [];
  let materialRows: Array<{ id: string; name: string; supplier: string | null }> = [];
  let archiveRows: Array<{ id: string; title: string; projects: ProjectRef }> = [];

  if (q.length >= 2) {
    const like = likeValue(q);
    const [projects, workers, invoices, sheets, assets, materials, archives] = await Promise.all([
      type === "all" || type === "projects"
        ? supabase.from("projects").select("id, name, client").or(`name.ilike.${like},client.ilike.${like}`).limit(30)
        : Promise.resolve({ data: [] as Array<{ id: string; name: string; client: string | null }> }),
      type === "all" || type === "workers"
        ? supabase.from("workers").select("id, name").ilike("name", like).limit(30)
        : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
      type === "all" || type === "invoices"
        ? supabase.from("invoices").select("id, invoice_no, projects(name)").ilike("invoice_no", like).limit(30)
        : Promise.resolve({ data: [] as Array<{ id: string; invoice_no: string; projects: InvoiceProjectRef }> }),
      type === "all" || type === "cost_sheets"
        ? supabase.from("cost_sheets").select("id, name").ilike("name", like).limit(30)
        : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
      type === "all" || type === "assets"
        ? supabase.from("asset_items").select("id, name, category, projects(name)").ilike("name", like).limit(30)
        : Promise.resolve({ data: [] as Array<{ id: string; name: string; category: string; projects: ProjectRef }> }),
      type === "all" || type === "materials"
        ? supabase.from("material_price_catalog").select("id, name, supplier").or(`name.ilike.${like},supplier.ilike.${like}`).limit(30)
        : Promise.resolve({ data: [] as Array<{ id: string; name: string; supplier: string | null }> }),
      type === "all" || type === "archives"
        ? supabase.from("legacy_situation_archives").select("id, title, projects(name)").ilike("title", like).limit(30)
        : Promise.resolve({ data: [] as Array<{ id: string; title: string; projects: ProjectRef }> })
    ]);

    projectRows = projects.data ?? [];
    workerRows = workers.data ?? [];
    invoiceRows = invoices.data ?? [];
    sheetRows = sheets.data ?? [];
    assetRows = assets.data ?? [];
    materialRows = materials.data ?? [];
    archiveRows = archives.data ?? [];
  }

  const facets = [
    { key: "projects", label: "Projekti", count: projectRows.length },
    { key: "workers", label: "Radnici", count: workerRows.length },
    { key: "invoices", label: "Računi", count: invoiceRows.length },
    { key: "cost_sheets", label: "Troškovnici", count: sheetRows.length },
    { key: "assets", label: "Imovina", count: assetRows.length },
    { key: "materials", label: "Materijali", count: materialRows.length },
    { key: "archives", label: "PDF arhiva", count: archiveRows.length }
  ];

  return (
    <section className="space-y-5">
      <PageHeader
        eyebrow="Danas / Pretraga"
        title="Advanced pretraga"
        description="Jedan ulaz za module, projekte, račune, imovinu, katalog materijala i arhivu dokumenata."
        focusText="Za duboke ekrane prvo koristi Ctrl/Cmd + K, a ovdje radi širu facet pretragu i spremi si filtre koje često koristiš."
        meta={[`Upit: ${q || "-"}`, `Ukupno grupa: ${facets.length}`]}
        tabs={[
          { href: "#filters", label: "Filteri" },
          { href: "#results", label: "Rezultati" }
        ]}
      />

      <SavedViews scope="search" />

      <article id="filters" className="form-shell">
        <form className="form-grid" method="get">
          <label className="field md:col-span-2">
            <span>Upit</span>
            <input name="q" defaultValue={q} placeholder="Upiši barem 2 znaka" />
          </label>
          <label className="field">
            <span>Tip</span>
            <select name="type" defaultValue={type}>
              <option value="all">Sve</option>
              <option value="projects">Projekti</option>
              <option value="workers">Radnici</option>
              <option value="invoices">Računi</option>
              <option value="cost_sheets">Troškovnici</option>
              <option value="assets">Imovina</option>
              <option value="materials">Materijali</option>
              <option value="archives">PDF arhiva</option>
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button type="submit">Pretraži</button>
            <a href="/search" className="button secondary">Reset</a>
          </div>
        </form>
      </article>

      <div className="stat-grid">
        {facets.map((facet) => (
          <article key={facet.key} className="stat-card">
            <p className="stat-label">{facet.label}</p>
            <p className="stat-value">{facet.count}</p>
            <p className="stat-meta">Rezultata</p>
          </article>
        ))}
      </div>

      <div id="results" className="grid gap-4 xl:grid-cols-2">
        <article className="card">
          <h3 className="section-title">Projekti</h3>
          <div className="mt-2 space-y-2">
            {projectRows.map((row) => (
              <Link key={row.id} href={`/projects/${row.id}/overview`} className="block rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50">
                <p className="text-sm font-semibold text-slate-900">{row.name}</p>
                <p className="small">{row.client ?? "-"}</p>
              </Link>
            ))}
            {projectRows.length === 0 ? <p className="small">Nema rezultata.</p> : null}
          </div>
        </article>

        <article className="card">
          <h3 className="section-title">Radnici</h3>
          <div className="mt-2 space-y-2">
            {workerRows.map((row) => (
              <Link key={row.id} href="/workers" className="block rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50">
                <p className="text-sm font-semibold text-slate-900">{row.name}</p>
              </Link>
            ))}
            {workerRows.length === 0 ? <p className="small">Nema rezultata.</p> : null}
          </div>
        </article>

        <article className="card">
          <h3 className="section-title">Računi</h3>
          <div className="mt-2 space-y-2">
            {invoiceRows.map((row) => (
              <Link key={row.id} href={`/receipts/${row.id}/preview`} className="block rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50">
                <p className="text-sm font-semibold text-slate-900">{row.invoice_no}</p>
                <p className="small">
                  {Array.isArray(row.projects) ? (row.projects[0]?.name ?? "-") : (row.projects?.name ?? "-")}
                </p>
              </Link>
            ))}
            {invoiceRows.length === 0 ? <p className="small">Nema rezultata.</p> : null}
          </div>
        </article>

        <article className="card">
          <h3 className="section-title">Troškovnici</h3>
          <div className="mt-2 space-y-2">
            {sheetRows.map((row) => (
              <Link key={row.id} href={`/cost-sheets/${row.id}`} className="block rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50">
                <p className="text-sm font-semibold text-slate-900">{row.name}</p>
              </Link>
            ))}
            {sheetRows.length === 0 ? <p className="small">Nema rezultata.</p> : null}
          </div>
        </article>

        <article className="card">
          <h3 className="section-title">Imovina</h3>
          <div className="mt-2 space-y-2">
            {assetRows.map((row) => (
              <Link key={row.id} href={`/assets/${row.category}`} className="block rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50">
                <p className="text-sm font-semibold text-slate-900">{row.name}</p>
                <p className="small">
                  {Array.isArray(row.projects) ? (row.projects[0]?.name ?? row.category) : (row.projects?.name ?? row.category)}
                </p>
              </Link>
            ))}
            {assetRows.length === 0 ? <p className="small">Nema rezultata.</p> : null}
          </div>
        </article>

        <article className="card">
          <h3 className="section-title">Materijali</h3>
          <div className="mt-2 space-y-2">
            {materialRows.map((row) => (
              <Link key={row.id} href="/material-prices" className="block rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50">
                <p className="text-sm font-semibold text-slate-900">{row.name}</p>
                <p className="small">{row.supplier ?? "Katalog materijala"}</p>
              </Link>
            ))}
            {materialRows.length === 0 ? <p className="small">Nema rezultata.</p> : null}
          </div>
        </article>

        <article className="card">
          <h3 className="section-title">PDF arhiva</h3>
          <div className="mt-2 space-y-2">
            {archiveRows.map((row) => (
              <Link key={row.id} href="/situations" className="block rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50">
                <p className="text-sm font-semibold text-slate-900">{row.title}</p>
                <p className="small">
                  {Array.isArray(row.projects) ? (row.projects[0]?.name ?? "-") : (row.projects?.name ?? "-")}
                </p>
              </Link>
            ))}
            {archiveRows.length === 0 ? <p className="small">Nema rezultata.</p> : null}
          </div>
        </article>
      </div>
    </section>
  );
}
