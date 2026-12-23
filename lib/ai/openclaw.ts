export type TimeRangePayload = {
  preset: "7d" | "30d" | "90d" | "custom";
  from: string;
  to: string;
  label: string;
  days: number;
};

export type BusinessDataset = {
  timeRange: TimeRangePayload;
  totals: {
    income: number;
    expenses: number;
    overheadExpenses: number;
    laborCost: number;
    materialCost: number;
    totalCost: number;
    profit: number;
    profitMarginPct: number;
  };
  topProjects: Array<{
    projectId: string;
    name: string;
    income: number;
    expenses: number;
    laborCost: number;
    materialCost: number;
    totalCost: number;
    profit: number;
    marginPct: number;
  }>;
  expensesByCategory: Array<{
    category: string;
    amount: number;
    sharePct: number;
  }>;
  expensesByProject: Array<{
    projectId: string;
    name: string;
    amount: number;
  }>;
  monthlyTrend: Array<{
    month: string;
    income: number;
    totalCost: number;
    profit: number;
  }>;
  dailyExpenseSpikes: Array<{
    date: string;
    amount: number;
  }>;
  dataGaps: string[];
  dataUsed: {
    tables: string[];
    filters: string[];
  };
};

export type BusinessAnalysis = {
  source: "OpenClaw" | "Mock";
  summary: string;
  metrics: string[];
  findings: string[];
  recommendations: string[];
  follow_up_questions: string[];
};

function toStringList(value: unknown, fallback: string[]) {
  if (!Array.isArray(value)) return fallback;
  const items = value.map((item) => String(item ?? "").trim()).filter(Boolean);
  return items.length > 0 ? items.slice(0, 12) : fallback;
}

function parseJsonMaybe(value: unknown) {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function extractCandidate(raw: unknown): unknown {
  const parsed = parseJsonMaybe(raw);
  if (!parsed || typeof parsed !== "object") return parsed;
  const obj = parsed as Record<string, unknown>;
  const directKeys = ["summary", "metrics", "findings", "recommendations"];
  if (directKeys.some((key) => key in obj)) return obj;

  for (const key of ["data", "result", "response", "output", "content", "message"]) {
    if (key in obj) {
      const nested = extractCandidate(obj[key]);
      if (nested && nested !== obj[key]) return nested;
      if (nested && typeof nested === "object") return nested;
    }
  }
  return obj;
}

function buildMockAnalysis(question: string, dataset: BusinessDataset, reason?: string): BusinessAnalysis {
  const topProject = dataset.topProjects[0];
  const topCategory = dataset.expensesByCategory[0];
  const gaps =
    dataset.dataGaps.length > 0
      ? [`Missing data: ${dataset.dataGaps.join(" | ")}.`]
      : ["All key data sources in the selected range are available."];

  return {
    source: "Mock",
    summary: reason
      ? `[Mock] AI analysis started without OpenClaw connection ( ${reason} ).`
      : "[Mock] AI analysis started without OpenClaw connection.",
    metrics: [
      `Income: ${dataset.totals.income.toFixed(2)} EUR`,
      `General expenses: ${dataset.totals.overheadExpenses.toFixed(2)} EUR`,
      `Cost (total): ${dataset.totals.totalCost.toFixed(2)} EUR`,
      `Profit: ${dataset.totals.profit.toFixed(2)} EUR`,
      `Profit margin: ${dataset.totals.profitMarginPct.toFixed(1)} %`
    ],
    findings: [
      topProject
        ? `The most profitable project is ${topProject.name} with a profit of ${topProject.profit.toFixed(2)} EUR.`
        : "There are no projects with sufficient data to rank profitability.",
      topCategory
        ? `The biggest cost pressure is the category '${topCategory.category}' (${topCategory.amount.toFixed(2)} EUR; ${topCategory.sharePct.toFixed(1)} %).`
        : "There are no recorded costs by category in the selected period.",
      ...gaps
    ],
    recommendations: [
      "Introduce a weekly overview of the top 3 cost categories and the owner of each measure.",
      "For the categories with the largest share of the cost, create a limit and warning threshold (+20% per week).",
      "For projects with a low margin, do a replan of hourly rates and materials before the next phase.",
      "Standardize cost entry by category and project to make comparisons accurate.",
      "Close data holes (work_logs/materials) so AI can make more accurate recommendations."
    ],
    follow_up_questions: [
      `Do you want to compare the top projects for ${dataset.timeRange.label} by margin and absolute profit?`,
      `Do you want additional analysis for the question: ${question} ?`
    ]
  };
}

function normalizeAnalysis(raw: unknown, fallback: BusinessAnalysis): BusinessAnalysis {
  const candidate = extractCandidate(raw);
  if (!candidate || typeof candidate !== "object") return fallback;
  const data = candidate as Record<string, unknown>;
  const summary = String(data.summary ?? "").trim();
  if (!summary) return fallback;

  return {
    source: "OpenClaw",
    summary,
    metrics: toStringList(data.metrics, fallback.metrics),
    findings: toStringList(data.findings, fallback.findings),
    recommendations: toStringList(data.recommendations, fallback.recommendations).slice(0, 7),
    follow_up_questions: toStringList(
      data.follow_up_questions ?? data.followUpQuestions,
      fallback.follow_up_questions
    )
  };
}

export async function runBusinessAnalysis(
  question: string,
  dataset: BusinessDataset
): Promise<BusinessAnalysis> {
  const endpoint = process.env.OPENCLAW_BASE_URL?.trim();
  const token = process.env.OPENCLAW_TOKEN?.trim();
  const fallback = buildMockAnalysis(question, dataset);

  if (!endpoint || !token) {
    return buildMockAnalysis(question, dataset, "OPENCLAW varijable nisu postavljene");
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        messages: [
          {
            role: "system",
            content:
              "You are a business AI assistant for a construction company. Answer in Croatian and return JSON with summary, metrics, findings, recommendations and follow_up_questions."
          },
          {
            role: "user",
            content: JSON.stringify({ question, dataset })
          }
        ],
        response_format: { type: "json_object" }
      })
    });

    const responseText = await response.text();
    if (!response.ok) {
      return buildMockAnalysis(question, dataset, `OpenClaw HTTP ${response.status}`);
    }
    return normalizeAnalysis(responseText, fallback);
  } catch {
    return buildMockAnalysis(question, dataset, "Error when calling OpenClaw service");
  }
}
