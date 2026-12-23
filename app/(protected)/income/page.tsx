import { bulkEditIncome, createIncome, deleteIncome, restoreIncome, updateIncome } from "@/app/actions";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { getPublicAppSettings } from "@/lib/app-settings";
import { getCurrentRole } from "@/lib/auth";
import { formatDateHR } from "@/lib/date-format";
import { getLegacyArchivesWithFallback } from "@/lib/legacy-archives";
import { createClient } from "@/lib/supabase/server";
import { vatRateForProjectId } from "@/lib/tax";
import { term } from "@/lib/ui-glossary";
import { formatMoney } from "@/lib/utils/money";
import { FilterBar } from "@/components/filter-bar";

type IncomeSearchParams = {
  project_id?: string;
  from?: string;
  to?: string;
  q?: string;
};

function toDateOnly(value: string | null | undefined) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const dateOnly = raw.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(dateOnly) ? dateOnly : null;
}

export default async function IncomePage(
  props: {
    searchParams?: Promise<IncomeSearchParams>;
  }
) {
  const searchParams = await props.searchParams;
  const role = await getCurrentRole();
  const settings = await getPublicAppSettings();
  const supabase = await createClient();
  const restoreThreshold = new Date(Date.now() - 10_000).toISOString();
  const projectFilter = String(searchParams?.project_id ?? "");
  const fromFilter = String(searchParams?.from ?? "");
  const toFilter = String(searchParams?.to ?? "");
  const textFilterRaw = String(searchParams?.q ?? "").trim();
  const textFilter = textFilterRaw.toLowerCase();

  let incomeQuery = supabase
    .from("income")
    .select("id, project_id, amount, date, note, projects(name), deleted_at")
    .order("date", { ascending: false })
    .is("deleted_at", null)
    .limit(120);

  if (projectFilter) incomeQuery = incomeQuery.eq("project_id", projectFilter);
  if (fromFilter) incomeQuery = incomeQuery.gte("date", fromFilter);
  if (toFilter) incomeQuery = incomeQuery.lte("date", toFilter);

  const [{ data: projects }, { data: income }, { data: restorableIncome }] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name")
      .order("name", { ascending: true }),
    incomeQuery,
    supabase
      .from("income")
      .select("id, amount, date, projects(name), deleted_at")
      .not("deleted_at", "is", null)
      .gte("deleted_at", restoreThreshold)
      .order("deleted_at", { ascending: false })
      .limit(30)
  ]);
  const incomeRows = (income ?? []).filter((item) => {
    if (!textFilter) return true;
    const hay = `${item.note ?? ""} ${(item.projects as { name?: string } | null)?.name ?? ""}`.toLowerCase();
    return hay.includes(textFilter);
  });

  const projectNameById = new Map((projects ?? []).map((project) => [project.id, project.name]));
  const legacyArchives = await getLegacyArchivesWithFallback(supabase, {
    projectNameById,
    limit: 1000
  });
  const paidLegacyRows = legacyArchives
    .filter((row) => row.is_paid)
    .map((row) => {
      const payoutNet =
        Math.max(0, Number(row.total_net_cents ?? 0) - Number(row.paid_to_date_net_cents ?? 0)) / 100;
      const payoutGross = payoutNet * (1 + vatRateForProjectId(row.project_id, settings));
      const date = toDateOnly(row.paid_at) ?? toDateOnly(row.created_at);
      return {
        id: `${row.source}:${row.source_id}`,
        project_id: row.project_id,
        project_name: row.project_name,
        date,
        amount: payoutGross,
        title: row.title
      };
    })
    .filter((row): row is { id: string; project_id: string; project_name: string; date: string; amount: number; title: string } => Boolean(row.date))
    .filter((row) => (projectFilter ? row.project_id === projectFilter : true))
    .filter((row) => (fromFilter ? row.date >= fromFilter : true))
    .filter((row) => (toFilter ? row.date <= toFilter : true))
    .filter((row) => {
      if (!textFilter) return true;
      const hay = `${row.title} ${row.project_name}`.toLowerCase();
      return hay.includes(textFilter);
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const manualIncomeTotal = incomeRows.reduce((acc, item) => acc + Number(item.amount ?? 0), 0);
  const legacyIncomeTotal = paidLegacyRows.reduce((acc, item) => acc + Number(item.amount ?? 0), 0);
  const totalIncome = manualIncomeTotal + legacyIncomeTotal;
  const totalEntries = incomeRows.length + paidLegacyRows.length;
  const avgIncome = totalEntries > 0 ? totalIncome / totalEntries : 0;
  const projectCount = new Set([
    ...incomeRows.map((item) => item.project_id),
    ...paidLegacyRows.map((item) => item.project_id)
  ]).size;
  const money = (value: number, fractionDigits = 2) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits
    });

  return (
    <section className="space-y-5">
      <div>
        <h2 className="section-title">Prihodi</h2>
        <p className="section-subtitle">Evidencija naplate po projektu sa jasnim finansijskim tragom.</p>
      </div>

      {restorableIncome && restorableIncome.length > 0 ? (
        <article className="card border-amber-200 bg-amber-50/60">
          <h3 className="section-title text-amber-900">Nedavno obrisani prihodi</h3>
          <p className="section-subtitle text-amber-700">Vraćanje je dostupno 10 sekundi nakon brisanja.</p>
          <div className="mt-3 grid gap-2">
            {restorableIncome.map((row) => (
              <form key={row.id} action={restoreIncome} className="row-between rounded-xl border border-amber-200 bg-white px-3 py-2">
                <input type="hidden" name="id" value={row.id} />
                <p className="text-sm text-slate-700">
                  {(row.projects as { name?: string } | null)?.name ?? "-"} | {money(Number(row.amount), 2)}
                </p>
                <button type="submit" className="secondary">
                  Vrati
                </button>
              </form>
            ))}
          </div>
        </article>
      ) : null}
      <div className="stat-grid">
        <article className="stat-card">
          <p className="stat-label">Ukupni prihodi</p>
          <p className="stat-value">{money(totalIncome, 0)}</p>
          <p className="stat-meta">{`Unosi: ${money(manualIncomeTotal, 0)} | Arhiva starih: ${money(legacyIncomeTotal, 0)}`}</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Prosjecna uplata</p>
          <p className="stat-value">{money(avgIncome, 0)}</p>
          <p className="stat-meta">Po transakciji</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Projekata u naplati</p>
          <p className="stat-value">{projectCount}</p>
          <p className="stat-meta">Sa evidentiranim prihodima</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Unosi</p>
          <p className="stat-value">{totalEntries}</p>
          <p className="stat-meta">Prikazan opseg</p>
        </article>
      </div>

      {role === "admin" || role === "voditelj" ? (
        <form action={createIncome} className="form-shell">
          <div>
            <h3 className="section-title">Novi prihod</h3>
            <p className="section-subtitle">Dodaj uplatu i povezi je sa projektom.</p>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Projekt</span>
              <select name="project_id" required>
                <option value="">Odaberi projekt</option>
                {(projects ?? []).map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Iznos ({settings.default_currency})</span>
              <input name="amount" type="number" step="0.01" required />
            </label>

            <label className="field">
              <span>Datum</span>
              <input name="date" type="date" required />
            </label>

            <label className="field">
              <span>Napomena</span>
              <input name="note" />
            </label>
          </div>

          <div className="pt-1">
            <button type="submit">{term("save")} prihod</button>
          </div>
        </form>
      ) : (
        <article className="card">
          <p className="small">Unos prihoda je dostupan samo admin korisniku.</p>
        </article>
      )}

      {role === "admin" || role === "voditelj" ? (
        <form action={bulkEditIncome} className="form-shell">
          <div>
            <h3 className="section-title">Masovno uređivanje prihoda</h3>
            <p className="section-subtitle">Promijeni projekt/datum/napomenu za više redaka odjednom.</p>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Scope projekt (opcionalno)</span>
              <select name="scope_project_id">
                <option value="">Svi projekti</option>
                {(projects ?? []).map((project) => (
                  <option key={`scope-${project.id}`} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Od datuma</span>
              <input type="date" name="from" />
            </label>
            <label className="field">
              <span>Do datuma</span>
              <input type="date" name="to" />
            </label>
            <label className="field">
              <span>Novi projekt</span>
              <select name="project_id">
                <option value="">Ne mijenjaj</option>
                {(projects ?? []).map((project) => (
                  <option key={`target-${project.id}`} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Novi datum</span>
              <input type="date" name="date" />
            </label>
            <label className="field">
              <span>Napomena (override)</span>
              <input name="note" placeholder="npr. Grupna korekcija" />
            </label>
          </div>
          <button type="submit" className="secondary">
            Primijeni masovno
          </button>
        </form>
      ) : null}

      <FilterBar title="Filter prihoda" subtitle="Reusable filter bar za prihode.">
        <form className="form-grid" method="get">
          <label className="field">
            <span>Projekt</span>
            <select name="project_id" defaultValue={projectFilter}>
              <option value="">Svi projekti</option>
              {(projects ?? []).map((project) => (
                <option key={`f-${project.id}`} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Od datuma</span>
            <input type="date" name="from" defaultValue={fromFilter} />
          </label>
          <label className="field">
            <span>Do datuma</span>
            <input type="date" name="to" defaultValue={toFilter} />
          </label>
          <label className="field">
            <span>Tekst</span>
            <input name="q" defaultValue={textFilterRaw} placeholder="Napomena ili projekt..." />
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" className="secondary">Primijeni</button>
            <a href="/income" className="button secondary">Reset</a>
          </div>
        </form>
      </FilterBar>

      <article className="card">
        <div className="mb-4">
          <h3 className="section-title">Zadnji prihodi</h3>
          <p className="section-subtitle">Poslednjih 30 evidentiranih uplata.</p>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Datum</th>
                <th>Projekt</th>
                <th className="text-right">Iznos</th>
                <th>Napomena</th>
                {role === "admin" || role === "voditelj" ? <th>Uredi</th> : null}
              </tr>
            </thead>
            <tbody>
              {incomeRows.map((item) => (
                <tr key={item.id}>
                  <td>{formatDateHR(item.date)}</td>
                  <td className="font-medium text-slate-900">
                    {(item.projects as { name?: string } | null)?.name ?? "-"}
                  </td>
                  <td className="num">{money(Number(item.amount), 2)}</td>
                  <td>{item.note || "-"}</td>
                  {role === "admin" || role === "voditelj" ? (
                    <td>
                      <details className="details-shell">
                        <summary>Uredi</summary>
                        <form action={updateIncome} className="mt-3 grid gap-2">
                          <input type="hidden" name="id" value={item.id} />
                          <label className="field">
                            <span>Projekt</span>
                            <select name="project_id" defaultValue={item.project_id} required>
                              {(projects ?? []).map((project) => (
                                <option key={project.id} value={project.id}>
                                  {project.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="field">
                            <span>Iznos</span>
                            <input
                              name="amount"
                              type="number"
                              step="0.01"
                              defaultValue={Number(item.amount)}
                              required
                            />
                          </label>
                          <label className="field">
                            <span>Datum</span>
                            <input name="date" type="date" defaultValue={item.date} required />
                          </label>
                          <label className="field">
                            <span>Napomena</span>
                            <input name="note" defaultValue={item.note ?? ""} />
                          </label>
                          <button type="submit">{term("saveChanges")}</button>
                        </form>
                        <form action={deleteIncome} className="action-stack">
                          <input type="hidden" name="id" value={item.id} />
                          <button className="secondary" type="submit">
                            Obrisi prihod
                          </button>
                        </form>
                      </details>
                    </td>
                  ) : null}
                </tr>
              ))}
              {incomeRows.length === 0 ? <EmptyTableStateRow colSpan={role === "admin" || role === "voditelj" ? 5 : 4} /> : null}
            </tbody>
          </table>
        </div>
      </article>

      <article className="card">
        <div className="mb-4">
          <h3 className="section-title">Plaćene stare situacije (Arhiva)</h3>
          <p className="section-subtitle">Automatski obračunato iz arhive starih situacija koje su označene kao plaćene.</p>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Datum</th>
                <th>Projekt</th>
                <th>Naziv</th>
                <th className="text-right">Iznos</th>
              </tr>
            </thead>
            <tbody>
              {paidLegacyRows.map((item) => (
                <tr key={item.id}>
                  <td>{formatDateHR(item.date)}</td>
                  <td className="font-medium text-slate-900">{item.project_name || projectNameById.get(item.project_id) || "-"}</td>
                  <td>{item.title}</td>
                  <td className="num">{money(item.amount, 2)}</td>
                </tr>
              ))}
              {paidLegacyRows.length === 0 ? <EmptyTableStateRow colSpan={4} /> : null}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
