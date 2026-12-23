import { loadCostedWorkLogs } from "@/lib/worker-settlement-server";
import { requireAdmin } from "@/lib/auth";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { RunRemindersButton } from "@/components/run-reminders-button";
import { getPublicAppSettings } from "@/lib/app-settings";
import { formatDateHR } from "@/lib/date-format";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils/money";

function todayISO() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

function addDays(iso: string, delta: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + delta);
  return date.toISOString().slice(0, 10);
}

export default async function AlertsPage() {
  await requireAdmin();
  const settings = await getPublicAppSettings();
  const supabase = await createClient();
  const today = todayISO();
  const windowStart = addDays(today, -3);

  const [
    { data: invoices },
    { data: projects },
    { data: workLogs },
    { data: expenses },
    { data: income },
    { data: labor },
    { data: changeOrders }
  ] = await Promise.all([
    supabase
      .from("invoices")
      .select("id, invoice_no, project_id, due_date, amount, status, projects(name)")
      .eq("status", "issued"),
    supabase.from("projects").select("id, name, contract_value, status"),
    supabase
      .from("work_logs")
      .select("project_id, date")
      .is("deleted_at", null)
      .gte("date", windowStart)
      .lte("date", today),
    supabase
      .from("expenses")
      .select("id, project_id, scope, amount, category, description, date, projects(name)")
      .is("deleted_at", null),
    supabase.from("income").select("project_id, amount").is("deleted_at", null),
    loadCostedWorkLogs(supabase),
    supabase.from("project_change_orders").select("project_id, amount, status").eq("status", "approved")
  ]);

  const overdueInvoices = (invoices ?? []).filter(
    (invoice) => !!invoice.due_date && invoice.due_date < today
  );

  const hasRecentLogProjectIds = new Set((workLogs ?? []).map((row) => row.project_id));
  const missingLogs = (projects ?? []).filter(
    (project) => project.status === "aktivan" && !hasRecentLogProjectIds.has(project.id)
  );

  const expenseByProject = new Map<string, number>();
  for (const row of expenses ?? []) {
    if (row.scope === "overhead" || !row.project_id) continue;
    expenseByProject.set(row.project_id, (expenseByProject.get(row.project_id) ?? 0) + Number(row.amount ?? 0));
  }
  const incomeByProject = new Map<string, number>();
  for (const row of income ?? []) {
    incomeByProject.set(row.project_id, (incomeByProject.get(row.project_id) ?? 0) + Number(row.amount ?? 0));
  }
  const laborByProject = new Map<string, number>();
  for (const row of labor ?? []) {
    laborByProject.set(row.project_id, (laborByProject.get(row.project_id) ?? 0) + Number(row.earned_amount ?? 0));
  }
  const changeByProject = new Map<string, number>();
  for (const row of changeOrders ?? []) {
    changeByProject.set(row.project_id, (changeByProject.get(row.project_id) ?? 0) + Number(row.amount ?? 0));
  }

  const budgetWarnings = (projects ?? [])
    .map((project) => {
      const planned = Number(project.contract_value ?? 0) + (changeByProject.get(project.id) ?? 0);
      const spent = (expenseByProject.get(project.id) ?? 0) + (laborByProject.get(project.id) ?? 0);
      return { project, planned, spent, overrun: spent - planned };
    })
    .filter((item) => item.planned > 0 && item.overrun > 0)
    .sort((a, b) => b.overrun - a.overrun);

  const issuedUnpaidByProject = new Map<string, number>();
  for (const invoice of invoices ?? []) {
    issuedUnpaidByProject.set(
      invoice.project_id,
      (issuedUnpaidByProject.get(invoice.project_id) ?? 0) + Number(invoice.amount ?? 0)
    );
  }

  const collectionWarnings = (projects ?? [])
    .map((project) => {
      const outstanding = issuedUnpaidByProject.get(project.id) ?? 0;
      const collected = incomeByProject.get(project.id) ?? 0;
      return { project, outstanding, collected };
    })
    .filter((item) => item.outstanding > 0);

  const categorySeries = new Map<string, number[]>();
  for (const row of expenses ?? []) {
    const key = row.category || "ostalo";
    const prev = categorySeries.get(key) ?? [];
    categorySeries.set(key, [...prev, Number(row.amount ?? 0)]);
  }

  const expenseAnomalies = (expenses ?? [])
    .map((row) => {
      const category = row.category || "ostalo";
      const series = categorySeries.get(category) ?? [];
      if (series.length < 5) return null;
      const avg = series.reduce((acc, value) => acc + value, 0) / series.length;
      const variance =
        series.reduce((acc, value) => acc + (value - avg) ** 2, 0) / series.length;
      const stdDev = Math.sqrt(variance);
      const amount = Number(row.amount ?? 0);
      const threshold = avg + stdDev * 2;
      if (amount <= threshold || amount <= avg * 1.5) return null;
      return {
        id: row.id,
        date: row.date,
        category,
        amount,
        avg,
        threshold,
        description: row.description ?? "-",
        projectName:
          row.scope === "overhead"
            ? "Opći trošak"
            : Array.isArray(row.projects)
            ? (row.projects[0]?.name ?? "-")
            : ((row.projects as { name?: string } | null)?.name ?? "-")
      };
    })
    .filter((row): row is NonNullable<typeof row> => !!row)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 12);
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
        <h2 className="section-title">Upozorenja</h2>
        <p className="section-subtitle">
          Kašnjenja naplate, prekoračenja budžeta i operativni signali.
        </p>
        <div className="mt-2">
          <RunRemindersButton />
        </div>
      </div>

      <div className="stat-grid">
        <article className="stat-card">
          <p className="stat-label">Kašnjenje naplate</p>
          <p className="stat-value">{overdueInvoices.length}</p>
          <p className="stat-meta">Izdani računi preko roka</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Budžet prekoračen</p>
          <p className="stat-value">{budgetWarnings.length}</p>
          <p className="stat-meta">Projekti s viškom troška</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Nedostaju satnice</p>
          <p className="stat-value">{missingLogs.length}</p>
          <p className="stat-meta">Aktivni projekti bez unosa 3 dana</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Otvorena potraživanja</p>
          <p className="stat-value">
            {money(collectionWarnings.reduce((acc, row) => acc + row.outstanding, 0), 0)}
          </p>
          <p className="stat-meta">Izdano, još nenaplaćeno</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Anomalije troškova</p>
          <p className="stat-value">{expenseAnomalies.length}</p>
          <p className="stat-meta">Statistički outlier zapisi</p>
        </article>
      </div>

      <article className="card">
        <h3 className="section-title">Anomalije troškova (outlier)</h3>
        <div className="table-wrap mt-3">
          <table className="app-table">
            <thead>
              <tr>
                <th>Datum</th>
                <th>Projekt</th>
                <th>Kategorija</th>
                <th>Opis</th>
                <th className="text-right">Iznos</th>
                <th className="text-right">Prosjek kategorije</th>
                <th className="text-right">Prag outliera</th>
              </tr>
            </thead>
            <tbody>
              {expenseAnomalies.map((row) => (
                <tr key={row.id}>
                  <td>{formatDateHR(row.date)}</td>
                  <td>{row.projectName}</td>
                  <td>{row.category}</td>
                  <td>{row.description}</td>
                  <td className="num text-amber-700">{money(row.amount)}</td>
                  <td className="num">{money(row.avg)}</td>
                  <td className="num">{money(row.threshold)}</td>
                </tr>
              ))}
              {expenseAnomalies.length === 0 ? <EmptyTableStateRow colSpan={7} /> : null}
            </tbody>
          </table>
        </div>
      </article>

      <article className="card">
        <h3 className="section-title">Kašnjenje naplate</h3>
        <div className="table-wrap mt-3">
          <table className="app-table">
            <thead>
              <tr>
                <th>Račun</th>
                <th>Projekt</th>
                <th>Dospijeće</th>
                <th className="text-right">Iznos</th>
              </tr>
            </thead>
            <tbody>
              {overdueInvoices.map((invoice) => (
                <tr key={invoice.id}>
                  <td className="font-medium text-slate-900">{invoice.invoice_no}</td>
                  <td>{(invoice.projects as { name?: string } | null)?.name ?? "-"}</td>
                  <td>{formatDateHR(invoice.due_date)}</td>
                  <td className="num">{money(Number(invoice.amount ?? 0))}</td>
                </tr>
              ))}
              {overdueInvoices.length === 0 ? (
                <EmptyTableStateRow colSpan={4} />
              ) : null}
            </tbody>
          </table>
        </div>
      </article>

      <article className="card">
        <h3 className="section-title">Budžet prekoračenja</h3>
        <div className="table-wrap mt-3">
          <table className="app-table">
            <thead>
              <tr>
                <th>Projekt</th>
                <th className="text-right">Plan</th>
                <th className="text-right">Potrošeno</th>
                <th className="text-right">Prekoračenje</th>
              </tr>
            </thead>
            <tbody>
              {budgetWarnings.map((row) => (
                <tr key={row.project.id}>
                  <td className="font-medium text-slate-900">{row.project.name}</td>
                  <td className="num">{money(row.planned)}</td>
                  <td className="num">{money(row.spent)}</td>
                  <td className="num text-red-600">+{money(row.overrun)}</td>
                </tr>
              ))}
              {budgetWarnings.length === 0 ? (
                <EmptyTableStateRow colSpan={4} />
              ) : null}
            </tbody>
          </table>
        </div>
      </article>

      <article className="card">
        <h3 className="section-title">Nedostaju unosi satnica (3 dana)</h3>
        <div className="mt-3 grid gap-2">
          {missingLogs.length > 0 ? (
            missingLogs.map((project) => (
              <div key={project.id} className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                {project.name}
              </div>
            ))
          ) : (
            <p className="small">Svi aktivni projekti imaju recentne unose satnica.</p>
          )}
        </div>
      </article>
    </section>
  );
}
