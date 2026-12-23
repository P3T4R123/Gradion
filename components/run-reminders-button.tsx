"use client";

import { useState } from "react";

type RunResult = {
  remindersCreated: number;
  notificationsSent: number;
};

export function RunRemindersButton() {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setPending(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch("/api/invoice-reminders/run", { method: "POST" });
      const payload = (await response.json().catch(() => ({}))) as
        | { error?: string; remindersCreated?: number; notificationsSent?: number }
        | Record<string, never>;

      if (!response.ok) {
        throw new Error(String(payload.error ?? "Neuspjelo pokretanje remindera."));
      }

      setResult({
        remindersCreated: Number(payload.remindersCreated ?? 0),
        notificationsSent: Number(payload.notificationsSent ?? 0)
      });
      window.dispatchEvent(
        new CustomEvent("gbm:toast", {
          detail: { message: "Reminder scheduler je pokrenut." }
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Greška pri pokretanju.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="row">
      <button type="button" className="secondary" onClick={run} disabled={pending}>
        {pending ? "Pokrećem..." : "Pokreni reminder scheduler"}
      </button>
      {result ? (
        <span className="small text-emerald-700">
          Kreirano: {result.remindersCreated} | Poslano: {result.notificationsSent}
        </span>
      ) : null}
      {error ? <span className="small text-red-600">{error}</span> : null}
    </div>
  );
}
