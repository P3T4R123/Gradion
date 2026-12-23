import Link from "next/link";
import { CostSheetsModuleTabs } from "@/components/cost-sheets-module-tabs";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { getPublicAppSettings } from "@/lib/app-settings";
import { requireAdmin } from "@/lib/auth";
import { buildUnfinishedCostSheetRows } from "@/lib/cost-sheet-progress";
import { createClient } from "@/lib/supabase/server";
import { formatAmount, formatMoney } from "@/lib/utils/money";

type SearchParams = {
  projectId?: string;
};

type TableEntry =
  | { kind: "sheet"; sheetId: string; label: string }
  | {
      kind: "parent";
      rowId: string;
      displayCode: string;
      description: string;
    }
  | { kind: "item"; row: ReturnType<typeof buildUnfinishedCostSheetRows>["rows"][number] }
  | { kind: "subtotal"; categoryKey: string; label: string; total: number };

export default async function CostSheetsProgressPage(
  props: {
    searchParams?: Promise<SearchParams>;
  }
) {
  const searchParams = await props.searchParams;
  await requireAdmin();
  const supabase = await createClient();
  const settings = await getPublicAppSettings();

  const projectId = searchParams?.projectId ?? "";
  const { data: projects } = await supabase
    .from("projects")
    .select("id, name")
    .order("name", { ascending: true });

  if (!projectId) {
    return (
      <section className="space-y-5">
        <CostSheetsModuleTabs />

        <div>
          <h2 className="section-title">Nedovršene stavke troškovnika</h2>
          <p className="section-subtitle">
            Prvo odaberi projekt, pa se zatim prikazuju samo njegove nedovršene stavke.
          </p>
        </div>

        <article className="card max-w-2xl">
          <form method="get" className="form-grid">
            <label className="field">
              <span>Projekt</span>
              <select name="projectId" defaultValue="" required>
                <option value="" disabled>
                  Odaberi projekt
                </option>
                {(projects ?? []).map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end gap-2">
              <button type="submit">Prikaži nedovršene stavke</button>
            </div>
          </form>
        </article>
      </section>
    );
  }

  const { data: sheets } = await supabase
    .from("cost_sheets")
    .select("id, name, project_id, projects(name)")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });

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
    items: (items ?? []).map((item) => ({
      ...item,
      unit_price: item.unit_price
    })),
    certificates: certificates ?? [],
    certificateItems: certificateItems ?? []
  });

  const selectedProjectName =
    (projects ?? []).find((project) => project.id === projectId)?.name ?? "Projekt";

  const money = (value: number) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  const qty = (value: number) =>
    formatAmount(value, {
      format: settings.amount_format,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  const categoryTotals = new Map<string, number>();
  for (const row of progressData.rows) {
    categoryTotals.set(row.categoryKey, (categoryTotals.get(row.categoryKey) ?? 0) + row.lineTotal);
  }

  const entries: TableEntry[] = [];
  let lastSheetId: string | null = null;
  let lastParentItemId: string | null = null;
  for (let index = 0; index < progressData.rows.length; index += 1) {
    const row = progressData.rows[index];
    const next = progressData.rows[index + 1];

    if (progressData.sheetCount > 1 && row.sheetId !== lastSheetId) {
      entries.push({ kind: "sheet", sheetId: row.sheetId, label: row.sheetName });
      lastSheetId = row.sheetId;
      lastParentItemId = null;
    }

    if (row.parentItemId && row.parentItemId !== lastParentItemId) {
      entries.push({
        kind: "parent",
        rowId: row.parentItemId,
        displayCode: row.parentDisplayCode ?? "-",
        description: row.parentDescription ?? "Stavka"
      });
      lastParentItemId = row.parentItemId;
    }

    if (!row.parentItemId) {
      lastParentItemId = null;
    }

    entries.push({ kind: "item", row });

    if (!next || next.categoryKey !== row.categoryKey) {
      entries.push({
        kind: "subtotal",
        categoryKey: row.categoryKey,
        label: row.categorySummaryLabel,
        total: categoryTotals.get(row.categoryKey) ?? 0
      });
    }
  }

  return (
    <section className="space-y-5">
      <CostSheetsModuleTabs />

      <div>
        <h2 className="section-title">Nedovršene stavke troškovnika</h2>
        <p className="section-subtitle">
          Pregled samo za projekt: {selectedProjectName}.
        </p>
      </div>

      <article className="card">
        <form method="get" className="form-grid">
          <label className="field">
            <span>Projekt</span>
            <select name="projectId" defaultValue={projectId} required>
              {(projects ?? []).map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" className="secondary">
              Prikaži projekt
            </button>
            <Link href="/cost-sheets/progress" className="button secondary">
              Promijeni projekt
            </Link>
          </div>
        </form>
      </article>

      <div className="grid gap-3 sm:grid-cols-3">
        <article className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="kpi-label">Nedovršene stavke</p>
          <p className="text-xl font-semibold text-slate-900">{progressData.rows.length}</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="kpi-label">Preostala količina</p>
          <p className="text-xl font-semibold text-slate-900">{qty(progressData.totalRemainingQty)}</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="kpi-label">Preostali iznos</p>
          <p className="text-xl font-semibold text-slate-900">{money(progressData.totalRemainingAmount)}</p>
        </article>
      </div>

      <form action="/api/cost-sheets/progress/pdf" method="get" target="_blank">
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="exportSelection" value="1" />

        <article className="rounded-2xl border border-slate-300 bg-slate-100/80 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p className="section-subtitle m-0">
              Odznači stavke koje ne želiš uključiti u PDF export.
            </p>
            <button type="submit" className="secondary">
              PDF označenih stavki
            </button>
          </div>

          <div className="table-wrap">
            <table className="app-table min-w-[1160px]">
              <thead>
                <tr>
                  <th>PDF</th>
                  <th>R.B.</th>
                  <th>Opis</th>
                  <th>JM</th>
                  <th className="text-right">Količina</th>
                  <th className="text-right">Cijena</th>
                  <th className="text-right">Iznos</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry, index) => {
                  if (entry.kind === "sheet") {
                    return (
                      <tr key={`sheet-${entry.sheetId}-${index}`} className="bg-blue-50">
                        <td colSpan={7} className="font-semibold text-slate-900">
                          Troškovnik: {entry.label}
                        </td>
                      </tr>
                    );
                  }

                  if (entry.kind === "subtotal") {
                    return (
                      <tr key={`subtotal-${entry.categoryKey}-${index}`} className="bg-slate-900/5">
                        <td />
                        <td colSpan={5} className="font-semibold text-slate-900">
                          {entry.label}
                        </td>
                        <td className="num font-semibold text-slate-900">{money(entry.total)}</td>
                      </tr>
                    );
                  }

                  if (entry.kind === "parent") {
                    return (
                      <tr key={`parent-${entry.rowId}-${index}`} className="bg-white">
                        <td />
                        <td className="text-slate-900">{entry.displayCode}</td>
                        <td className="text-slate-900">{entry.description}</td>
                        <td />
                        <td />
                        <td />
                        <td />
                      </tr>
                    );
                  }

                  return (
                    <tr key={entry.row.id}>
                      <td>
                        <input
                          type="checkbox"
                          name="itemId"
                          value={entry.row.id}
                          defaultChecked
                          aria-label={`Uključi ${entry.row.displayCode} u PDF`}
                          className="h-4 w-4 accent-accent-600"
                        />
                      </td>
                      <td>{entry.row.displayCode}</td>
                      <td className="font-medium text-slate-900">{entry.row.description}</td>
                      <td>{entry.row.unit}</td>
                      <td className="num">{qty(entry.row.quantity)}</td>
                      <td className="num">{money(entry.row.unitPrice)}</td>
                      <td className="num">{money(entry.row.lineTotal)}</td>
                    </tr>
                  );
                })}
                {entries.length === 0 ? (
                  <EmptyTableStateRow
                    colSpan={7}
                    message="Nema nedovršenih stavki za odabrani projekt."
                  />
                ) : null}
              </tbody>
            </table>
          </div>
        </article>
      </form>

      <div className="row">
        <Link href={`/situations?projectId=${projectId}`} className="button secondary">
          Otvori situacije projekta
        </Link>
      </div>
    </section>
  );
}
