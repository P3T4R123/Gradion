"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatWorkDuration, getWorkDuration, normalizeWorkTime } from "@/lib/work-time";

type TimeRange = { start: string; end: string };
const DEFAULT_RANGE: TimeRange = { start: "07:00", end: "15:00" };
const pad = (value: number) => String(value).padStart(2, "0");
const ROW_HEIGHT = 48;

function ClockIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function WheelColumn({ label, value, count, onChange }: {
  label: string; value: number; count: number; onChange: (value: number) => void;
}) {
  const wheelRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const wheel = wheelRef.current;
    if (wheel && Math.abs(wheel.scrollTop - value * ROW_HEIGHT) > 1) {
      wheel.scrollTop = value * ROW_HEIGHT;
    }
  }, [value]);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  function select(next: number) {
    clearTimeout(timerRef.current);
    const clamped = Math.max(0, Math.min(count - 1, next));
    wheelRef.current?.scrollTo({ top: clamped * ROW_HEIGHT, behavior: "instant" });
    onChangeRef.current(clamped);
  }

  return (
    <div className="work-time-wheel-column">
      <span className="work-time-wheel-label">{label}</span>
      <div className="work-time-wheel-frame">
        <div className="work-time-wheel-selection" aria-hidden="true" />
        <div
          ref={wheelRef}
          className="work-time-wheel"
          role="spinbutton"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={count - 1}
          aria-valuenow={value}
          aria-valuetext={pad(value)}
          onKeyDown={(event) => {
            const next = { ArrowUp: value - 1, ArrowDown: value + 1, PageUp: value - 5, PageDown: value + 5, Home: 0, End: count - 1 }[event.key];
            if (next !== undefined) { event.preventDefault(); select(next); }
          }}
          onScroll={() => {
            clearTimeout(timerRef.current);
            timerRef.current = setTimeout(() => {
              const wheel = wheelRef.current;
              if (wheel) onChangeRef.current(Math.max(0, Math.min(count - 1, Math.round(wheel.scrollTop / ROW_HEIGHT))));
            }, 120);
          }}
        >
          {Array.from({ length: count }, (_, index) => (
            <div key={index} className={`work-time-wheel-value${index === value ? " is-selected" : ""}`} aria-hidden="true" onClick={() => select(index)}>
              {pad(index)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function TimePicker({ initialRange, initialTarget, onConfirm, onClose }: {
  initialRange: TimeRange; initialTarget: "start" | "end";
  onConfirm: (range: TimeRange) => void; onClose: () => void;
}) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [range, setRange] = useState(initialRange);
  const [target, setTarget] = useState(initialTarget);
  const [manual, setManual] = useState(false);
  const duration = getWorkDuration(range.start, range.end);
  const time = range[target];
  const hour = Number(time.slice(0, 2));
  const minute = Number(time.slice(3));

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    dialog?.showModal();
    document.body.style.overflow = "hidden";
    return () => { dialog?.close(); document.body.style.overflow = previousOverflow; previousFocus?.focus(); };
  }, []);

  function updateTime(next: string) { setRange((previous) => ({ ...previous, [target]: next })); }

  return createPortal(
    <dialog ref={dialogRef} className="work-time-dialog" aria-labelledby={`${id}-title`} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="work-time-sheet">
        <div className="work-time-sheet-handle" aria-hidden="true" />
        <div className="work-time-sheet-header">
          <div><p className="work-time-eyebrow">WORKING HOURS · 24 H</p><h3 id={`${id}-title`}>Choose a time</h3></div>
          <button type="button" className="work-time-close" aria-label="Close the time picker" onClick={onClose}>×</button>
        </div>
        <div className="work-time-picker-tabs" role="group" aria-label="The time you edit">
          {(["start", "end"] as const).map((part) => (
            <button key={part} type="button" className={`work-time-picker-tab${target === part ? " is-active" : ""}`} aria-pressed={target === part} onClick={() => setTarget(part)}>
              <span>{part === "start" ? "Start of work" : "End of work"}</span><strong>{range[part]}</strong>
            </button>
          ))}
        </div>
        {manual ? (
          <label className="field work-time-manual"><span>{target === "start" ? "Start of work" : "End of work"}</span><input type="time" value={time} step="60" onChange={(event) => { if (normalizeWorkTime(event.target.value)) updateTime(event.target.value); }} /></label>
        ) : (
          <div className="work-time-wheels" key={target}>
            <WheelColumn label="Hour" value={hour} count={24} onChange={(next) => updateTime(`${pad(next)}:${pad(minute)}`)} />
            <span className="work-time-wheel-colon" aria-hidden="true">:</span>
            <WheelColumn label="Minute" value={minute} count={60} onChange={(next) => updateTime(`${pad(hour)}:${pad(next)}`)} />
          </div>
        )}
        <div className="work-time-minute-shortcuts" role="group" aria-label="Quick minute selection">
          {[0, 15, 30, 45].map((next) => <button type="button" key={next} aria-pressed={minute === next} onClick={() => updateTime(`${pad(hour)}:${pad(next)}`)}>{pad(next)}</button>)}
        </div>
        <div className="work-time-sheet-summary" aria-live="polite">
          <ClockIcon /><span>{duration ? formatWorkDuration(duration.minutes) : "The beginning and the end must be different"}</span>
          {duration?.overnight ? <small>End next day</small> : null}
        </div>
        <div className="work-time-sheet-actions">
          <button type="button" className="work-time-keyboard" aria-pressed={manual} onClick={() => setManual((previous) => !previous)}>{manual ? "Return the voter" : "Enter the time"}</button>
          <button type="button" className="work-time-confirm" disabled={!duration} onClick={() => onConfirm(range)}>Confirm time <span aria-hidden="true">✓</span></button>
        </div>
      </div>
    </dialog>, document.body,
  );
}

export function WorkTimeRange({ defaultStart, defaultEnd, defaultHours, optional = false }: {
  defaultStart?: string | null; defaultEnd?: string | null; defaultHours?: number;
  optional?: boolean;
}) {
  const id = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const start = normalizeWorkTime(defaultStart);
  const end = normalizeWorkTime(defaultEnd);
  const [range, setRange] = useState<TimeRange>({ start: start ?? DEFAULT_RANGE.start, end: end ?? DEFAULT_RANGE.end });
  const [hoursOnly, setHoursOnly] = useState(Boolean(defaultHours && (!start || !end)));
  const [hours, setHours] = useState(String(defaultHours ?? 8));
  const [enabled, setEnabled] = useState(!optional);
  const [editing, setEditing] = useState<"start" | "end" | null>(null);
  const duration = getWorkDuration(range.start, range.end);

  useEffect(() => {
    const form = containerRef.current?.closest("form");
    function reset() {
      setRange({ start: start ?? DEFAULT_RANGE.start, end: end ?? DEFAULT_RANGE.end });
      setHoursOnly(Boolean(defaultHours && (!start || !end)));
      setHours(String(defaultHours ?? 8));
      setEnabled(!optional);
      setEditing(null);
    }
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [start, end, defaultHours, optional]);

  return (
    <div className="work-time-range" ref={containerRef}>
      <div className="work-time-range-heading">
        {optional ? <label className="work-time-optional"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /><span id={`${id}-label`}>Change working hours</span></label> : <span id={`${id}-label`}>Working hours</span>}
        {enabled ? <button type="button" className="work-time-mode" onClick={() => setHoursOnly((previous) => !previous)}>{hoursOnly ? "Choose the beginning and the end" : "Total hours only"}</button> : null}
      </div>
      {enabled ? (
        <>
          {hoursOnly ? <label className="field"><span>Total hours</span><input name="hours" type="number" min="0.01" step="0.01" value={hours} onChange={(event) => setHours(event.target.value)} required /><input type="hidden" name="start_time" value="" /><input type="hidden" name="end_time" value="" /></label> : (
            <>
              <div className="work-time-fields" role="group" aria-labelledby={`${id}-label`}>
                {(["start", "end"] as const).map((part) => (
                  <button key={part} type="button" className="work-time-field" aria-haspopup="dialog" aria-label={`${part === "start" ? "Start of work" : "End of work"}: ${range[part]}`} onClick={() => setEditing(part)}>
                    <span className="work-time-field-label"><span className={`work-time-dot${part === "end" ? " is-end" : ""}`} />{part === "start" ? "Start of work" : "End of work"}</span>
                    <span className="work-time-field-value">{range[part]}<ClockIcon /></span>
                  </button>
                ))}
              </div>
              <div className="work-time-total" aria-live="polite"><span>Total work{duration?.overnight ? <small>· End next day</small> : null}</span><strong>{duration ? formatWorkDuration(duration.minutes) : "Choose an ending"}</strong></div>
              <input type="hidden" name="start_time" value={range.start} /><input type="hidden" name="end_time" value={range.end} /><input type="hidden" name="hours" value={duration?.hours ?? ""} />
            </>
          )}
          {editing ? <TimePicker initialRange={range} initialTarget={editing} onClose={() => setEditing(null)} onConfirm={(next) => { setRange(next); setEditing(null); }} /> : null}
        </>
      ) : null}
    </div>
  );
}
