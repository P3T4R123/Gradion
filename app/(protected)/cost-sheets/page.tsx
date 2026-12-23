import Link from "next/link";
import { ActionMenu } from "@/components/action-menu";
import { createCostSheet, deleteCostSheet, duplicateCostSheet } from "./actions";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { CostSheetsModuleTabs } from "@/components/cost-sheets-module-tabs";
import { PageHeader } from "@/components/page-header";
import { QuickAddPanel } from "@/components/quick-add-panel";
import { StatusBadge } from "@/components/status-badge";
import { getPublicAppSettings } from "@/lib/app-settings";
import { requireAdmin } from "@/lib/auth";
import { getCostSheetTemplateOptions } from "@/lib/cost-sheet-templates";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils/money";
import { CostSheetsImporter } from "@/components/cost-sheets-importer";

type CostSheetsSearchParams = {
  projectId?: string;
  error?: string;
  new?: string;
};

export default async function CostSheetsPage(
  props: {
    searchParams?: Promise<CostSheetsSearchParams>;
  }
) {
  const searchParams = await props.searchParams;
  await requireAdmin();
  const settings = await getPublicAppSettings();
  const supabase = await createClient();
  const selectedProjectId = searchParams?.projectId ?? "";
  const errorMessage = searchParams?.error ? decodeURIComponent(searchParams.error) : "";
  const templateOptions = getCostSheetTemplateOptions();

  const [{ data: projects }, { data: sheets }, { data: activeItems }] = await Promise.all([
    supabase.from("projects").select("id, name").order("name", { ascending: true }),
    supabase
      .from("cost_sheets")
      .select("id, project_id, name, notes, status, created_at, projects(name)")
      .order("created_at", { ascending: false }),
    supabase
      .from("cost_sheet_items")
      .select("cost_sheet_id, quantity, unit_price")
      .is("deleted_at", null)
  ]);

  const totalBySheet = new Map<string, number>();
  for (const item of activeItems ?? []) {
    const prev = totalBySheet.get(item.cost_sheet_id) ?? 0;
    totalBySheet.set(
      item.cost_sheet_id,
      prev + Number(item.quantity ?? 0) * Number(item.unit_price ?? 0)
    );
  }

  const filteredSheets = (sheets ?? []).filter((sheet) => {
    if (!selectedProjectId) return true;
    return sheet.project_id === selectedProjectId;
  });
  const money = (value: number) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  return (
    <section className="space-y-5">
      <PageHeader
        eyebrow="Dokumenti / Troškovnici"
        title="Troškovnici"
        description="Ulazna točka za novi troškovnik, import iz Excela i nastavak rada na postojećim verzijama bez prenatrpanog sidebara."
        focusText="Najčešći tok je: odaberi projekt, otvori quick-add ili import, pa tek onda idi u editor stavki."
        meta={[
          `Projekata: ${(projects ?? []).length}`,
          `Troškovnika: ${(sheets ?? []).length}`,
          selectedProjectId ? "Filter: 1 projekt" : "Filter: svi projekti"
        ]}
        tabs={[
          { href: "#quick-add", label: "Novi" },
          { href: "#import", label: "Import" },
          { href: "#list", label: "Lista" }
        ]}
        actions={
          <>
            <Link href="#quick-add" className="button">
              Novi troškovnik
            </Link>
            <ActionMenu
              label="Pomoćni pregledi"
              secondary
              items={[
                {
                  label: "Cijene materijala",
                  description: "Katalog materijala i zadnjih nabavnih cijena.",
                  href: "/material-prices"
                },
                {
                  label: "Predviđeni trošak",
                  description: "Procjena materijala i rada po stavkama.",
                  href: "/cost-sheets/estimates"
                },
                {
                  label: "Nedovršene stavke",
                  description: "Stavke troškovnika koje nisu izvedene 100%.",
                  href: "/cost-sheets/progress"
                }
              ]}
            />
          </>
        }
      />

      <CostSheetsModuleTabs />

      {errorMessage ? (
        <article className="card border border-red-200 bg-red-50">
          <p className="danger">{errorMessage}</p>
        </article>
      ) : null}

      <section id="quick-add">
        <QuickAddPanel
          title="Novi troškovnik"
          defaultOpen={searchParams?.new === "1" || (sheets ?? []).length === 0}
        >
          <form action={createCostSheet} className="form-shell !border-0 !bg-transparent !p-0 !shadow-none">
            <div className="form-grid">
              <label className="field">
                <span>Projekt</span>
                <select name="project_id" required defaultValue={selectedProjectId || ""}>
                  <option value="" disabled>
                    Odaberi projekt
                  </option>
                  {(projects ?? []).map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
                <p className="field-hint">Obavezno. Ako već filtriraš po projektu, polje će biti unaprijed odabrano.</p>
              </label>
              <label className="field">
                <span>Naziv troškovnika</span>
                <input name="name" required placeholder="npr. Troškovnik faza 1" />
                <p className="field-hint">Obavezno. Koristi naziv po fazi ili verziji da se kasnije lako razlikuje.</p>
              </label>
            </div>

            <details className="details-shell">
              <summary>Napredna polja</summary>
              <div className="mt-4 space-y-4">
                <div className="form-grid">
                  <label className="field">
                    <span>Status</span>
                    <select name="status" defaultValue="draft">
                      <option value="draft">draft</option>
                      <option value="final">final</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Starter template</span>
                    <select name="template_key" defaultValue="">
                      <option value="">Prazan troškovnik</option>
                      {templateOptions.map((template) => (
                        <option key={template.key} value={template.key}>
                          {template.label}
                        </option>
                      ))}
                    </select>
                    <p className="field-hint">Opcionalno. Odmah ubacuje početne kategorije i stavke za odabrani tip radova.</p>
                  </label>
                </div>
                <label className="field">
                  <span>Bilješke</span>
                  <textarea name="notes" placeholder="Napomena za uredsko korištenje ili tim..." />
                  <p className="field-hint">Opcionalno. Ovdje stavi samo informaciju koja pomaže sljedećem otvaranju.</p>
                </label>
              </div>
            </details>

            <div>
              <button type="submit" disabled={(projects ?? []).length === 0}>
                Kreiraj troškovnik
              </button>
              {(projects ?? []).length === 0 ? (
                <p className="small mt-2">
                  Prvo kreiraj barem jedan projekt, pa tek onda troškovnik.
                </p>
              ) : null}
            </div>
          </form>
        </QuickAddPanel>
      </section>

      <section id="import">
        <CostSheetsImporter
          projects={(projects ?? []).map((project) => ({ id: project.id, name: project.name }))}
          defaultProjectId={selectedProjectId}
        />
      </section>

      <article id="list" className="card">
        <div className="mb-4 row-between">
          <div>
            <h3 className="section-title">Svi troškovnici</h3>
            <p className="section-subtitle">Pregled statusa i ukupnih iznosa.</p>
          </div>
          <form method="get" className="row">
            <select name="projectId" defaultValue={selectedProjectId}>
              <option value="">Svi projekti</option>
              {(projects ?? []).map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
            <button type="submit" className="secondary">
              Filtriraj
            </button>
          </form>
        </div>

        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Naziv</th>
                <th>Projekt</th>
                <th>Status</th>
                <th className="text-right">Total</th>
                <th>Akcije</th>
              </tr>
            </thead>
            <tbody>
              {filteredSheets.map((sheet) => {
                const total = totalBySheet.get(sheet.id) ?? 0;
                return (
                  <tr key={sheet.id}>
                    <td className="font-medium text-slate-900">{sheet.name}</td>
                    <td>{(sheet.projects as { name?: string } | null)?.name ?? "-"}</td>
                    <td>
                      <StatusBadge status={sheet.status} />
                    </td>
                    <td className="num">{money(total)}</td>
                    <td>
                      <div className="row">
                        <Link href={`/cost-sheets/${sheet.id}`} className="button">
                          Otvori
                        </Link>
                        <details className="details-shell table-action-details">
                          <summary>Više</summary>
                          <div className="table-action-menu">
                            <p className="table-action-menu-label">Izvoz</p>
                            <a href={`/api/cost-sheets/${sheet.id}/export?format=xlsx`} className="button secondary">
                              Excel (XLSX)
                            </a>
                            <a href={`/api/cost-sheets/${sheet.id}/export?format=csv`} className="button secondary">
                              CSV
                            </a>
                            <a href={`/api/cost-sheets/${sheet.id}/export?format=json`} className="button secondary">
                              JSON
                            </a>
                            <p className="table-action-menu-label">Upravljanje</p>
                            <form action={duplicateCostSheet}>
                              <input type="hidden" name="id" value={sheet.id} />
                              <button type="submit" className="secondary w-full">
                                Dupliciraj
                              </button>
                            </form>
                            <form action={deleteCostSheet}>
                              <input type="hidden" name="id" value={sheet.id} />
                              <button type="submit" className="danger w-full">
                                Obriši
                              </button>
                            </form>
                          </div>
                        </details>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredSheets.length === 0 ? (
                <EmptyTableStateRow colSpan={5} />
              ) : null}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
