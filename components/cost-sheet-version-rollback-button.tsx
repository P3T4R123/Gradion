"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function CostSheetVersionRollbackButton({
  costSheetId,
  versionId,
  versionNo
}: {
  costSheetId: string;
  versionId: string;
  versionNo: number;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function rollback() {
    const confirmed = window.confirm(
      `Vrati troškovnik na verziju v${versionNo}? Trenutne nespremljene izmjene će biti izgubljene.`
    );
    if (!confirmed) return;

    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/cost-sheets/${costSheetId}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version_id: versionId })
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(String(payload.error ?? "Rollback nije uspio."));
      }

      window.dispatchEvent(
        new CustomEvent("gbm:toast", {
          detail: { message: `Rollback na verziju v${versionNo} je završen.` }
        })
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rollback nije uspio.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="row">
      <button type="button" className="secondary" onClick={rollback} disabled={pending}>
        {pending ? "Vraćam..." : `Rollback na v${versionNo}`}
      </button>
      {error ? <span className="small text-red-600">{error}</span> : null}
    </div>
  );
}
