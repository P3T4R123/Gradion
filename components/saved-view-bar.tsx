"use client";

import { useMemo, useState, useEffect, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";

type Preset = {
  label: string;
  params: Record<string, string>;
};

type SavedView = {
  id: string;
  name: string;
  params: Record<string, string>;
};

export function SavedViewBar({
  moduleKey,
  currentParams,
  presets
}: {
  moduleKey: string;
  currentParams: Record<string, string>;
  presets: Preset[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [views, setViews] = useState<SavedView[]>([]);

  const paramsSnapshot = useMemo(() => {
    const next: Record<string, string> = {};
    for (const [key, value] of Object.entries(currentParams)) {
      if (!value) continue;
      next[key] = value;
    }
    return next;
  }, [currentParams]);

  const loadViews = useCallback(async () => {
    try {
      const response = await fetch(`/api/saved-views?module=${encodeURIComponent(moduleKey)}`, {
        cache: "no-store"
      });
      if (!response.ok) return;
      const payload = (await response.json()) as {
        views?: Array<{ id: string; name: string; filters: Record<string, string> }>;
      };
      const next = (payload.views ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        params: row.filters ?? {}
      }));
      setViews(next);
    } catch {
      // ignore
    }
  }, [moduleKey]);

  useEffect(() => {
    loadViews();
  }, [loadViews]);

  function navigateWith(params: Record<string, string>) {
    const urlParams = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (!value) continue;
      urlParams.set(key, value);
    }
    const query = urlParams.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  async function handleSaveCurrent() {
    const name = window.prompt("Naziv pogleda");
    if (!name) return;
    const cleaned = name.trim();
    if (!cleaned) return;

    await fetch("/api/saved-views", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        module: moduleKey,
        name: cleaned,
        filters: paramsSnapshot
      })
    });
    loadViews();
  }

  async function deleteView(id: string) {
    await fetch("/api/saved-views", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id })
    });
    loadViews();
  }

  return (
    <article className="card space-y-3">
      <div className="row-between">
        <div>
          <h3 className="section-title">Saved views</h3>
          <p className="section-subtitle">Preset filteri sinkronizirani u bazi.</p>
        </div>
        <button type="button" className="secondary" onClick={handleSaveCurrent}>
          Spremi pogled
        </button>
      </div>

      <div className="row">
        {presets.map((preset) => (
          <button
            key={preset.label}
            type="button"
            className="secondary"
            onClick={() => navigateWith(preset.params)}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {views.length > 0 ? (
        <div className="row">
          {views.map((view) => (
            <div key={view.id} className="row rounded-xl border border-slate-200 bg-white px-2 py-1.5">
              <button type="button" className="secondary !px-2 !py-1" onClick={() => navigateWith(view.params)}>
                {view.name}
              </button>
              <button
                type="button"
                className="secondary !px-2 !py-1"
                onClick={() => deleteView(view.id)}
                aria-label={`Obriši pogled ${view.name}`}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </article>
  );
}
