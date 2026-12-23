import { createWorker, deactivateWorker, saveWorkerMonthlyBonuses, updateWorker } from "@/app/actions";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { getPublicAppSettings } from "@/lib/app-settings";
import { getCurrentRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { term } from "@/lib/ui-glossary";
import { formatMoney } from "@/lib/utils/money";
import Link from 'next/link';
import { WorkerPayFields } from '@/components/worker-pay-fields';
import { WorkLogForm } from '@/components/work-log-form';
import { localToday, type SettlementWorker } from '@/lib/worker-settlement';
import { loadSettlementOverview } from '@/lib/worker-settlement-server';
import { settlementMoney, balanceLabel } from '@/lib/worker-settlement';

type WorkersSearchParams = {
  month?: string;
};

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month: string) {
  const [year, monthNo] = month.split("-").map(Number);
  return new Date(year, monthNo - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric"
  });
}

const PAYROLL_RATES = {
  pensionFirst: 0.15,
  pensionSecond: 0.05,
  personalAllowance: 600,
  lowerTax: 0.2,
  healthInsurance: 0.165
};

function calculatePayrollFromGross(gross: number) {
  const pensionFirst = gross * PAYROLL_RATES.pensionFirst;
  const pensionSecond = gross * PAYROLL_RATES.pensionSecond;
  const pensionTotal = pensionFirst + pensionSecond;
  const taxBase = Math.max(0, gross - pensionTotal - PAYROLL_RATES.personalAllowance);
  const incomeTax = taxBase * PAYROLL_RATES.lowerTax;
  const net = gross - pensionTotal - incomeTax;
  const healthInsurance = gross * PAYROLL_RATES.healthInsurance;
  const employerCost = gross + healthInsurance;

  return {
    gross,
    pensionFirst,
    pensionSecond,
    pensionTotal,
    taxBase,
    incomeTax,
    healthInsurance,
    employerCost,
    net
  };
}

function calculatePayrollFromNet(net: number) {
  if (net <= 0) return calculatePayrollFromGross(0);

  let low = net;
  let high = Math.max(net * 2.5, net + PAYROLL_RATES.personalAllowance + 1000);
  for (let i = 0; i < 80; i += 1) {
    const mid = (low + high) / 2;
    const calculated = calculatePayrollFromGross(mid);
    if (calculated.net < net) {
      low = mid;
    } else {
      high = mid;
    }
  }

  return calculatePayrollFromGross(high);
}

export default async function WorkersPage(
  props: {
    searchParams?: Promise<WorkersSearchParams>;
  }
) {
  const searchParams = await props.searchParams;
  const role = await getCurrentRole();
  const settings = await getPublicAppSettings();
  const supabase = await createClient();
  const requestedMonth = String(searchParams?.month ?? "").trim();
  const selectedMonth = /^\d{4}-\d{2}$/.test(requestedMonth) ? requestedMonth : currentMonth();
  const [{ data: workers }, { data: bonusLogs, error: bonusLogsError }] = await Promise.all([
    supabase
      .from("workers")
      .select("id, name, hourly_rate, pay_basis, daily_rate, daily_mode, daily_hours, is_active, created_at")
      .order("created_at", { ascending: false }),
    supabase
      .from("audit_logs")
      .select("entity_id, payload, created_at")
      .eq("entity", "worker_bonus")
      .eq("action", "set_monthly_bonus")
      .order("created_at", { ascending: false })
      .limit(2000)
  ]);
  const workerRows = workers ?? [];
  const bonusByWorkerId = new Map<string, number>();
  for (const log of bonusLogs ?? []) {
    const payload = log.payload as { month?: string; amount?: number; worker_id?: string } | null;
    const workerId = String(log.entity_id ?? payload?.worker_id ?? "").trim();
    if (!workerId || payload?.month !== selectedMonth || bonusByWorkerId.has(workerId)) continue;
    bonusByWorkerId.set(workerId, Number(payload.amount ?? 0));
  }
  const activeWorkers = workerRows.filter((w) => w.is_active).length;
  const inactiveWorkers = workerRows.length - activeWorkers;
  const standardMonthlyHours = 160;
  const avgRate =
    workerRows.length > 0
      ? workerRows.reduce((acc, w) => acc + Number(w.hourly_rate ?? 0), 0) / workerRows.length
      : 0;
  const activeWorkerRows = workerRows.filter((worker) => worker.is_active);
  const payrollWorkerRows = activeWorkerRows.filter(worker => worker.pay_basis !== 'daily');
  let overview: Awaited<ReturnType<typeof loadSettlementOverview>> = [], overviewError='';
  if(role==='admin'||role==='voditelj') {
    try { overview=await loadSettlementOverview(supabase,activeWorkerRows as SettlementWorker[]); }
    catch(error) { overviewError=error instanceof Error?error.message:"Calculations are not available."; }
  }
  const monthlyNetBaseTotal = payrollWorkerRows.reduce(
    (acc, worker) => acc + Number(worker.hourly_rate ?? 0) * standardMonthlyHours,
    0
  );
  const monthlyEmployerBaseTotal = payrollWorkerRows.reduce(
    (acc, worker) =>
      acc +
      calculatePayrollFromNet(Number(worker.hourly_rate ?? 0) * standardMonthlyHours)
        .employerCost,
    0
  );
  const monthlyBonusTotal = payrollWorkerRows.reduce(
    (acc, worker) => acc + (bonusByWorkerId.get(worker.id) ?? 0),
    0
  );
  const monthlyTotal = monthlyEmployerBaseTotal + monthlyBonusTotal;
  const money = (value: number) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  return (
    <section className="space-y-5">
      <div>
        <h2 className="section-title">Workers</h2>
        <p className="section-subtitle">Overview of the team, hours and activity status.</p>
      </div>
      {role==='admin'||role==='voditelj'?<article className="card space-y-4">
        <h3 className="section-title">Calculation and payments</h3><p className="section-subtitle">Complete records to date. Open worker for payment, advance or PDF.</p>
        {overviewError?<p role="alert" className="text-red-700">Calculations not loaded: {overviewError}</p>:<>
          <div className="grid gap-3 sm:grid-cols-2"><div className="stat-card"><p className="stat-label">Total remaining to be paid</p><p className="stat-value">{settlementMoney(overview.reduce((sum,row)=>sum+Math.max(0,row.balanceCents),0))}</p></div>
            <div className="stat-card"><p className="stat-label">Money in advance for future work</p><p className="stat-value">{settlementMoney(overview.reduce((sum,row)=>sum+Math.max(0,-row.balanceCents),0))}</p></div></div>
          {activeWorkerRows.length===0?<p className="small">There are no active workers. Add a worker or activate a worker from the list.</p>:null}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{activeWorkerRows.map(worker=>{const summary=overview.find(row=>row.workerId===worker.id)!;return <Link key={worker.id} href={`/workers/${worker.id}`} className="rounded-xl border border-slate-200 p-4 hover:bg-slate-50 space-y-2">
            <p className="font-semibold">{worker.name}</p><p className="small">Earned {settlementMoney(summary.earnedCents)} · Primio {settlementMoney(summary.paidCents)}</p>
            <p className="font-semibold">{balanceLabel(summary.balanceCents)}: {settlementMoney(Math.abs(summary.balanceCents))}</p><p className="small">Calculation, payments and PDF →</p></Link>;})}</div>
        </>}
      </article>:null}
      <div className="flex flex-wrap gap-2">
        <a href="#payroll" className="button secondary">Monthly cost
        </a>
        <a href="#workers-list" className="button secondary">List of workers
        </a>
      </div>
      <div className="stat-grid">
        <article className="stat-card">
          <p className="stat-label">Total workers</p>
          <p className="stat-value">{workerRows.length}</p>
          <p className="stat-meta">All registered workers</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Active</p>
          <p className="stat-value">{activeWorkers}</p>
          <p className="stat-meta">Available for scheduling</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Inactive</p>
          <p className="stat-value">{inactiveWorkers}</p>
          <p className="stat-meta">Temporarily inactive</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Average hourly wage</p>
          <p className="stat-value">{money(avgRate)}</p>
          <p className="stat-meta">By worker</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Net 160 hours</p>
          <p className="stat-value">{money(monthlyNetBaseTotal)}</p>
          <p className="stat-meta">What do workers get without bonuses</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Cost of the company without bonus</p>
          <p className="stat-value">{money(monthlyEmployerBaseTotal)}</p>
          <p className="stat-meta">Gross wages with contributions</p>
        </article>
      </div>

      <article id="payroll" className="card">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h3 className="section-title">Estimated monthly salary (160 hours)</h3>
            <p className="section-subtitle">Daily wage workers are shown in the actual calculation above. Here is the estimate for hourly workers.
              The net base is the hourly wage × {standardMonthlyHours}hours. Gross, pension, tax, health and total costs of the employer are calculated automatically at the same rates for all workers.
            </p>
            {bonusLogsError ? (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">Unable to load saved bonuses. Check access to audit logs.
              </p>
            ) : null}
          </div>
          <form method="get" className="flex min-w-[220px] flex-col gap-1">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-500" htmlFor="payroll-month">Month
            </label>
            <input id="payroll-month" name="month" type="month" defaultValue={selectedMonth} />
            <button type="submit" className="secondary">Show month</button>
          </form>
        </div>

        <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <article className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Net without bonus</p>
            <p className="kpi-value">{money(monthlyNetBaseTotal)}</p>
            <p className="kpi-meta">Hourly rate × 160 h</p>
          </article>
          <article className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Cost of the company without bonus</p>
            <p className="kpi-value">{money(monthlyEmployerBaseTotal)}</p>
            <p className="kpi-meta">Automatically from net pay</p>
          </article>
          <article className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Bonuses</p>
            <p className="kpi-value">{money(monthlyBonusTotal)}</p>
            <p className="kpi-meta">Manual allowance for the month</p>
          </article>
          <article className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Total with bonuses</p>
            <p className="kpi-value">{money(monthlyTotal)}</p>
            <p className="kpi-meta">Company cost + bonuses</p>
          </article>
        </div>

        {role === "admin" || role === "voditelj" ? (
          <form action={saveWorkerMonthlyBonuses}>
            <input type="hidden" name="month" value={selectedMonth} />
            <div className="table-wrap">
              <table className="app-table">
                <thead>
                  <tr>
                    <th>Worker</th>
                    <th className="text-right">Hourly rate</th>
                    <th className="text-right">Net 160 hours</th>
                    <th className="text-right">Gross salary</th>
                    <th className="text-right">Pension</th>
                    <th className="text-right">Tax</th>
                    <th className="text-right">Health insurance</th>
                    <th className="text-right">Employer&apos;s expense</th>
                    <th className="text-right">Bonus</th>
                    <th className="text-right">Total cost of the company</th>
                  </tr>
                </thead>
                <tbody>
                  {payrollWorkerRows.map((worker) => {
                    const rate = Number(worker.hourly_rate ?? 0);
                    const netBase = rate * standardMonthlyHours;
                    const payroll = calculatePayrollFromNet(netBase);
                    const bonus = bonusByWorkerId.get(worker.id) ?? 0;
                    return (
                      <tr key={`payroll-${worker.id}`}>
                        <td className="font-medium text-slate-900">
                          <input type="hidden" name="worker_id" value={worker.id} />
                          {worker.name}
                        </td>
                        <td className="num">{money(rate)}</td>
                        <td className="num">{money(netBase)}</td>
                        <td className="num">{money(payroll.gross)}</td>
                        <td className="num">{money(payroll.pensionTotal)}</td>
                        <td className="num">{money(payroll.incomeTax)}</td>
                        <td className="num">{money(payroll.healthInsurance)}</td>
                        <td className="num">{money(payroll.employerCost)}</td>
                        <td className="num">
                          <input
                            className="text-right"
                            name={`bonus_${worker.id}`}
                            type="number"
                            min="0"
                            step="0.01"
                            defaultValue={bonus}
                          />
                        </td>
                        <td className="num font-semibold text-slate-900">{money(payroll.employerCost + bonus)}</td>
                      </tr>
                    );
                  })}
                  {payrollWorkerRows.length === 0 ? <EmptyTableStateRow colSpan={10} /> : null}
                </tbody>
              </table>
            </div>
            <div className="mt-4">
              <button type="submit">Save bonuses for {monthLabel(selectedMonth)}</button>
            </div>
          </form>
        ) : (
          <p className="small">Bonus editing is available only to the admin/manager user.</p>
        )}
      </article>

      {role === "admin" || role === "voditelj" ? (
        <WorkLogForm action={createWorker} className="form-shell" resetOnSuccess>
          <div>
            <h3 className="section-title">New worker</h3>
            <p className="section-subtitle">Add a worker with an agreed hourly or daily wage.</p>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Name</span>
              <input name="name" required />
            </label>

            <WorkerPayFields />
          </div>

          <label className="row w-fit rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            <input type="checkbox" className="h-4 w-4 accent-accent-600" name="is_active" defaultChecked />
            <span>Active</span>
          </label>

          <div className="pt-1">
            <button type="submit">{term("save")}workers</button>
          </div>
        </WorkLogForm>
      ) : (
        <article className="card">
          <p className="small">Worker management is available only to the admin user.</p>
        </article>
      )}

      <article id="workers-list" className="card">
        <div className="mb-4">
          <h3 className="section-title">List of workers</h3>
          <p className="section-subtitle">Active workers are available for scheduling and entering hours.</p>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Name</th>
                <th className="text-right">Pay terms</th>
                <th>Status</th>
                {role === "admin" || role === "voditelj" ? <th>Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {activeWorkerRows.map((worker) => (
                <tr key={worker.id}>
                  <td className="font-medium text-slate-900">{role === 'admin' || role === 'voditelj' ? <Link href={`/workers/${worker.id}`} className="underline underline-offset-4">{worker.name}<span className="block text-xs mt-1">Calculation, payments and PDF →</span></Link> : worker.name}</td>
                  <td className="num">{money(Number(worker.pay_basis==='daily'?worker.daily_rate:worker.hourly_rate))} / {worker.pay_basis==='daily'?"day":"hour"}</td>
                  <td>
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                        worker.is_active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {worker.is_active ? "aktivan" : "inactive"}
                    </span>
                  </td>
                  {role === "admin" || role === "voditelj" ? (
                    <td>
                      <div className="grid gap-2">
                        <WorkLogForm action={updateWorker} className="grid gap-3 min-w-[230px]">
                          <input type="hidden" name="id" value={worker.id} />
                          <div className="w-full flex-1 sm:min-w-[180px]">
                            <input name="name" defaultValue={worker.name} required />
                          </div>
                          <WorkerPayFields worker={worker as SettlementWorker} />
                          <label className="field"><span>Agreement of</span><input name="effective_from" type="date" defaultValue={localToday()} max={localToday()} required /></label>
                          <button type="submit" className="w-full sm:w-auto">Update</button>
                        </WorkLogForm>

                        <form action={deactivateWorker}>
                          <input type="hidden" name="id" value={worker.id} />
                          <input type="hidden" name="is_active" value={worker.is_active ? "false" : "true"} />
                          <button className="secondary" type="submit">
                            {worker.is_active ? "Deactivate" : "Activate"}
                          </button>
                        </form>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
              {activeWorkerRows.length === 0 ? <EmptyTableStateRow colSpan={role === "admin" || role === "voditelj" ? 4 : 3} /> : null}
            </tbody>
          </table>
        </div>
      </article>

      <details className="card group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
          <div>
            <h3 className="section-title">Archive of workers ({inactiveWorkers})</h3>
            <p className="section-subtitle">Deactivated workers remain preserved along with the history of hours worked.</p>
          </div>
          <span className="button secondary shrink-0 group-open:hidden">Open archive</span>
          <span className="button secondary hidden shrink-0 group-open:inline-flex">Hide archive</span>
        </summary>
        <div className="mt-4 table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Name</th>
                <th className="text-right">Hourly rate</th>
                <th>Status</th>
                {role === "admin" || role === "voditelj" ? <th>Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {workerRows.filter((worker) => !worker.is_active).map((worker) => (
                <tr key={`archived-${worker.id}`}>
                  <td className="font-medium text-slate-900">{role === 'admin' || role === 'voditelj' ? <Link href={`/workers/${worker.id}`} className="underline underline-offset-4">{worker.name}<span className="block text-xs mt-1">Calculation, payments and PDF →</span></Link> : worker.name}</td>
                  <td className="num">{money(Number(worker.pay_basis==='daily'?worker.daily_rate:worker.hourly_rate))} / {worker.pay_basis==='daily'?"day":"hour"}</td>
                  <td>
                    <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">archived
                    </span>
                  </td>
                  {role === "admin" || role === "voditelj" ? (
                    <td>
                      <form action={deactivateWorker}>
                        <input type="hidden" name="id" value={worker.id} />
                        <input type="hidden" name="is_active" value="true" />
                        <button className="secondary" type="submit">Restore from archive</button>
                      </form>
                    </td>
                  ) : null}
                </tr>
              ))}
              {inactiveWorkers === 0 ? <EmptyTableStateRow colSpan={role === "admin" || role === "voditelj" ? 4 : 3} /> : null}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
