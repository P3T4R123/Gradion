"use client";

import { useEffect, useState } from "react";

type JobRow = {
  id: string;
  type: string;
  params: Record<string, unknown>;
  status: string;
  file_url: string | null;
  error: string | null;
  created_at: string;
  finished_at: string | null;
};

type HistoryRow = {
  id: string;
  endpoint: string;
  params: Record<string, unknown>;
  created_at: string;
};

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function ExportJobCenter() {
  const [month, setMonth] = useState(currentMonth());
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [pendingType, setPendingType] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    try {
      const response = await fetch("/api/export-jobs", { cache: "no-store" });
      if (!response.ok) return;
      const payload = (await response.json()) as {
        jobs?: JobRow[];
        history?: HistoryRow[];
      };
      setJobs(Array.isArray(payload.jobs) ? payload.jobs : []);
      setHistory(Array.isArray(payload.history) ? payload.history : []);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function queueJob(type: "accounting_zip" | "situation_pdf" | "invoice_pdf", params: Record<string, unknown>) {
    setPendingType(type);
    setError(null);
    try {
      const response = await fetch("/api/export-jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, params })
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(String(payload.error ?? "Queue job nije uspio."));
      }
      await refresh();
      window.dispatchEvent(
        new CustomEvent("gbm:toast", { detail: { message: "Export job je kreiran." } })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Greška kod queue joba.");
    } finally {
      setPendingType(null);
    }
  }

  return (
    <article className="card space-y-4">
      <div>
        <h3 className="section-title">Background export jobs</h3>
        <p className="section-subtitle">
          Queue za teže exporte + povijest preuzimanja.
        </p>
      </div>

      <div className="row">
        <label className="field w-full sm:!max-w-[220px]">
          <span>Mjesec (YYYY-MM)</span>
          <input value={month} onChange={(event) => setMonth(event.target.value)} placeholder="2026-02" />
        </label>
        <button
          type="button"
          className="secondary w-full sm:w-auto"
          disabled={pendingType !== null}
          onClick={() => queueJob("accounting_zip", { month })}
        >
          {pendingType === "accounting_zip" ? "Queue..." : "Queue računovodstvo ZIP"}
        </button>
        <button type="button" className="secondary w-full sm:w-auto" onClick={refresh}>
          Osvježi listu
        </button>
      </div>
      {error ? <p className="small text-red-600">{error}</p> : null}

      <div className="grid gap-3 lg:grid-cols-2">
        <article className="rounded-xl border border-slate-200 bg-white p-3">
          <h4 className="text-sm font-semibold text-slate-900">Export jobs</h4>
          <div className="mt-2 space-y-2">
            {jobs.map((job) => (
              <div key={job.id} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm">
                <p className="font-semibold text-slate-900">{job.type}</p>
                <p className="small">Status: {job.status}</p>
                <p className="small">Kreirano: {job.created_at}</p>
                {job.file_url ? (
                  <a className="button secondary mt-2" href={job.file_url}>
                    Preuzmi
                  </a>
                ) : null}
                {job.error ? <p className="small text-red-600">{job.error}</p> : null}
              </div>
            ))}
            {jobs.length === 0 ? <p className="small">Nema export jobova.</p> : null}
          </div>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-3">
          <h4 className="text-sm font-semibold text-slate-900">Download history</h4>
          <div className="mt-2 space-y-2">
            {history.map((entry) => (
              <div key={entry.id} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm">
                <p className="font-medium text-slate-900">{entry.endpoint}</p>
                <p className="small">Vrijeme: {entry.created_at}</p>
              </div>
            ))}
            {history.length === 0 ? <p className="small">Nema preuzimanja.</p> : null}
          </div>
        </article>
      </div>
    </article>
  );
}
