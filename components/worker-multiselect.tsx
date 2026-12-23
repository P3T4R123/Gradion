"use client";

import { useMemo, useState } from "react";

type Worker = { id: string; name: string };

export function WorkerMultiSelect({ workers }: { workers: Worker[] }) {
  const [selected, setSelected] = useState<string[]>([]);

  const serialized = useMemo(() => selected.join(","), [selected]);

  return (
    <div className="grid gap-2">
      <input type="hidden" name="worker_ids" value={serialized} />
      <span className="text-sm font-medium text-slate-700">Workers</span>
      <div className="flex flex-wrap gap-2">
        {workers.map((worker) => {
          const checked = selected.includes(worker.id);
          return (
            <label
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition ${
                checked
                  ? "border-accent-200 bg-accent-50 text-accent-800"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
              key={worker.id}
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-accent-600"
                checked={checked}
                onChange={(event) => {
                  setSelected((prev) => {
                    if (event.target.checked) return [...prev, worker.id];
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
