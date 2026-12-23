"use client";

import { useMoneyFormat } from "@/components/money-format-provider";
import { formatAmount, formatMoney } from "@/lib/utils/money";

type MonthPoint = {
  label: string;
  income: number;
  expenses: number;
  labor: number;
  profit: number;
};

type PairPoint = {
  label: string;
  value: number;
};

type CategoryPoint = {
  name: string;
  value: number;
};

type ProjectPoint = {
  name: string;
  profit: number;
  income: number;
  cost: number;
};

function linePath(
  values: number[],
  width: number,
  height: number,
  max: number,
) {
  if (values.length === 0) return "";
  const step = values.length > 1 ? width / (values.length - 1) : width;
  return values
    .map((value, i) => {
      const x = i * step;
      const y = height - (value / Math.max(max, 1)) * height;
      return `${i === 0 ? "M" : "L"} ${x} ${y}`;
    })
    .join(" ");
}

export function DashboardCharts({
  monthly,
  categories,
  projectProfit,
  dailyExpenses,
}: {
  monthly: MonthPoint[];
  categories: CategoryPoint[];
  projectProfit: ProjectPoint[];
  dailyExpenses: PairPoint[];
}) {
  const { amountFormat, currency } = useMoneyFormat();
  const chartPalette = {
    revenue: "#214eaa",
    cost: "#c27b57",
    profit: "#3b7a66",
    loss: "#b55c64",
    neutral: "#8190a3",
    neutralSoft: "#dbe3ec",
    category: [
      "#214eaa",
      "#4f70b5",
      "#5e8a7a",
      "#b88357",
      "#b4636b",
      "#7b8898",
    ],
  };
  const fmtCurrency = (value: number, fractionDigits = 0) =>
    formatMoney(value, {
      format: amountFormat,
      currency,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    });
  const fmtNumber = (value: number, fractionDigits = 0) =>
    formatAmount(value, {
      format: amountFormat,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    });

  const maxIncome = Math.max(...monthly.map((m) => m.income), 1);
  const maxCost = Math.max(...monthly.map((m) => m.expenses + m.labor), 1);
  const maxCombo = Math.max(maxIncome, maxCost, 1);
  const revenueLine = linePath(
    monthly.map((m) => m.income),
    540,
    210,
    maxCombo,
  );
  const costLine = linePath(
    monthly.map((m) => m.expenses + m.labor),
    540,
    210,
    maxCombo,
  );

  const totalCategory = Math.max(
    categories.reduce((acc, c) => acc + c.value, 0),
    1,
  );
  const categorySorted = [...categories]
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  const topProjects = [...projectProfit]
    .sort((a, b) => b.profit - a.profit)
    .slice(0, 6);
  const topProjectAbs = Math.max(
    ...topProjects.map((p) => Math.abs(p.profit)),
    1,
  );

  const maxDaily = Math.max(...dailyExpenses.map((d) => d.value), 1);
  const totalDaily = dailyExpenses.reduce((sum, day) => sum + day.value, 0);
  const averageDaily =
    dailyExpenses.length > 0 ? totalDaily / dailyExpenses.length : 0;
  const dailyPeak = dailyExpenses.reduce<PairPoint | null>(
    (current, day) =>
      current === null || day.value > current.value ? day : current,
    null,
  );
  const dailyChartWidth = 560;
  const dailyChartHeight = 240;
  const dailyChartTop = 18;
  const dailyChartBottom = 54;
  const dailyPlotHeight = dailyChartHeight - dailyChartTop - dailyChartBottom;
  const dailyStep =
    dailyExpenses.length > 0
      ? dailyChartWidth / dailyExpenses.length
      : dailyChartWidth;
  const dailyBarWidth = Math.min(28, Math.max(10, dailyStep * 0.58));
  const dailyLabels = dailyExpenses.map((day, index) => {
    const [dayPart, monthPart] = day.label.split("/");
    const previousMonth = dailyExpenses[index - 1]?.label.split("/")[1];

    return {
      day: dayPart ?? day.label,
      month:
        index === 0 || monthPart !== previousMonth ? (monthPart ?? "") : "",
    };
  });

  return (
    <section className="grid gap-4 xl:grid-cols-12">
      <article className="card xl:col-span-8">
        <div className="mb-3">
          <h3 className="section-title">Cashflow trend (8 mjeseci)</h3>
          <p className="section-subtitle">
            Jasno poređenje prihoda i ukupnog troška kroz vrijeme.
          </p>
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          <span
            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium text-slate-700"
            style={{
              borderColor: "#d7dfeb",
              backgroundColor: "rgba(255,255,255,0.76)",
            }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: chartPalette.revenue }}
            />
            Prihod
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium text-slate-700"
            style={{
              borderColor: "#d7dfeb",
              backgroundColor: "rgba(255,255,255,0.76)",
            }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: chartPalette.cost }}
            />
            Trosak + rad
          </span>
        </div>
        <div className="w-full">
          <svg viewBox="0 0 540 250" className="h-[220px] w-full sm:h-[250px]">
            <g transform="translate(0,14)">
              {[0, 0.25, 0.5, 0.75, 1].map((p) => (
                <line
                  key={p}
                  x1={0}
                  y1={210 - 210 * p}
                  x2={540}
                  y2={210 - 210 * p}
                  stroke={chartPalette.neutralSoft}
                  strokeWidth="1"
                />
              ))}
              {monthly.map((m, i) => {
                const step =
                  monthly.length > 1 ? 540 / (monthly.length - 1) : 540;
                const x = i * step;
                const barHeight = ((m.expenses + m.labor) / maxCombo) * 210;
                return (
                  <rect
                    key={m.label}
                    x={x - 7}
                    y={210 - barHeight}
                    width={14}
                    height={Math.max(barHeight, 2)}
                    rx={4}
                    fill={chartPalette.cost}
                    opacity="0.38"
                  />
                );
              })}
              <path
                d={costLine}
                fill="none"
                stroke={chartPalette.cost}
                strokeWidth="2.5"
              />
              <path
                d={revenueLine}
                fill="none"
                stroke={chartPalette.revenue}
                strokeWidth="3"
              />
            </g>
            {monthly.map((m, i) => {
              const x =
                monthly.length > 1 ? (540 / (monthly.length - 1)) * i : 0;
              return (
                <text
                  key={m.label}
                  x={x}
                  y={246}
                  textAnchor="middle"
                  style={{ fill: chartPalette.neutral, fontSize: 10 }}
                >
                  {m.label}
                </text>
              );
            })}
          </svg>
        </div>
      </article>

      <article className="card xl:col-span-4">
        <div className="mb-3">
          <h3 className="section-title">Struktura troskova</h3>
          <p className="section-subtitle">
            Top kategorije po udjelu u ukupnoj potrosnji.
          </p>
        </div>
        <div className="space-y-3">
          {categorySorted.map((c, index) => (
            <div key={c.name}>
              <div className="mb-1 flex items-center justify-between text-sm">
                <span className="font-medium text-slate-700">{c.name}</span>
                <span className="text-slate-500">
                  {fmtCurrency(c.value)} (
                  {((c.value / totalCategory) * 100).toFixed(1)}%)
                </span>
              </div>
              <div
                className="h-2 rounded-full"
                style={{ backgroundColor: "#eef2f6" }}
              >
                <div
                  className="h-2 rounded-full"
                  style={{
                    backgroundColor:
                      chartPalette.category[index] ?? chartPalette.revenue,
                    width: `${(c.value / totalCategory) * 100}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </article>

      <article className="card xl:col-span-7">
        <div className="mb-3">
          <h3 className="section-title">Profit po projektu</h3>
          <p className="section-subtitle">
            Najprofitabilniji projekti u trenutnom datasetu.
          </p>
        </div>
        <div className="space-y-3">
          {topProjects.map((project) => (
            <div key={project.name}>
              <div className="mb-1 flex items-center justify-between text-sm">
                <span className="font-medium text-slate-700">
                  {project.name}
                </span>
                <span
                  style={{
                    color:
                      project.profit >= 0
                        ? chartPalette.profit
                        : chartPalette.loss,
                  }}
                >
                  {fmtCurrency(project.profit)}
                </span>
              </div>
              <div
                className="h-2 rounded-full"
                style={{ backgroundColor: "#eef2f6" }}
              >
                <div
                  className="h-2 rounded-full"
                  style={{
                    backgroundColor:
                      project.profit >= 0
                        ? chartPalette.profit
                        : chartPalette.loss,
                    width: `${(Math.abs(project.profit) / topProjectAbs) * 100}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </article>

      <article className="card xl:col-span-5">
        <div className="mb-3">
          <h3 className="section-title">Dnevni troskovi (14 dana)</h3>
          <p className="section-subtitle">
            Brzi signal potrošnje kroz zadnje dvije sedmice.
          </p>
        </div>
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white/70 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
              Ukupno
            </p>
            <p className="mt-1 text-base font-semibold text-slate-900">
              {fmtCurrency(totalDaily)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white/70 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
              Prosjek
            </p>
            <p className="mt-1 text-base font-semibold text-slate-900">
              {fmtCurrency(averageDaily)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white/70 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
              Peak dan
            </p>
            <p className="mt-1 text-base font-semibold text-slate-900">
              {dailyPeak
                ? `${dailyPeak.label} · ${fmtCurrency(dailyPeak.value)}`
                : "-"}
            </p>
          </div>
        </div>
        <div className="w-full overflow-hidden rounded-xl border border-slate-200 bg-white/70 p-3 sm:p-4">
          <svg
            viewBox={`0 0 ${dailyChartWidth} ${dailyChartHeight}`}
            className="h-[220px] w-full sm:h-[250px]"
            role="img"
            aria-label="Stupčasti dijagram dnevnih troškova za zadnjih 14 dana"
          >
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y =
                dailyChartTop + dailyPlotHeight - dailyPlotHeight * ratio;
              return (
                <line
                  key={`daily-grid-${ratio}`}
                  x1={0}
                  y1={y}
                  x2={dailyChartWidth}
                  y2={y}
                  stroke={chartPalette.neutralSoft}
                  strokeWidth="1"
                />
              );
            })}

            {dailyExpenses.map((day, index) => {
              const valueRatio = maxDaily > 0 ? day.value / maxDaily : 0;
              const barHeight =
                day.value > 0 ? Math.max(10, valueRatio * dailyPlotHeight) : 6;
              const x = index * dailyStep + (dailyStep - dailyBarWidth) / 2;
              const y = dailyChartTop + dailyPlotHeight - barHeight;
              const label = dailyLabels[index];

              return (
                <g key={day.label}>
                  <rect
                    x={x}
                    y={y}
                    width={dailyBarWidth}
                    height={barHeight}
                    rx={Math.min(8, dailyBarWidth / 2)}
                    fill={chartPalette.revenue}
                    opacity={day.value > 0 ? 0.9 : 0.26}
                  >
                    <title>{`${day.label}: ${fmtCurrency(day.value)}`}</title>
                  </rect>
                  <text
                    x={x + dailyBarWidth / 2}
                    y={dailyChartHeight - 24}
                    textAnchor="middle"
                    style={{
                      fill: chartPalette.neutral,
                      fontSize: 10,
                      fontWeight: 600,
                    }}
                  >
                    {label.day}
                  </text>
                  {label.month ? (
                    <text
                      x={x + dailyBarWidth / 2}
                      y={dailyChartHeight - 10}
                      textAnchor="middle"
                      style={{
                        fill: chartPalette.neutral,
                        fontSize: 8,
                      }}
                    >
                      {label.month}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        </div>
      </article>
    </section>
  );
}
