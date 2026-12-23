"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { formatDateHR } from "@/lib/date-format";

type Props = {
  from: string | null;
  to: string | null;
};

function toDate(value: string) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function toISO(date: Date) {
  return date.toISOString().slice(0, 10);
}

function startOfWeekMonday(date: Date) {
  const d = new Date(date);
  const day = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - day);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function dayLabel(date: Date) {
  return date.toLocaleDateString("hr-HR", { day: "2-digit" });
}

function monthLabel(date: Date) {
  return date.toLocaleDateString("hr-HR", { month: "long", year: "numeric" });
}

function weekdays() {
  const base = startOfWeekMonday(new Date());
  return Array.from({ length: 7 }).map((_, i) =>
    addDays(base, i).toLocaleDateString("hr-HR", { weekday: "short" })
  );
}

export function DateRangePicker({ from, to }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<Date | null>(from ? toDate(from) : null);
  const [end, setEnd] = useState<Date | null>(to ? toDate(to) : null);
  const [hover, setHover] = useState<Date | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const weeks = useMemo(() => {
    const endAnchor = new Date();
    endAnchor.setHours(0, 0, 0, 0);
    const startAnchor = addDays(endAnchor, -420);
    let cursor = startOfWeekMonday(startAnchor);
    const list: Date[][] = [];
    while (cursor <= addDays(endAnchor, 7)) {
      const week = Array.from({ length: 7 }).map((_, i) => addDays(cursor, i));
      list.push(week);
      cursor = addDays(cursor, 7);
    }
    return list;
  }, []);

  useEffect(() => {
    if (!open || !scrollerRef.current) return;
    const node = scrollerRef.current;
    node.scrollTop = node.scrollHeight;
  }, [open]);

  const displayRange = useMemo(() => {
    if (start && end) {
      return start <= end ? [start, end] : [end, start];
    }
    if (start && hover) {
      return start <= hover ? [start, hover] : [hover, start];
    }
    return null;
  }, [start, end, hover]);

  function pickDay(day: Date) {
    if (!start || (start && end)) {
      setStart(day);
      setEnd(null);
      return;
    }
    if (day < start) {
      setEnd(start);
      setStart(day);
      return;
    }
    setEnd(day);
  }

  function apply() {
    if (!start || !end) return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete("period");
    params.set("from", toISO(start <= end ? start : end));
    params.set("to", toISO(start <= end ? end : start));
    router.push(`${pathname}?${params.toString()}`);
    setOpen(false);
  }

  function setPreset(days: number) {
    const endDate = new Date();
    endDate.setHours(0, 0, 0, 0);
    const startDate = addDays(endDate, -(days - 1));
    setStart(startDate);
    setEnd(endDate);
  }

  function reset() {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("from");
    params.delete("to");
    params.set("period", "90d");
    router.push(`${pathname}?${params.toString()}`);
    setOpen(false);
  }

  return (
    <>
      <button type="button" className="secondary" onClick={() => setOpen(true)}>
        {from && to ? `Raspon: ${formatDateHR(from)} - ${formatDateHR(to)}` : "Odaberi raspon datuma"}
      </button>

      {open ? (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label="Odabir raspona datuma">
          <button type="button" className="lightbox-backdrop" onClick={() => setOpen(false)} aria-label="Zatvori" />
          <div className="lightbox-content card max-w-3xl">
            <div className="space-y-3">
              <div className="row-between">
                <div>
                  <h4 className="section-title">Odaberi raspon datuma</h4>
                  <p className="section-subtitle">
                    Klikni prvi datum, zatim drugi. Prevuci miš za pregled raspona.
                  </p>
                </div>
                <div className="row">
                  <button type="button" className="secondary" onClick={() => setOpen(false)}>
                    Zatvori
                  </button>
                </div>
              </div>

              <div className="row">
                <button type="button" className="secondary" onClick={() => setPreset(30)}>
                  30d
                </button>
                <button type="button" className="secondary" onClick={() => setPreset(90)}>
                  90d
                </button>
                <button type="button" className="secondary" onClick={() => setPreset(180)}>
                  180d
                </button>
                <button type="button" className="secondary" onClick={() => setPreset(365)}>
                  12m
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
                Trenutni mjesec:{" "}
                <span className="font-semibold text-slate-800">{monthLabel(new Date())}</span>
              </div>

              <div className="rounded-xl border border-slate-200">
                <div className="grid grid-cols-7 gap-0 border-b border-slate-200 bg-white px-2 py-2">
                  {weekdays().map((day) => (
                    <div key={day} className="text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {day}
                    </div>
                  ))}
                </div>

                <div ref={scrollerRef} className="max-h-[420px] overflow-y-auto p-2">
                  <div className="space-y-1">
                    {weeks.map((week, weekIndex) => {
                      const monthName = monthLabel(week[0]);
                      const prevMonth = weekIndex > 0 ? monthLabel(weeks[weekIndex - 1][0]) : "";
                      return (
                        <div key={week[0].toISOString()}>
                          {monthName !== prevMonth ? (
                            <div className="mb-1 mt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                              {monthName}
                            </div>
                          ) : null}
                          <div className="grid grid-cols-7 gap-1">
                            {week.map((day) => {
                              const iso = toISO(day);
                              const inRange =
                                displayRange !== null && day >= displayRange[0] && day <= displayRange[1];
                              const isStart = start && iso === toISO(start);
                              const isEnd = end && iso === toISO(end);
                              return (
                                <button
                                  key={iso}
                                  type="button"
                                  className={`h-9 rounded-lg text-sm transition ${
                                    isStart || isEnd
                                      ? "bg-accent-600 font-semibold text-white ring-2 ring-accent-300"
                                      : inRange
                                      ? "bg-accent-100 text-accent-800"
                                      : "bg-white text-slate-700 hover:bg-slate-100"
                                  }`}
                                  onMouseEnter={() => setHover(day)}
                                  onClick={() => pickDay(day)}
                                >
                                  {dayLabel(day)}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="row-between">
                <div className="small">
                  {start ? `Od: ${formatDateHR(toISO(start))}` : "Od: -"} |{" "}
                  {end ? `Do: ${formatDateHR(toISO(end))}` : "Do: -"}
                </div>
                <div className="row">
                  <button type="button" className="secondary" onClick={reset}>
                    Reset
                  </button>
                  <button type="button" onClick={apply} disabled={!start || !end}>
                    Primijeni raspon
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
