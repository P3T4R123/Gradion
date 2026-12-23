import { loadCostedWorkLogs } from "@/lib/worker-settlement-server";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkApiRateLimit } from "@/lib/api-guard";
import { writeAuditLog } from "@/lib/audit";
import {
  runBusinessAnalysis,
  type BusinessDataset,
  type TimeRangePayload
} from "@/lib/ai/openclaw";

export const runtime = "nodejs";

type IncomingTimeRange = {
  preset?: string;
  from?: string;
  to?: string;
};

function isISODate(value: string | null | undefined) {
  return !!value && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function toISODate(d: Date) {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return copy.toISOString().slice(0, 10);
}

function fromISODate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDays(iso: string, days: number) {
  const base = fromISODate(iso);
  base.setDate(base.getDate() + days);
  return toISODate(base);
}

function diffDaysInclusive(from: string, to: string) {
  const ms = fromISODate(to).getTime() - fromISODate(from).getTime();
  return Math.max(1, Math.round(ms / (1000 * 60 * 60 * 24)) + 1);
}

function resolveTimeRange(input: IncomingTimeRange | null | undefined): TimeRangePayload {
  const today = toISODate(new Date());
  const presetRaw = String(input?.preset ?? "30d");
  const preset =
    presetRaw === "7d" || presetRaw === "30d" || presetRaw === "90d" || presetRaw === "custom"
      ? presetRaw
      : "30d";

  if (preset === "custom") {
    const from = input?.from ?? "";
    const to = input?.to ?? "";
    if (isISODate(from) && isISODate(to) && from <= to) {
      const days = diffDaysInclusive(from, to);
      return {
        preset: "custom",
        from,
        to,
        days,
        label: `${from} - ${to}`
      };
    }
  }

  const days = preset === "7d" ? 7 : preset === "90d" ? 90 : 30;
  const from = addDays(today, -(days - 1));
  return {
    preset: preset === "custom" ? "30d" : preset,
    from,
    to: today,
    days,
    label: `In the last ${days} days`
  };
}

function toCents(value: unknown) {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100);
}

function fromCents(value: number) {
  return Number((value / 100).toFixed(2));
}

function monthKey(dateValue: string | null | undefined) {
  if (!dateValue) return "";
  return dateValue.slice(0, 7);
}

function topN<T>(arr: T[], n = 10) {
  return arr.slice(0, n);
}

export async function POST(request: Request) {
  const supabase = await createClient();

  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "admin" && profile?.role !== "voditelj") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rateLimit = await checkApiRateLimit({
    userId: user.id,
    endpoint: "/api/ai",
    maxRequests: 20,
    windowSeconds: 60
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter) } }
    );
  }

  let body: { question?: string; timeRange?: IncomingTimeRange } | null = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const question = String(body?.question ?? "").trim();
  if (!question) {
    return NextResponse.json({ error: "Question is required" }, { status: 400 });
  }

  const timeRange = resolveTimeRange(body?.timeRange);

  const [projectsRes, incomeRes, expensesRes, workLogsRes, materialLogsRes] = await Promise.all([
    supabase.from("projects").select("id, name, status"),
    supabase
      .from("income")
      .select("project_id, amount, date")
      .is("deleted_at", null)
      .gte("date", timeRange.from)
      .lte("date", timeRange.to),
    supabase
      .from("expenses")
      .select("project_id, amount, category, date, scope")
      .is("deleted_at", null)
      .gte("date", timeRange.from)
      .lte("date", timeRange.to),
    loadCostedWorkLogs(supabase, {from:timeRange.from,to:timeRange.to}),
    supabase
      .from("material_logs")
      .select("project_id, quantity, date, materials(price)")
      .gte("date", timeRange.from)
      .lte("date", timeRange.to)
  ]);

  if (projectsRes.error || incomeRes.error || expensesRes.error) {
    return NextResponse.json(
      {
        error:
          projectsRes.error?.message ??
          incomeRes.error?.message ??
          expensesRes.error?.message ??
          "Data query error"
      },
      { status: 500 }
    );
  }

  const dataGaps: string[] = [];
  const tablesUsed = ["projects", "income", "expenses"];

  if (workLogsRes.error) {
    dataGaps.push("There is no work_logs data available for labor costing.");
  } else {
    tablesUsed.push("work_logs", "workers");
  }

  if (materialLogsRes.error) {
    dataGaps.push("There is no material_logs data available for material costing.");
  } else {
    tablesUsed.push("material_logs", "materials");
  }

  const projects = projectsRes.data ?? [];
  const incomeRows = incomeRes.data ?? [];
  const expenseRows = expensesRes.data ?? [];
  const workLogRows = workLogsRes.error ? [] : workLogsRes.data ?? [];
  const materialLogRows = materialLogsRes.error ? [] : materialLogsRes.data ?? [];

  if (incomeRows.length === 0) {
    dataGaps.push("There is no income in the selected period. It is necessary to regularly enter income.");
  }
  if (expenseRows.length === 0) {
    dataGaps.push("There are no costs in the selected period. It is necessary to enter expenses regularly.");
  }
  if (workLogRows.length === 0) {
    dataGaps.push("There are no hourly rates in the period. For a better analysis of profitability, enter work_logs.");
  }

  const projectNameById = new Map(projects.map((p) => [p.id, p.name]));
  const incomeByProject = new Map<string, number>();
  const expenseByProject = new Map<string, number>();
  const laborByProject = new Map<string, number>();
  const materialByProject = new Map<string, number>();
  const expenseByCategory = new Map<string, number>();
  let overheadExpenseTotalCents = 0;

  const monthlyIncome = new Map<string, number>();
  const monthlyCost = new Map<string, number>();
  const dailyExpenses = new Map<string, number>();

  for (const row of incomeRows) {
    const cents = toCents(row.amount);
    incomeByProject.set(row.project_id, (incomeByProject.get(row.project_id) ?? 0) + cents);
    const mk = monthKey(row.date);
    if (mk) monthlyIncome.set(mk, (monthlyIncome.get(mk) ?? 0) + cents);
  }

  for (const row of expenseRows) {
    const cents = toCents(row.amount);
    if (row.scope === "overhead" || !row.project_id) {
      overheadExpenseTotalCents += cents;
    } else {
      expenseByProject.set(row.project_id, (expenseByProject.get(row.project_id) ?? 0) + cents);
    }
    const category = row.category || "ostalo";
    expenseByCategory.set(category, (expenseByCategory.get(category) ?? 0) + cents);

    const mk = monthKey(row.date);
    if (mk) monthlyCost.set(mk, (monthlyCost.get(mk) ?? 0) + cents);
    if (row.date) dailyExpenses.set(row.date, (dailyExpenses.get(row.date) ?? 0) + cents);
  }

  let workLogsWithoutRate = 0;
  for (const row of workLogRows) {
    const earned = Number(row.earned_amount ?? 0);
    if (!Number.isFinite(earned) || earned <= 0) {
      workLogsWithoutRate += 1;
      continue;
    }
    const cents = toCents(earned);
    laborByProject.set(row.project_id, (laborByProject.get(row.project_id) ?? 0) + cents);

    const mk = monthKey(row.date);
    if (mk) monthlyCost.set(mk, (monthlyCost.get(mk) ?? 0) + cents);
  }
  if (workLogsWithoutRate > 0) {
    dataGaps.push(
      `For the ${workLogsWithoutRate} record, the agreed labor price is missing. It is necessary to fill in the hourly or daily wage of the worker.`
    );
  }

  for (const row of materialLogRows) {
    const materialRef =
      row.materials as { price?: number | null } | Array<{ price?: number | null }> | null;
    const price = Array.isArray(materialRef)
      ? Number(materialRef[0]?.price ?? 0)
      : Number(materialRef?.price ?? 0);
    const quantity = Number(row.quantity ?? 0);
    const cents = toCents(quantity * price);
    materialByProject.set(row.project_id, (materialByProject.get(row.project_id) ?? 0) + cents);

    const mk = monthKey(row.date);
    if (mk) monthlyCost.set(mk, (monthlyCost.get(mk) ?? 0) + cents);
  }

  const incomeTotalCents = Array.from(incomeByProject.values()).reduce((a, b) => a + b, 0);
  const expenseTotalCents =
    Array.from(expenseByProject.values()).reduce((a, b) => a + b, 0) + overheadExpenseTotalCents;
  const laborTotalCents = Array.from(laborByProject.values()).reduce((a, b) => a + b, 0);
  const materialTotalCents = Array.from(materialByProject.values()).reduce((a, b) => a + b, 0);
  const totalCostCents = expenseTotalCents + laborTotalCents + materialTotalCents;
  const profitCents = incomeTotalCents - totalCostCents;
  const marginPct = incomeTotalCents > 0 ? (profitCents / incomeTotalCents) * 100 : 0;

  const allProjectIds = new Set<string>([
    ...incomeByProject.keys(),
    ...expenseByProject.keys(),
    ...laborByProject.keys(),
    ...materialByProject.keys()
  ]);

  const topProjects = topN(
    Array.from(allProjectIds)
      .map((projectId) => {
        const income = incomeByProject.get(projectId) ?? 0;
        const expenses = expenseByProject.get(projectId) ?? 0;
        const laborCost = laborByProject.get(projectId) ?? 0;
        const materialCost = materialByProject.get(projectId) ?? 0;
        const totalCost = expenses + laborCost + materialCost;
        const profit = income - totalCost;
        const margin = income > 0 ? (profit / income) * 100 : 0;
        return {
          projectId,
          name: projectNameById.get(projectId) ?? `Project ${projectId.slice(0, 8)}`,
          income: fromCents(income),
          expenses: fromCents(expenses),
          laborCost: fromCents(laborCost),
          materialCost: fromCents(materialCost),
          totalCost: fromCents(totalCost),
          profit: fromCents(profit),
          marginPct: Number(margin.toFixed(1))
        };
      })
      .sort((a, b) => b.profit - a.profit),
    10
  );

  const expensesByCategory = topN(
    Array.from(expenseByCategory.entries())
      .map(([category, amountCents]) => ({
        category,
        amount: fromCents(amountCents),
        sharePct:
          expenseTotalCents > 0
            ? Number(((amountCents / expenseTotalCents) * 100).toFixed(1))
            : 0
      }))
      .sort((a, b) => b.amount - a.amount),
    10
  );

  const expensesByProject = topN(
    Array.from(expenseByProject.entries())
      .map(([projectId, amountCents]) => ({
        projectId,
        name: projectNameById.get(projectId) ?? `Project ${projectId.slice(0, 8)}`,
        amount: fromCents(amountCents)
      }))
      .sort((a, b) => b.amount - a.amount),
    10
  );

  const monthKeys = Array.from(
    new Set([...monthlyIncome.keys(), ...monthlyCost.keys()])
  ).sort();

  const monthlyTrend = topN(
    monthKeys.map((month) => {
      const income = monthlyIncome.get(month) ?? 0;
      const totalCost = monthlyCost.get(month) ?? 0;
      return {
        month,
        income: fromCents(income),
        totalCost: fromCents(totalCost),
        profit: fromCents(income - totalCost)
      };
    }),
    12
  );

  const dailyExpenseRows = Array.from(dailyExpenses.entries()).map(([date, amountCents]) => ({
    date,
    amountCents
  }));
  const dailyAvg =
    dailyExpenseRows.length > 0
      ? dailyExpenseRows.reduce((acc, row) => acc + row.amountCents, 0) / dailyExpenseRows.length
      : 0;
  const dailyExpenseSpikes = topN(
    dailyExpenseRows
      .filter((row) => row.amountCents > 0 && row.amountCents >= dailyAvg * 1.4)
      .sort((a, b) => b.amountCents - a.amountCents)
      .map((row) => ({
        date: row.date,
        amount: fromCents(row.amountCents)
      })),
    10
  );

  const dataset: BusinessDataset = {
    timeRange,
    totals: {
      income: fromCents(incomeTotalCents),
      expenses: fromCents(expenseTotalCents),
      overheadExpenses: fromCents(overheadExpenseTotalCents),
      laborCost: fromCents(laborTotalCents),
      materialCost: fromCents(materialTotalCents),
      totalCost: fromCents(totalCostCents),
      profit: fromCents(profitCents),
      profitMarginPct: Number(marginPct.toFixed(1))
    },
    topProjects,
    expensesByCategory,
    expensesByProject,
    monthlyTrend,
    dailyExpenseSpikes,
    dataGaps,
    dataUsed: {
      tables: tablesUsed,
      filters: [`date >= ${timeRange.from}`, `date <= ${timeRange.to}`]
    }
  };

  const analysis = await runBusinessAnalysis(question, dataset);

  const { error: aiLogError } = await supabase.from("ai_logs").insert({
    user_id: user.id,
    question,
    time_range: timeRange,
    dataset_snapshot: dataset,
    response: analysis
  });

  if (aiLogError) {
    return NextResponse.json(
      { error: `AI log insert failed: ${aiLogError.message}` },
      { status: 500 }
    );
  }

  await writeAuditLog({
    userId: user.id,
    entity: "ai",
    action: "analysis",
    payload: {
      question,
      period_from: timeRange.from,
      period_to: timeRange.to
    }
  });

  return NextResponse.json({
    analysis,
    meta: {
      generatedAt: new Date().toISOString(),
      timeRange,
      dataUsed: dataset.dataUsed,
      mock: analysis.source === "Mock"
    }
  });
}
