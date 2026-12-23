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
      ? [`Nedostaju podaci: ${dataset.dataGaps.join(" | ")}.`]
      : ["Svi ključni izvori podataka u odabranom rasponu su dostupni."];

  return {
    source: "Mock",
    summary: reason
      ? `[Mock] AI analiza je pokrenuta bez OpenClaw konekcije (${reason}).`
      : "[Mock] AI analiza je pokrenuta bez OpenClaw konekcije.",
    metrics: [
      `Prihod: ${dataset.totals.income.toFixed(2)} EUR`,
      `Opći troškovi: ${dataset.totals.overheadExpenses.toFixed(2)} EUR`,
      `Trošak (ukupno): ${dataset.totals.totalCost.toFixed(2)} EUR`,
      `Profit: ${dataset.totals.profit.toFixed(2)} EUR`,
      `Profitna marža: ${dataset.totals.profitMarginPct.toFixed(1)}%`
    ],
    findings: [
      topProject
        ? `Najprofitabilniji projekt je ${topProject.name} s profitom ${topProject.profit.toFixed(2)} EUR.`
        : "Nema projekata s dovoljno podataka za rangiranje profitabilnosti.",
      topCategory
        ? `Najveći troškovni pritisak je kategorija '${topCategory.category}' (${topCategory.amount.toFixed(2)} EUR; ${topCategory.sharePct.toFixed(1)}%).`
        : "Nema evidentiranih troškova po kategorijama u odabranom periodu.",
      ...gaps
    ],
    recommendations: [
      "Uvedi tjedni pregled top 3 kategorije troška i vlasnika svake mjere.",
      "Za kategorije s najvećim udjelom troška napravi limit i prag upozorenja (+20% tjedno).",
      "Kod projekata s niskom maržom odradi replan satnica i materijala prije sljedeće faze.",
      "Standardiziraj unos troškova po kategorijama i projektima kako bi usporedbe bile precizne.",
      "Zatvori podatkovne rupe (work_logs/materials) da AI može davati preciznije preporuke."
    ],
    follow_up_questions: [
      `Želiš li usporedbu top projekata za ${dataset.timeRange.label} prema marži i apsolutnom profitu?`,
      `Želiš li dodatnu analizu za pitanje: ${question}?`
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
              "Ti si poslovni AI asistent za građevinsku firmu. Odgovaraj na hrvatskom i vrati JSON sa summary, metrics, findings, recommendations i follow_up_questions."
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
    return buildMockAnalysis(question, dataset, "Greška pri pozivu OpenClaw servisa");
  }
}
