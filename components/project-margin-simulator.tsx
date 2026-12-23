"use client";

import { useMoneyFormat } from "@/components/money-format-provider";
import { formatMoney } from "@/lib/utils/money";
import { useMemo, useState } from "react";

type ProjectMetric = {
  id: string;
  name: string;
  revenue: number;
  expense: number;
  labor: number;
};

function pctApply(value: number, deltaPct: number) {
  return value * (1 + deltaPct / 100);
}

export function ProjectMarginSimulator({
  projects
}: {
  projects: ProjectMetric[];
}) {
  const { amountFormat, currency } = useMoneyFormat();
  const money = (value: number) =>
    formatMoney(value, {
      format: amountFormat,
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  const [selectedId, setSelectedId] = useState(projects[0]?.id ?? "");
  const [revenueDelta, setRevenueDelta] = useState(0);
  const [expenseDelta, setExpenseDelta] = useState(0);
  const [laborDelta, setLaborDelta] = useState(0);

  const selected = useMemo(
    () => projects.find((project) => project.id === selectedId) ?? null,
    [projects, selectedId]
  );

  const result = useMemo(() => {
    if (!selected) return null;
    const simulatedRevenue = pctApply(selected.revenue, revenueDelta);
    const simulatedExpense = pctApply(selected.expense, expenseDelta);
    const simulatedLabor = pctApply(selected.labor, laborDelta);
    const baseProfit = selected.revenue - selected.expense - selected.labor;
    const simulatedProfit = simulatedRevenue - simulatedExpense - simulatedLabor;
    const baseMargin = selected.revenue > 0 ? (baseProfit / selected.revenue) * 100 : 0;
    const simulatedMargin = simulatedRevenue > 0 ? (simulatedProfit / simulatedRevenue) * 100 : 0;
    return {
      simulatedRevenue,
      simulatedExpense,
      simulatedLabor,
      baseProfit,
      simulatedProfit,
      baseMargin,
      simulatedMargin
    };
  }, [selected, revenueDelta, expenseDelta, laborDelta]);

  if (projects.length === 0) {
    return (
      <article className="card">
        <h3 className="section-title">What-if margin simulator</h3>
        <p className="small">There is not enough data to simulate.</p>
      </article>
    );
  }

  return (
    <article className="card space-y-4">
      <div>
        <h3 className="section-title">What-if margin simulator</h3>
        <p className="section-subtitle">Quick simulation of changes in income, cost and hourly rate per project.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <label className="field xl:col-span-1">
          <span>Project</span>
          <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Change in income (%)</span>
          <input
            type="number"
            step="1"
            value={revenueDelta}
            onChange={(event) => setRevenueDelta(Number(event.target.value))}
          />
        </label>
        <label className="field">
          <span>Cost Change (%)</span>
          <input
            type="number"
            step="1"
            value={expenseDelta}
            onChange={(event) => setExpenseDelta(Number(event.target.value))}
          />
        </label>
        <label className="field">
          <span>Change in hourly rate/work (%)</span>
          <input
            type="number"
            step="1"
            value={laborDelta}
            onChange={(event) => setLaborDelta(Number(event.target.value))}
          />
        </label>
      </div>

      {selected && result ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <article className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Baseline profit</p>
            <p className="kpi-value">{money(result.baseProfit)}</p>
            <p className="kpi-meta">Margin: {result.baseMargin.toFixed(1)}%</p>
          </article>
          <article className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Projected profit</p>
            <p className="kpi-value">{money(result.simulatedProfit)}</p>
            <p className="kpi-meta">Margin: {result.simulatedMargin.toFixed(1)}%</p>
          </article>
          <article className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Simulated income</p>
            <p className="kpi-value">{money(result.simulatedRevenue)}</p>
          </article>
          <article className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Simulated cost + labor</p>
            <p className="kpi-value">{money(result.simulatedExpense + result.simulatedLabor)}</p>
          </article>
        </div>
      ) : null}
    </article>
  );
}
