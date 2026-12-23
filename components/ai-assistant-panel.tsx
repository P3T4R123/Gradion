"use client";

import { useMemo, useState } from "react";

type RangePreset = "7d" | "30d" | "90d" | "custom";

type AiAnalysis = {
  source: "OpenClaw" | "Mock";
  summary: string;
  metrics: string[];
  findings: string[];
  recommendations: string[];
  follow_up_questions: string[];
};

type AiMeta = {
  generatedAt: string;
  mock: boolean;
  timeRange: {
    preset: RangePreset;
    from: string;
    to: string;
    label: string;
    days: number;
  };
  dataUsed: {
    tables: string[];
    filters: string[];
  };
};

type AiEntry = {
  id: string;
  question: string;
  analysis: AiAnalysis;
  meta: AiMeta;
};

const quickPrompts = [
  "Mjesečni pregled",
  "Top projekti po profitu",
  "Troškovi po kategoriji",
  "Upozorenja: nagli rast troškova"
];

function createEntryId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2, 9)}`;
}

export function AIAssistantPanel() {
  const [question, setQuestion] = useState("");
  const [preset, setPreset] = useState<RangePreset>("30d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<AiEntry[]>([]);

  const canRun = useMemo(() => {
    if (!question.trim()) return false;
    if (preset !== "custom") return true;
    return !!customFrom && !!customTo && customFrom <= customTo;
  }, [question, preset, customFrom, customTo]);

  async function runAnalysis() {
    if (!canRun) return;

    setError(null);
    setIsRunning(true);
    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          question: question.trim(),
          timeRange: {
            preset,
            from: preset === "custom" ? customFrom : undefined,
            to: preset === "custom" ? customTo : undefined
          }
        })
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(String(payload?.error ?? "Neuspjela AI analiza."));
      }

      const entry: AiEntry = {
        id: createEntryId(),
        question: question.trim(),
        analysis: payload.analysis as AiAnalysis,
        meta: payload.meta as AiMeta
      };
      setHistory((prev) => [entry, ...prev].slice(0, 8));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dogodila se greška.");
    } finally {
      setIsRunning(false);
    }
  }

  return (
    <section className="space-y-4">
      <article className="card space-y-4">
        <div>
          <h2 className="section-title">AI Assistant (OpenClaw)</h2>
          <p className="section-subtitle">
            Admin analiza profitabilnosti, troškova i poslovnih preporuka.
          </p>
        </div>

        <div className="row">
          {quickPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="secondary"
              onClick={() => setQuestion(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>

        <div className="grid gap-3 md:grid-cols-[1fr_220px]">
          <label className="field">
            <span>Pitanje</span>
            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Npr. Koji projekti imaju najveći profit i zašto?"
            />
          </label>

          <div className="grid gap-3">
            <label className="field">
              <span>Time range</span>
              <select
                value={preset}
                onChange={(e) => setPreset((e.target.value as RangePreset) || "30d")}
              >
                <option value="7d">Zadnjih 7 dana</option>
                <option value="30d">Zadnjih 30 dana</option>
                <option value="90d">Zadnjih 90 dana</option>
                <option value="custom">Custom</option>
              </select>
            </label>

            {preset === "custom" ? (
              <>
                <label className="field">
                  <span>Od</span>
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Do</span>
                  <input
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                  />
                </label>
              </>
            ) : null}
          </div>
        </div>

        <div className="row-between">
          <p className="small">
            Rezultati su bazirani na agregatima iz baze, bez slanja osjetljivih ključeva u browser.
          </p>
          <button type="button" disabled={!canRun || isRunning} onClick={runAnalysis}>
            {isRunning ? "Analiziram..." : "Run analysis"}
          </button>
        </div>

        {error ? <p className="danger">{error}</p> : null}
      </article>

      {history.length === 0 ? (
        <article className="card">
          <p className="small">Još nema AI odgovora. Pokreni prvu analizu.</p>
        </article>
      ) : null}

      {history.map((entry) => (
        <article key={entry.id} className="card space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-sm font-medium text-slate-700">Pitanje</p>
            <p className="mt-1 text-sm text-slate-800">{entry.question}</p>
          </div>

          <div className="row-between">
            <h3 className="section-title">Summary</h3>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                entry.meta.mock
                  ? "bg-amber-100 text-amber-700"
                  : "bg-emerald-100 text-emerald-700"
              }`}
            >
              {entry.analysis.source}
            </span>
          </div>
          <p className="text-sm text-slate-700">{entry.analysis.summary}</p>

          <div>
            <h4 className="text-sm font-semibold text-slate-900">Key metrics</h4>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
              {entry.analysis.metrics.map((metric, idx) => (
                <li key={`${entry.id}-metric-${idx}`}>{metric}</li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-semibold text-slate-900">Findings</h4>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
              {entry.analysis.findings.map((item, idx) => (
                <li key={`${entry.id}-finding-${idx}`}>{item}</li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-semibold text-slate-900">Recommendations (Next actions)</h4>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">
              {entry.analysis.recommendations.map((item, idx) => (
                <li key={`${entry.id}-recommendation-${idx}`}>{item}</li>
              ))}
            </ol>
          </div>

          {entry.analysis.follow_up_questions?.length > 0 ? (
            <div>
              <h4 className="text-sm font-semibold text-slate-900">Follow-up pitanja</h4>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {entry.analysis.follow_up_questions.map((item, idx) => (
                  <li key={`${entry.id}-follow-up-${idx}`}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <h4 className="text-sm font-semibold text-slate-900">Data used</h4>
            <p className="small mt-1">{entry.meta.timeRange.label}</p>
            <p className="small mt-1">
              Tablice: {entry.meta.dataUsed.tables.length > 0 ? entry.meta.dataUsed.tables.join(", ") : "-"}
            </p>
            <p className="small mt-1">
              Filteri: {entry.meta.dataUsed.filters.length > 0 ? entry.meta.dataUsed.filters.join(", ") : "-"}
            </p>
          </div>
        </article>
      ))}
    </section>
  );
}
