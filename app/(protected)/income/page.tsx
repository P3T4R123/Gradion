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
        <h2 className="section-title">Income</h2>
        <p className="section-subtitle">Billing records per project with a clear financial trail.</p>
      </div>

      {restorableIncome && restorableIncome.length > 0 ? (
        <article className="card border-amber-200 bg-amber-50/60">
          <h3 className="section-title text-amber-900">Recently deleted earnings</h3>
          <p className="section-subtitle text-amber-700">Restore is available 10 seconds after deletion.</p>
          <div className="mt-3 grid gap-2">
            {restorableIncome.map((row) => (
              <form key={row.id} action={restoreIncome} className="row-between rounded-xl border border-amber-200 bg-white px-3 py-2">
                <input type="hidden" name="id" value={row.id} />
                <p className="text-sm text-slate-700">
                  {(row.projects as { name?: string } | null)?.name ?? "-"} | {money(Number(row.amount), 2)}
                </p>
                <button type="submit" className="secondary">Bring it back
                </button>
              </form>
            ))}
          </div>
        </article>
      ) : null}
      <div className="stat-grid">
        <article className="stat-card">
          <p className="stat-label">Total income</p>
          <p className="stat-value">{money(totalIncome, 0)}</p>
          <p className="stat-meta">{`Entries: ${money(manualIncomeTotal, 0)} | Archive of old ones: ${money(legacyIncomeTotal, 0)}`}</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Average payment</p>
          <p className="stat-value">{money(avgIncome, 0)}</p>
          <p className="stat-meta">Per transaction</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Projects in collection</p>
          <p className="stat-value">{projectCount}</p>
          <p className="stat-meta">With recorded income</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Entries</p>
          <p className="stat-value">{totalEntries}</p>
          <p className="stat-meta">Scope shown</p>
        </article>
      </div>

      {role === "admin" || role === "voditelj" ? (
        <form action={createIncome} className="form-shell">
          <div>
            <h3 className="section-title">New income</h3>
            <p className="section-subtitle">Add the payment and link it to the project.</p>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Project</span>
              <select name="project_id" required>
                <option value="">Select a project</option>
                {(projects ?? []).map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Amount ({settings.default_currency})</span>
              <input name="amount" type="number" step="0.01" required />
            </label>

            <label className="field">
              <span>Date</span>
              <input name="date" type="date" required />
            </label>

            <label className="field">
              <span>Remark</span>
              <input name="note" />
            </label>
          </div>

          <div className="pt-1">
            <button type="submit">{term("save")}income</button>
          </div>
        </form>
      ) : (
        <article className="card">
          <p className="small">Income entry is available only to the admin user.</p>
        </article>
      )}

      {role === "admin" || role === "voditelj" ? (
        <form action={bulkEditIncome} className="form-shell">
          <div>
            <h3 className="section-title">Bulk income editing</h3>
            <p className="section-subtitle">Change project/date/note for multiple lines at once.</p>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Scope project (optional)</span>
              <select name="scope_project_id">
                <option value="">All projects</option>
                {(projects ?? []).map((project) => (
                  <option key={`scope-${project.id}`} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>From the date</span>
              <input type="date" name="from" />
            </label>
            <label className="field">
              <span>To date</span>
              <input type="date" name="to" />
            </label>
            <label className="field">
              <span>New project</span>
              <select name="project_id">
                <option value="">Leave unchanged</option>
                {(projects ?? []).map((project) => (
                  <option key={`target-${project.id}`} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>New date</span>
              <input type="date" name="date" />
            </label>
            <label className="field">
              <span>Note (override)</span>
              <input name="note" placeholder="eg group correction" />
            </label>
          </div>
          <button type="submit" className="secondary">
            Apply to selected
          </button>
        </form>
      ) : null}

      <FilterBar title="Income filter" subtitle="Filter recorded income.">
        <form className="form-grid" method="get">
          <label className="field">
            <span>Project</span>
            <select name="project_id" defaultValue={projectFilter}>
              <option value="">All projects</option>
              {(projects ?? []).map((project) => (
                <option key={`f-${project.id}`} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>From the date</span>
            <input type="date" name="from" defaultValue={fromFilter} />
          </label>
          <label className="field">
            <span>To date</span>
            <input type="date" name="to" defaultValue={toFilter} />
          </label>
          <label className="field">
            <span>Text</span>
            <input name="q" defaultValue={textFilterRaw} placeholder="Note or project..." />
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" className="secondary">Apply</button>
            <a href="/income" className="button secondary">Reset</a>
          </div>
        </form>
      </FilterBar>

      <article className="card">
        <div className="mb-4">
          <h3 className="section-title">Last income</h3>
          <p className="section-subtitle">The last 30 recorded payments.</p>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Project</th>
                <th className="text-right">Amount</th>
                <th>Remark</th>
                {role === "admin" || role === "voditelj" ? <th>Edit</th> : null}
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
                        <summary>Edit</summary>
                        <form action={updateIncome} className="mt-3 grid gap-2">
                          <input type="hidden" name="id" value={item.id} />
                          <label className="field">
                            <span>Project</span>
                            <select name="project_id" defaultValue={item.project_id} required>
                              {(projects ?? []).map((project) => (
                                <option key={project.id} value={project.id}>
                                  {project.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="field">
                            <span>Amount</span>
                            <input
                              name="amount"
                              type="number"
                              step="0.01"
                              defaultValue={Number(item.amount)}
                              required
                            />
                          </label>
                          <label className="field">
                            <span>Date</span>
                            <input name="date" type="date" defaultValue={item.date} required />
                          </label>
                          <label className="field">
                            <span>Remark</span>
                            <input name="note" defaultValue={item.note ?? ""} />
                          </label>
                          <button type="submit">{term("saveChanges")}</button>
                        </form>
                        <form action={deleteIncome} className="action-stack">
                          <input type="hidden" name="id" value={item.id} />
                          <button className="secondary" type="submit">Delete income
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
          <h3 className="section-title">Paid old progress certificates (Archive)</h3>
          <p className="section-subtitle">Automatically calculated from the archive of old progress certificates marked as paid.</p>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Project</th>
                <th>Name</th>
                <th className="text-right">Amount</th>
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
