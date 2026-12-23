import { expenseCategoryLabel } from "@/lib/expense-category-label";
import { loadCostedWorkLogs } from "@/lib/worker-settlement-server";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { DashboardCharts } from "@/components/dashboard-charts";
import { DateRangePicker } from "@/components/date-range-picker";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { StatusBadge } from "@/components/status-badge";
import { getPublicAppSettings } from "@/lib/app-settings";
import { getCurrentRole } from "@/lib/auth";
import { formatDateHR, formatDateShortHR } from "@/lib/date-format";
import { getLegacyArchivesWithFallback } from "@/lib/legacy-archives";
import { vatRateForProjectId } from "@/lib/tax";
import { formatMoney } from "@/lib/utils/money";

function sumAmount(items: Array<{ amount: number | null }>) {
  return items.reduce((acc, item) => acc + Number(item.amount ?? 0), 0);
}

function startOfTodayISO() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

function monthKey(dateStr: string) {
  return dateStr.slice(0, 7);
}

function monthLabel(key: string) {
  const [year, month] = key.split("-").map(Number);
  const d = new Date(year, month - 1, 1);
  return d.toLocaleDateString("en-GB", { month: "short" });
}

function lastMonths(count: number) {
  const now = new Date();
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return keys;
}

function dayKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function dateFromISO(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function isoFromDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

function inRange(date: string, start: string | null, end: string | null) {
  if (!start || !end) return true;
  return date >= start && date <= end;
}

function toDateOnly(value: string | null | undefined) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const dateOnly = raw.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(dateOnly) ? dateOnly : null;
}

function normalizeInvoiceNo(value: string | null | undefined) {
  return String(value ?? "").trim().toUpperCase();
}

function pctDelta(current: number, previous: number) {
  if (previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

type DashboardSearchParams = {
  period?: string;
  from?: string;
  to?: string;
  projectId?: string;
};

export default async function DashboardPage(
  props: {
    searchParams?: Promise<DashboardSearchParams>;
  }
) {
  const searchParams = await props.searchParams;
  const role = await getCurrentRole();
  const settings = await getPublicAppSettings();
  const isAdmin = role === "admin";
  const isManager = role === "voditelj";
  const isWorker = role === "radnik";
  const supabase = await createClient();
  const today = startOfTodayISO();
  const requestedFrom = searchParams?.from ?? null;
  const requestedTo = searchParams?.to ?? null;
  const isISO = (v: string | null) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const hasCustomRange =
    isISO(requestedFrom) && isISO(requestedTo) && (requestedFrom as string) <= (requestedTo as string);
  const periodRaw = searchParams?.period ?? "90d";
  const periodConfig: Record<string, { label: string; days: number | null }> = {
    "30d": { label: "30 days", days: 30 },
    "90d": { label: "90 days", days: 90 },
    "180d": { label: "180 days", days: 180 },
    "365d": { label: "12 months", days: 365 },
    all: { label: "All", days: null }
  };
  const period = periodConfig[periodRaw] ? periodRaw : "90d";
  const selectedPeriod = periodConfig[period];
  const periodEnd = hasCustomRange ? (requestedTo as string) : today;
  const periodStart = hasCustomRange
    ? (requestedFrom as string)
    : selectedPeriod.days === null
    ? null
    : isoFromDate(
        new Date(
          dateFromISO(today).getFullYear(),
          dateFromISO(today).getMonth(),
          dateFromISO(today).getDate() - (selectedPeriod.days - 1)
        )
      );
  const rangeDays =
    periodStart && periodEnd
      ? Math.max(
          1,
          Math.round(
            (dateFromISO(periodEnd).getTime() - dateFromISO(periodStart).getTime()) /
              (1000 * 60 * 60 * 24)
          ) + 1
        )
      : null;
  const prevStart =
    periodStart && periodEnd
      ? isoFromDate(addDays(dateFromISO(periodStart), -(rangeDays ?? 0)))
      : null;
  const prevEnd =
    periodStart && periodEnd
      ? isoFromDate(addDays(dateFromISO(periodStart), -1))
      : null;

  const [
    incomeRes,
    expensesRes,
    laborRes,
    projectsRes,
    allProjectsRes,
    todayRes,
    certificatesRes,
    certificateItemsRes,
    invoicesRes,
    approvedChangesRes,
    assetItemsRes
  ] = await Promise.all([
    supabase.from("income").select("amount, date, project_id, note").is("deleted_at", null),
    supabase.from("expenses").select("amount, date, category, project_id, scope").is("deleted_at", null),
    loadCostedWorkLogs(supabase),
    supabase.from("projects").select("id, name, status, contract_value").eq("status", "aktivan"),
    supabase.from("projects").select("id, name, status, contract_value").order("created_at", { ascending: false }),
    supabase.from("expenses").select("id, amount, project_id, scope").eq("date", today).is("deleted_at", null),
    supabase.from("progress_certificates").select("id, project_id, created_at"),
    supabase.from("progress_certificate_items").select("certificate_id, line_total"),
    supabase.from("invoices").select("id, project_id, amount, status, invoice_no, issue_date"),
    supabase.from("project_change_orders").select("project_id, amount, status").eq("status", "approved"),
    supabase.from("asset_items").select("id, quantity, unit_price")
  ]);

  const activeProjectOptions = projectsRes.data ?? [];
  const projectOptions = allProjectsRes.data ?? activeProjectOptions;
  const requestedProjectId = String(searchParams?.projectId ?? "").trim();
  const selectedProject =
    projectOptions.find((project) => project.id === requestedProjectId) ?? null;
  const selectedProjectId = selectedProject?.id ?? "";
  const projectScoped = Boolean(selectedProjectId);
  const projectsInScope = projectScoped
    ? projectOptions.filter((project) => project.id === selectedProjectId)
    : activeProjectOptions;
  const activeProjectsInScope = projectScoped
    ? activeProjectOptions.filter((project) => project.id === selectedProjectId)
    : activeProjectOptions;
  const scopeTitle = projectScoped ? selectedProject?.name ?? "Projekt" : "All active projects";
  const scopedHref = (next: Record<string, string | null | undefined>) => {
    const params = new URLSearchParams();
    if (hasCustomRange) {
      params.set("from", periodStart ?? "");
      params.set("to", periodEnd);
    } else {
      params.set("period", period);
    }
    if (selectedProjectId) params.set("projectId", selectedProjectId);
    for (const [key, value] of Object.entries(next)) {
      if (value === null || value === undefined || value === "") {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    }
    const query = params.toString();
    return query ? `/dashboard?${query}` : "/dashboard";
  };
  const matchesProject = (projectId: string | null | undefined) =>
    !selectedProjectId || projectId === selectedProjectId;

  const legacyArchives = await getLegacyArchivesWithFallback(supabase, {
    projectNameById: new Map(projectOptions.map((project) => [project.id, project.name])),
    limit: 1000
  });
  const projectById = new Map(projectOptions.map((project) => [project.id, project]));
  const legacyPaidRows = legacyArchives
    .filter((row) => row.is_paid)
    .map((row) => {
      const payoutNet = Math.max(
        0,
        (Number(row.total_net_cents ?? 0) - Number(row.paid_to_date_net_cents ?? 0)) / 100
      );
      const payoutGross = payoutNet * (1 + vatRateForProjectId(row.project_id, settings));
      const paidDate = toDateOnly(row.paid_at) ?? toDateOnly(row.created_at);
      return {
        project_id: row.project_id,
        amount: payoutGross,
        date: paidDate
      };
    })
    .filter(
      (row): row is { project_id: string; amount: number; date: string } =>
        Boolean(row.date)
    );

  const incomeSourceRows = (incomeRes.data ?? []).filter((item) => matchesProject(item.project_id));
  const expenseSourceRows = (expensesRes.data ?? []).filter((item) =>
    projectScoped ? item.project_id === selectedProjectId : true
  );
  const laborSourceRows = (laborRes.data ?? []).filter((item) => matchesProject(item.project_id));
  const legacySourceRows = legacyPaidRows.filter((item) => matchesProject(item.project_id));

  const incomeRows = incomeSourceRows.filter((item) => inRange(item.date, periodStart, periodEnd));
  const expenseRows = expenseSourceRows.filter((item) => inRange(item.date, periodStart, periodEnd));
  const laborRows = laborSourceRows.filter((item) => inRange(item.date, periodStart, periodEnd));
  const legacyIncomeRows = legacySourceRows.filter((item) => inRange(item.date, periodStart, periodEnd));
  const incomeInvoiceNos = new Set<string>();
  for (const row of incomeRes.data ?? []) {
    const note = String(row.note ?? "");
    const matches = note.match(/INV-\d{4}-\d{4}/gi);
    if (!matches) continue;
    for (const match of matches) {
      incomeInvoiceNos.add(normalizeInvoiceNo(match));
    }
  }
  const paidInvoiceFallbackRows = (invoicesRes.data ?? [])
    .filter((invoice) => invoice.status === "paid")
    .map((invoice) => ({
      project_id: String(invoice.project_id ?? "").trim(),
      amount: Number(invoice.amount ?? 0),
      date: toDateOnly(invoice.issue_date),
      invoice_no: normalizeInvoiceNo(invoice.invoice_no)
    }))
    .filter((row) => row.project_id && matchesProject(row.project_id) && row.date && !incomeInvoiceNos.has(row.invoice_no))
    .map((row) => ({
      project_id: row.project_id,
      amount: row.amount,
      date: row.date as string
    }));
  const paidInvoiceIncomeRows = paidInvoiceFallbackRows.filter((item) =>
    inRange(item.date, periodStart, periodEnd)
  );

  const prevIncomeRows =
    selectedPeriod.days === null
      ? []
      : incomeSourceRows.filter((item) => inRange(item.date, prevStart, prevEnd));
  const prevExpenseRows =
    selectedPeriod.days === null
      ? []
      : expenseSourceRows.filter((item) => inRange(item.date, prevStart, prevEnd));
  const prevLaborRows =
    selectedPeriod.days === null
      ? []
      : laborSourceRows.filter((item) => inRange(item.date, prevStart, prevEnd));
  const prevLegacyIncomeRows =
    selectedPeriod.days === null
      ? []
      : legacySourceRows.filter((item) => inRange(item.date, prevStart, prevEnd));
  const prevPaidInvoiceIncomeRows =
    selectedPeriod.days === null
      ? []
      : paidInvoiceFallbackRows.filter((item) => inRange(item.date, prevStart, prevEnd));

  const totalIncome =
    sumAmount(incomeRows) +
    legacyIncomeRows.reduce((acc, item) => acc + Number(item.amount ?? 0), 0) +
    paidInvoiceIncomeRows.reduce((acc, item) => acc + Number(item.amount ?? 0), 0);
  const totalExpenses = sumAmount(expenseRows);
  const projectExpenseRows = expenseRows.filter((item) => item.scope !== "overhead" && !!item.project_id);
  const overheadExpenseRows = expenseRows.filter((item) => item.scope === "overhead");
  const projectExpensesTotal = sumAmount(projectExpenseRows);
  const overheadExpensesTotal = sumAmount(overheadExpenseRows);
  const laborCost = laborRows.reduce((acc, item) => {
    return acc + Number(item.earned_amount ?? 0);
  }, 0);
  const prevIncome =
    sumAmount(prevIncomeRows) +
    prevLegacyIncomeRows.reduce((acc, item) => acc + Number(item.amount ?? 0), 0) +
    prevPaidInvoiceIncomeRows.reduce((acc, item) => acc + Number(item.amount ?? 0), 0);
  const prevExpenses = sumAmount(prevExpenseRows);
  const prevLabor = prevLaborRows.reduce((acc, item) => {
    return acc + Number(item.earned_amount ?? 0);
  }, 0);
  const profit = totalIncome - totalExpenses - laborCost;
  const prevProfit = prevIncome - prevExpenses - prevLabor;
  const todayExpenseRows = (todayRes.data ?? []).filter((item) =>
    projectScoped ? item.project_id === selectedProjectId : true
  );
  const todayExpenses = sumAmount(todayExpenseRows);
  const expenseWithLabor = totalExpenses + laborCost;
  const marginPct = totalIncome > 0 ? (profit / totalIncome) * 100 : 0;
  const spendPct = totalIncome > 0 ? (expenseWithLabor / totalIncome) * 100 : 0;
  const incomeDelta = pctDelta(totalIncome, prevIncome);
  const costDelta = pctDelta(expenseWithLabor, prevExpenses + prevLabor);
  const profitDelta = pctDelta(profit, prevProfit);

  const monthKeys = lastMonths(8);
  const incomeByMonth = new Map<string, number>();
  const expenseByMonth = new Map<string, number>();
  const laborByMonth = new Map<string, number>();

  for (const item of incomeRows) {
    const key = monthKey(item.date);
    incomeByMonth.set(key, (incomeByMonth.get(key) ?? 0) + Number(item.amount ?? 0));
  }
  for (const item of legacyIncomeRows) {
    const key = monthKey(item.date);
    incomeByMonth.set(key, (incomeByMonth.get(key) ?? 0) + Number(item.amount ?? 0));
  }
  for (const item of paidInvoiceIncomeRows) {
    const key = monthKey(item.date);
    incomeByMonth.set(key, (incomeByMonth.get(key) ?? 0) + Number(item.amount ?? 0));
  }

  const expenseCategoryMap = new Map<string, number>();
  for (const item of expenseRows) {
    const key = monthKey(item.date);
    expenseByMonth.set(key, (expenseByMonth.get(key) ?? 0) + Number(item.amount ?? 0));
    expenseCategoryMap.set(
      item.category ?? "ostalo",
      (expenseCategoryMap.get(item.category ?? "ostalo") ?? 0) + Number(item.amount ?? 0)
    );
  }

  for (const item of laborRows) {
    const key = monthKey(item.date);
    const cost = Number(item.earned_amount ?? 0);
    laborByMonth.set(key, (laborByMonth.get(key) ?? 0) + cost);
  }

  const monthly = monthKeys.map((key) => {
    const income = incomeByMonth.get(key) ?? 0;
    const expenses = expenseByMonth.get(key) ?? 0;
    const labor = laborByMonth.get(key) ?? 0;
    return {
      label: monthLabel(key),
      income,
      expenses,
      labor,
      profit: income - expenses - labor
    };
  });

  const categories = Array.from(expenseCategoryMap.entries())
    .map(([name, value]) => ({ name: expenseCategoryLabel(name), value }))
    .sort((a, b) => b.value - a.value);

  const incomeByProject = new Map<string, number>();
  const expenseByProject = new Map<string, number>();
  const laborByProject = new Map<string, number>();

  for (const item of incomeRows) {
    incomeByProject.set(item.project_id, (incomeByProject.get(item.project_id) ?? 0) + Number(item.amount ?? 0));
  }
  for (const item of paidInvoiceIncomeRows) {
    incomeByProject.set(item.project_id, (incomeByProject.get(item.project_id) ?? 0) + Number(item.amount ?? 0));
  }
  for (const item of legacyIncomeRows) {
    incomeByProject.set(item.project_id, (incomeByProject.get(item.project_id) ?? 0) + Number(item.amount ?? 0));
  }

  for (const item of expenseRows) {
    if (!item.project_id || item.scope === "overhead") continue;
    expenseByProject.set(item.project_id, (expenseByProject.get(item.project_id) ?? 0) + Number(item.amount ?? 0));
  }

  for (const item of laborRows) {
    const cost = Number(item.earned_amount ?? 0);
    laborByProject.set(item.project_id, (laborByProject.get(item.project_id) ?? 0) + cost);
  }

  const activeProjectNames = new Map(projectOptions.map((p) => [p.id, p.name]));
  const allProjectIds = new Set<string>([
    ...incomeByProject.keys(),
    ...expenseByProject.keys(),
    ...laborByProject.keys()
  ]);
  const projectProfit = Array.from(allProjectIds)
    .map((projectId) => {
      const income = incomeByProject.get(projectId) ?? 0;
      const cost = (expenseByProject.get(projectId) ?? 0) + (laborByProject.get(projectId) ?? 0);
      return {
        name: activeProjectNames.get(projectId) ?? `Project ${projectId.slice(0, 6)}`,
        profit: income - cost,
        income,
        cost
      };
    })
    .sort((a, b) => b.income + b.cost - (a.income + a.cost))
    .slice(0, 6);

  const dailyMap = new Map<string, number>();
  const anchor = dateFromISO(periodEnd);
  for (let i = 13; i >= 0; i--) {
    const d = new Date(anchor);
    d.setDate(d.getDate() - i);
    dailyMap.set(dayKey(d), 0);
  }
  for (const item of expenseRows) {
    if (dailyMap.has(item.date)) {
      dailyMap.set(item.date, (dailyMap.get(item.date) ?? 0) + Number(item.amount ?? 0));
    }
  }
  const dailyExpenses = Array.from(dailyMap.entries()).map(([key, value]) => ({
    label: formatDateShortHR(key),
    value
  }));
  const activeProjectHealth = projectsInScope.map((project) => {
    const income = incomeByProject.get(project.id) ?? 0;
    const cost = (expenseByProject.get(project.id) ?? 0) + (laborByProject.get(project.id) ?? 0);
    const projectProfit = income - cost;
    const projectMargin = income > 0 ? (projectProfit / income) * 100 : 0;
    return { ...project, income, cost, projectProfit, projectMargin };
  });
  const topCategory = categories[0]?.name ?? "-";
  const topCategoryShare =
    categories.length > 0
      ? ((categories[0].value / Math.max(categories.reduce((acc, c) => acc + c.value, 0), 1)) * 100).toFixed(1)
      : "0.0";
  const assetValueTotal = (assetItemsRes.data ?? []).reduce(
    (acc, row) => acc + Number(row.quantity ?? 0) * Number(row.unit_price ?? 0),
    0
  );
  const assetCount = (assetItemsRes.data ?? []).length;

  const latestCertificateByProject = new Map<
    string,
    { id: string; createdAt: string }
  >();
  for (const cert of certificatesRes.data ?? []) {
    if (!matchesProject(cert.project_id)) continue;
    const currentCreatedAt = String(cert.created_at ?? "");
    const existing = latestCertificateByProject.get(cert.project_id);
    if (!existing || currentCreatedAt > existing.createdAt) {
      latestCertificateByProject.set(cert.project_id, {
        id: cert.id,
        createdAt: currentCreatedAt
      });
    }
  }
  const situationTotalByCertificate = new Map<string, number>();
  for (const item of certificateItemsRes.data ?? []) {
    situationTotalByCertificate.set(
      item.certificate_id,
      (situationTotalByCertificate.get(item.certificate_id) ?? 0) + Number(item.line_total ?? 0)
    );
  }
  const invoicedByProject = new Map<string, number>();
  for (const invoice of invoicesRes.data ?? []) {
    if (invoice.status === "cancelled" || invoice.status === "draft") continue;
    invoicedByProject.set(
      invoice.project_id,
      (invoicedByProject.get(invoice.project_id) ?? 0) + Number(invoice.amount ?? 0)
    );
  }
  const approvedChangeByProject = new Map<string, number>();
  for (const row of approvedChangesRes.data ?? []) {
    approvedChangeByProject.set(
      row.project_id,
      (approvedChangeByProject.get(row.project_id) ?? 0) + Number(row.amount ?? 0)
    );
  }
  const legacyPaidGrossByProject = new Map<string, number>();
  for (const row of legacyPaidRows) {
    legacyPaidGrossByProject.set(
      row.project_id,
      (legacyPaidGrossByProject.get(row.project_id) ?? 0) + Number(row.amount ?? 0)
    );
  }
  const wipRows = projectsInScope.map((project) => {
    const basePlan = Number(project.contract_value ?? 0);
    const changePlan = approvedChangeByProject.get(project.id) ?? 0;
    const plan = basePlan + changePlan;
    const latestCertificateId = latestCertificateByProject.get(project.id)?.id ?? null;
    const executed = latestCertificateId
      ? situationTotalByCertificate.get(latestCertificateId) ?? 0
      : 0;
    const invoiced = invoicedByProject.get(project.id) ?? 0;
    const collectedIncome = incomeByProject.get(project.id) ?? 0;
    const legacyCollected = legacyPaidGrossByProject.get(project.id) ?? 0;
    const collected = collectedIncome + legacyCollected;
    const cost = (expenseByProject.get(project.id) ?? 0) + (laborByProject.get(project.id) ?? 0);
    const margin = collected - cost;
    const executionPct = plan > 0 ? (executed / plan) * 100 : 0;
    const remainingToBill = Math.max(0, plan - executed);
    return {
      id: project.id,
      name: project.name,
      plan,
      executed,
      executedNet: executed,
      invoiced,
      legacyCollected,
      collected,
      margin,
      executionPct,
      remainingToBill
    };
  });

  const wipSummary = wipRows.reduce(
    (acc, row) => ({
      plan: acc.plan + row.plan,
      executedNet: acc.executedNet + row.executedNet,
      invoiced: acc.invoiced + row.invoiced,
      collected: acc.collected + row.collected,
      remainingToBill: acc.remainingToBill + row.remainingToBill
    }),
    { plan: 0, executedNet: 0, invoiced: 0, collected: 0, remainingToBill: 0 }
  );
  const wipExecutedPct =
    wipSummary.plan > 0 ? Math.min(100, (wipSummary.executedNet / wipSummary.plan) * 100) : 0;
  const wipRemainingPct =
    wipSummary.plan > 0 ? Math.max(0, (wipSummary.remainingToBill / wipSummary.plan) * 100) : 0;
  const invoicedPct =
    wipSummary.executedNet > 0 ? Math.min(100, (wipSummary.invoiced / wipSummary.executedNet) * 100) : 0;
  const collectedPct =
    wipSummary.invoiced > 0 ? Math.min(100, (wipSummary.collected / wipSummary.invoiced) * 100) : 0;

  const money = (value: number, fractionDigits = 2) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits
    });

  return (
    <section className="space-y-5 overflow-x-hidden">
      <article id="overview" className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
        <div className="pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full bg-accent-100 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-20 left-24 h-44 w-44 rounded-full bg-sky-100 blur-2xl" />
        <div className="relative space-y-4">
          <div className="flex flex-wrap items-end gap-2">
            <DateRangePicker from={hasCustomRange ? periodStart : null} to={hasCustomRange ? periodEnd : null} />
            <form action="/dashboard" className="flex min-w-[240px] flex-col gap-1">
              {hasCustomRange ? (
                <>
                  <input type="hidden" name="from" value={periodStart ?? ""} />
                  <input type="hidden" name="to" value={periodEnd} />
                </>
              ) : (
                <input type="hidden" name="period" value={period} />
              )}
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-500" htmlFor="dashboard-project">Project
              </label>
              <select id="dashboard-project" name="projectId" defaultValue={selectedProjectId} className="h-10 min-h-10 py-1.5">
                <option value="">All projects</option>
                {projectOptions.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
              <button type="submit" className="h-10 min-h-10 px-3 py-1.5">Apply filters</button>
            </form>
            {[
              { key: "30d", label: "30d" },
              { key: "90d", label: "90d" },
              { key: "180d", label: "180d" },
              { key: "365d", label: "12m" },
              { key: "all", label: "All" }
            ].map((option) => (
              <a
                key={option.key}
                href={scopedHref({ period: option.key, from: null, to: null })}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                  !hasCustomRange && option.key === period
                    ? "bg-accent-600 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {option.label}
              </a>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {isAdmin ? (
              <>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Profit margin</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{marginPct.toFixed(1)}%</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Overheads</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{money(overheadExpensesTotal, 0)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Today&apos;s expenses</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{money(todayExpenses, 0)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Asset value</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{money(assetValueTotal, 0)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Active projects</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{activeProjectsInScope.length}</p>
                </div>
              </>
            ) : null}
            {isManager ? (
              <>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Active projects</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{activeProjectsInScope.length}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Today&apos;s expenses</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{money(todayExpenses, 0)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Top cost category</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{topCategory}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Asset value</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{money(assetValueTotal, 0)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Overheads</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{money(overheadExpensesTotal, 0)}</p>
                </div>
              </>
            ) : null}
            {isWorker ? (
              <>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Active projects</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{activeProjectsInScope.length}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Today&apos;s expenses</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{money(todayExpenses, 0)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Asset value</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{money(assetValueTotal, 0)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Quick entry</p>
                  <a href="/quick-entry" className="mt-1 inline-block text-sm font-semibold text-accent-700">Open field form
                  </a>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Time logs</p>
                  <a href="/work-logs" className="mt-1 inline-block text-sm font-semibold text-accent-700">Open the time sheets
                  </a>
                </div>
              </>
            ) : null}
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
              <span>Cost-to-income ratio</span>
              <span>{spendPct.toFixed(1)}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100">
              <div
                className="h-2 rounded-full bg-accent-500"
                style={{ width: `${Math.min(Math.max(spendPct, 2), 100)}%` }}
              />
            </div>
          </div>
        </div>
      </article>

      {isWorker ? null : (
        <div className="kpi-grid">
          <article className="kpi-card">
            <p className="kpi-label">Total income</p>
            <h3 className="kpi-value">{money(totalIncome)}</h3>
            <p className="kpi-meta">
              {incomeDelta === null ? "There is no comparison" : ` ${incomeDelta >= 0 ? "+" : ""} ${incomeDelta.toFixed(1)}% vs previous period`}
            </p>
          </article>
          <article className="kpi-card">
            <p className="kpi-label">Total cost</p>
            <h3 className="kpi-value">{money(expenseWithLabor)}</h3>
            <p className="kpi-meta">
              {`Project: ${money(projectExpensesTotal)} | Overhead: ${money(overheadExpensesTotal)}`}
            </p>
          </article>
          <article className="kpi-card">
            <p className="kpi-label">Labor cost</p>
            <h3 className="kpi-value">{money(laborCost)}</h3>
            <p className="kpi-meta">Based on hourly rate and working hours</p>
          </article>
          <article className="kpi-card">
            <p className="kpi-label">Profit after labor</p>
            <h3 className="kpi-value">{money(profit)}</h3>
            <p className="kpi-meta">
              {profitDelta === null ? "There is no comparison" : ` ${profitDelta >= 0 ? "+" : ""} ${profitDelta.toFixed(1)}% vs previous period`}
            </p>
          </article>
        </div>
      )}

      <div className="kpi-grid sm:grid-cols-2 xl:grid-cols-4">
        <article className="kpi-card bg-white">
          <p className="kpi-label">Today&apos;s expenses</p>
          <h3 className="kpi-value">{money(todayExpenses)}</h3>
          <p className="kpi-meta">Date: {formatDateHR(today)}</p>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Overheads</p>
          <h3 className="kpi-value">{money(overheadExpensesTotal)}</h3>
          <p className="kpi-meta">Company costs without a project</p>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Active projects</p>
          <h3 className="kpi-value">{activeProjectsInScope.length}</h3>
          <p className="kpi-meta">{projectScoped ? "Selected view" : "Currently in active status"}</p>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Total asset value</p>
          <h3 className="kpi-value">{money(assetValueTotal)}</h3>
          <p className="kpi-meta">Items in the records: {assetCount}</p>
        </article>
      </div>

      {isWorker ? null : (
        <article className="card">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h3 className="section-title">Completed work and remaining contract value</h3>
                <p className="section-subtitle">Display is for {scopeTitle}. Plan i izvedeno prikazani su na neto osnovici.
              </p>
            </div>
            <div className="text-sm font-semibold text-slate-700">
              Plan: <span className="num">{money(wipSummary.plan)}</span>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(260px,360px)_1fr]">
            <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-5">
              <div
                className="relative grid h-56 w-56 place-items-center rounded-full"
                style={{
                  background: `conic-gradient(#2f6f5f 0 ${wipExecutedPct}%, #d8b15c ${wipExecutedPct}% 100%)`
                }}
                aria-label={`${wipExecutedPct.toFixed(1)} percent derived, ${wipRemainingPct.toFixed(1)} percent remaining`}
              >
                <div className="grid h-36 w-36 place-items-center rounded-full border border-slate-200 bg-white text-center shadow-sm">
                  <div>
                    <p className="text-3xl font-bold text-slate-900">{wipExecutedPct.toFixed(1)}%</p>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Completed work</p>
                    <p className="num mt-1 text-sm font-semibold text-slate-700">{money(wipSummary.executedNet, 0)}</p>
                  </div>
                </div>
              </div>
              <div className="mt-4 grid w-full gap-2 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-slate-700">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#2f6f5f]" />Completed work
                  </span>
                  <span className="num font-semibold">{money(wipSummary.executedNet)} ({wipExecutedPct.toFixed(1)}%)</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-slate-700">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#d8b15c]" />Remaining contract value
                  </span>
                  <span className="num font-semibold">{money(wipSummary.remainingToBill)} ({wipRemainingPct.toFixed(1)}%)</span>
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {[
                {
                  label: "Completed work",
                  value: wipSummary.executedNet,
                  pct: wipExecutedPct,
                  color: "#2f6f5f",
                  meta: "Share of contract value"
                },
                {
                  label: "Remaining contract value",
                  value: wipSummary.remainingToBill,
                  pct: wipRemainingPct,
                  color: "#d8b15c",
                  meta: "Contract value less completed work"
                },
                {
                  label: "Invoiced",
                  value: wipSummary.invoiced,
                  pct: invoicedPct,
                  color: "#315a9d",
                  meta: "In relation to the derived"
                },
                {
                  label: "Charged",
                  value: wipSummary.collected,
                  pct: collectedPct,
                  color: "#8a5f8d",
                  meta: "Compared to invoiced"
                }
              ].map((metric) => (
                <div key={metric.label} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="kpi-label">{metric.label}</p>
                      <p className="kpi-value mt-1 text-2xl">{money(metric.value)}</p>
                      <p className="kpi-meta">{metric.meta}</p>
                    </div>
                    <div
                      className="grid h-16 w-16 shrink-0 place-items-center rounded-full"
                      style={{
                        background: `conic-gradient(${metric.color} 0 ${metric.pct}%, #edf1f6 ${metric.pct}% 100%)`
                      }}
                    >
                      <div className="grid h-10 w-10 place-items-center rounded-full bg-white text-[11px] font-bold text-slate-800">
                        {metric.pct.toFixed(0)}%
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 h-2 rounded-full bg-slate-100">
                    <div
                      className="h-2 rounded-full"
                      style={{ width: `${Math.min(Math.max(metric.pct, metric.value > 0 ? 2 : 0), 100)}%`, backgroundColor: metric.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </article>
      )}

      <div id="charts">
        <DashboardCharts
          monthly={monthly}
          categories={categories.length > 0 ? categories : [{ name: "no data", value: 0 }]}
          projectProfit={
            projectProfit.length > 0
              ? projectProfit
              : [{ name: "no data", profit: 0, income: 0, cost: 0 }]
          }
          dailyExpenses={dailyExpenses}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <article className="card">
          <p className="kpi-label">The highest cost per category</p>
          <h3 className="kpi-value">{topCategory}</h3>
          <p className="kpi-meta">Share: {topCategoryShare}% u izabranom periodu</p>
        </article>
        <article className="card">
          <p className="kpi-label">Profit margin</p>
          <h3 className="kpi-value">{marginPct.toFixed(1)}%</h3>
          <p className="kpi-meta">Target: above 20%</p>
        </article>
        <article className="card">
          <p className="kpi-label">Burn ratio</p>
          <h3 className="kpi-value">{spendPct.toFixed(1)}%</h3>
          <p className="kpi-meta">How much of the income is spent</p>
        </article>
      </div>

      {isWorker ? null : (
      <article id="projects" className="card">
        <div className="mb-4">
          <h3 className="section-title">Active projects - health</h3>
          <p className="section-subtitle">Income, expenses and profitability per project in the selected period.</p>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th className="text-right">Income</th>
                <th className="text-right">Charge</th>
                <th className="text-right">Profit</th>
                <th className="text-right">Margin</th>
                <th>Overview</th>
              </tr>
            </thead>
            <tbody>
              {activeProjectHealth.map((project) => (
                <tr key={project.id}>
                  <td className="font-medium text-slate-900">
                    <Link href={`/projects/${project.id}/overview`} className="hover:underline">
                      {project.name}
                    </Link>
                  </td>
                  <td>
                    <StatusBadge status={project.status} />
                  </td>
                  <td className="num">{money(project.income)}</td>
                  <td className="num">{money(project.cost)}</td>
                  <td className={`num ${project.projectProfit >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                    {money(project.projectProfit)}
                  </td>
                  <td className={`num ${project.projectMargin >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                    {project.projectMargin.toFixed(1)}%
                  </td>
                  <td>
                    <Link href={`/projects/${project.id}/overview`} className="button secondary">Open it
                    </Link>
                  </td>
                </tr>
              ))}
              {activeProjectHealth.length === 0 ? <EmptyTableStateRow colSpan={7} /> : null}
            </tbody>
          </table>
        </div>
      </article>
      )}

      {isAdmin ? (
      <article id="wip" className="card">
        <div className="mb-4">
          <h3 className="section-title">Plan vs. Done (WIP)</h3>
          <p className="section-subtitle">Contracted + approved change orders, carried out through progress certificates, invoiced and collected. The plan remains as entered, and the output is displayed with VAT or without VAT according to the project.
          </p>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Project</th>
                <th className="text-right">Plan</th>
                <th className="text-right">Completed work</th>
                <th className="text-right">Invoiced</th>
                <th className="text-right">Old PS (paid)</th>
                <th className="text-right">Charged</th>
                <th className="text-right">Margin</th>
                <th className="text-right">Progress</th>
                <th>Overview</th>
              </tr>
            </thead>
            <tbody>
              {wipRows.map((row) => (
                <tr key={row.id}>
                  <td className="font-medium text-slate-900">
                    <Link href={`/projects/${row.id}/overview`} className="hover:underline">
                      {row.name}
                    </Link>
                  </td>
                  <td className="num">{money(row.plan)}</td>
                        <td className="num">{money(row.executedNet)}</td>
                  <td className="num">{money(row.invoiced)}</td>
                  <td className="num">{money(row.legacyCollected)}</td>
                  <td className="num">{money(row.collected)}</td>
                  <td className={`num ${row.margin >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                    {money(row.margin)}
                  </td>
                  <td className="num">{row.executionPct.toFixed(1)}%</td>
                  <td>
                    <Link href={`/projects/${row.id}/overview`} className="button secondary">Open it
                    </Link>
                  </td>
                </tr>
              ))}
              {wipRows.length === 0 ? <EmptyTableStateRow colSpan={9} /> : null}
            </tbody>
          </table>
        </div>
      </article>
      ) : null}
    </section>
  );
}
