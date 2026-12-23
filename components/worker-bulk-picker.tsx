"use client";

import { useMemo, useState } from "react";

type Worker = {
  id: string;
  name: string;
};

export function WorkerBulkPicker({ workers }: { workers: Worker[] }) {
  const [selected, setSelected] = useState<string[]>([]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  return (
    <div className="field">
      <div className="row-between">
        <span>Radnici</span>
        <div className="row">
          <button
            type="button"
            className="secondary"
            onClick={() => setSelected(workers.map((worker) => worker.id))}
            disabled={workers.length === 0}
          >
            Odaberi sve
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => setSelected([])}
            disabled={selected.length === 0}
          >
            Poništi sve
          </button>
        </div>
      </div>

      <p className="small">Odabrano: {selected.length}</p>

      {selected.map((workerId) => (
        <input key={workerId} type="hidden" name="worker_ids" value={workerId} />
      ))}

      <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-3">
        {workers.map((worker) => {
          const checked = selectedSet.has(worker.id);
          return (
            <label
              key={worker.id}
              className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-2 text-sm ${
                checked
                  ? "border-accent-200 bg-accent-50 text-accent-800"
                  : "border-slate-200 bg-white text-slate-700"
              }`}
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-accent-600"
                checked={checked}
                onChange={(event) => {
                  setSelected((prev) => {
                    if (event.target.checked) {
                      return [...prev, worker.id];
                    }
                    return prev.filter((id) => id !== worker.id);
                  });
                }}
              />
              <span>{worker.name}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
