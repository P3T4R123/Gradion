"use client";
import { expenseCategoryLabel, expenseCategoryValue } from "@/lib/expense-category-label";

import { ExpenseMaterialFields, type ExpenseMaterialOption } from "@/components/expense-material-fields";
import { useMoneyFormat } from "@/components/money-format-provider";
import { WorkTimeRange } from "@/components/work-time-range";
import { resolveWorkTime } from "@/lib/work-time";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

type Project = { id: string; name: string };
type Worker = { id: string; name: string };

type QueueItem =
  | {
      id: string;
      type: "expense";
      payload: {
        scope: "project" | "overhead";
        project_id?: string;
        amount: number;
        category: string;
        description: string;
        date: string;
        material_catalog_id?: string;
        material_quantity?: number;
      };
    }
  | {
      id: string;
      type: "work_log_bulk";
      payload: {
        project_id: string;
        worker_ids: string[];
        hours: number;
        start_time?: string;
        end_time?: string;
        date: string;
        note: string;
      };
    };

const QUEUE_KEY = "gbm.quick-entry.queue.v1";
const EXPENSE_DEFAULTS_KEY = "gbm.quick-entry.expense.defaults.v1";
const WORK_LOG_DEFAULTS_KEY = "gbm.quick-entry.work-log.defaults.v1";
const QUICK_CATEGORIES = ["gorivo", "materijal", "najam", "alat", "prijevoz", "ostalo"];

type ExpenseDefaults = {
  scope?: "project" | "overhead";
  project_id?: string;
  category?: string;
  date?: string;
};

type WorkLogDefaults = {
  time_mode?: "range" | "hours";
  project_id?: string;
  hours?: string;
  start_time?: string;
  end_time?: string;
  date?: string;
  note?: string;
  worker_ids?: string[];
};

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function toNum(input: string) {
  const parsed = Number(input.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

function readQueue() {
  if (typeof window === "undefined") return [] as QueueItem[];
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as QueueItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeQueue(items: QueueItem[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
}

function readStoredObject<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeStoredObject(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  localStorage.setItem(key, JSON.stringify(value));
}

export function QuickEntryOffline({
  role,
  projects,
  workers,
  materials,
  today
}: {
  role: string;
  projects: Project[];
  workers: Worker[];
  materials: ExpenseMaterialOption[];
  today: string;
}) {
  const { currency } = useMoneyFormat();
  const canManageHours = role === "admin" || role === "voditelj";
  const expenseFormRef = useRef<HTMLFormElement | null>(null);
  const workLogFormRef = useRef<HTMLFormElement | null>(null);
  const [queueCount, setQueueCount] = useState(0);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [selectedWorkers, setSelectedWorkers] = useState<string[]>([]);
  const [expenseError, setExpenseError] = useState<string | null>(null);
  const [workLogError, setWorkLogError] = useState<string | null>(null);
  const [isWorkLogSubmitting, setIsWorkLogSubmitting] = useState(false);
  const [workTimeDefaults, setWorkTimeDefaults] = useState<WorkLogDefaults | null>(null);
  const [workTimeKey, setWorkTimeKey] = useState(0);

  function applyExpenseDefaults(defaults: ExpenseDefaults | null) {
    const form = expenseFormRef.current;
    if (!form) return;
    const scope = defaults?.scope === "overhead" ? "overhead" : "project";
    const projectId = defaults?.project_id ?? "";
    const category = defaults?.category ?? "ostalo";
    const date = defaults?.date ?? today;
    const scopeInput = form.elements.namedItem("scope") as HTMLSelectElement | null;
    const projectInput = form.elements.namedItem("project_id") as HTMLSelectElement | null;
    const categoryInput = form.elements.namedItem("category") as HTMLInputElement | null;
    const dateInput = form.elements.namedItem("date") as HTMLInputElement | null;
    if (scopeInput) scopeInput.value = scope;
    if (projectInput) projectInput.value = projectId;
    if (categoryInput) categoryInput.value = expenseCategoryLabel(category);
    if (dateInput) dateInput.value = date;
  }

  function applyWorkLogDefaults(defaults: WorkLogDefaults | null) {
    const form = workLogFormRef.current;
    if (!form) return;
    const projectInput = form.elements.namedItem("project_id") as HTMLSelectElement | null;
    const dateInput = form.elements.namedItem("date") as HTMLInputElement | null;
    const noteInput = form.elements.namedItem("note") as HTMLInputElement | null;
    if (projectInput) projectInput.value = defaults?.project_id ?? "";
    setWorkTimeDefaults(defaults);
    setWorkTimeKey((previous) => previous + 1);
    if (dateInput) dateInput.value = defaults?.date ?? today;
    if (noteInput) noteInput.value = defaults?.note ?? "";
    setSelectedWorkers(Array.isArray(defaults?.worker_ids) ? defaults!.worker_ids.filter(Boolean) : []);
  }

  async function syncQueue() {
    const queue = readQueue();
    setQueueCount(queue.length);
    if (queue.length === 0) return;
    if (!navigator.onLine) {
      setSyncStatus("Offline - waiting for sync connection.");
      return;
    }

    setIsSyncing(true);
    try {
      const response = await fetch("/api/quick-entry/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: queue })
      });
      const payload = (await response.json().catch(() => ({}))) as {
        processed?: string[];
        failed?: Array<{ id: string; reason: string }>;
      };
      if (!response.ok) {
        throw new Error("Queue sync failed.");
      }
      const processed = new Set(payload.processed ?? []);
      const failed = payload.failed ?? [];
      const nextQueue = queue.filter((item) => !processed.has(item.id));
      writeQueue(nextQueue);
      setQueueCount(nextQueue.length);

      if (failed.length > 0) {
        setSyncStatus(`Sync partial: ${processed.size} successful, ${failed.length} errors.`);
      } else {
        setSyncStatus(`Sync successful: ${processed.size} records.`);
      }
    } catch {
      setSyncStatus("Sync failed, the record remains in the local queue.");
    } finally {
      setIsSyncing(false);
    }
  }

  useEffect(() => {
    setQueueCount(readQueue().length);
    applyExpenseDefaults(readStoredObject<ExpenseDefaults>(EXPENSE_DEFAULTS_KEY));
    applyWorkLogDefaults(readStoredObject<WorkLogDefaults>(WORK_LOG_DEFAULTS_KEY));
    function onOnline() {
      syncQueue();
    }
    window.addEventListener("online", onOnline);
    const timer = window.setInterval(syncQueue, 20_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.clearInterval(timer);
    };
    // syncQueue intentionally excluded to keep interval stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function enqueue(item: QueueItem) {
    const queue = readQueue();
    queue.push(item);
    writeQueue(queue);
    setQueueCount(queue.length);
  }

  async function pushNowOrQueue(item: QueueItem, successMessage: string) {
    if (!navigator.onLine) {
      enqueue(item);
      setSyncStatus("Offline input saved locally.");
      return;
    }
    try {
      const response = await fetch("/api/quick-entry/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: [item] })
      });
      const payload = (await response.json().catch(() => ({}))) as {
        processed?: string[];
      };
      if (!response.ok || !(payload.processed ?? []).includes(item.id)) {
        throw new Error("Sync failed");
      }
      setSyncStatus(successMessage);
      window.dispatchEvent(
        new CustomEvent("gbm:toast", { detail: { message: successMessage } })
      );
    } catch {
      enqueue(item);
      setSyncStatus("The entry has been queued and will be sent automatically.");
    }
  }

  async function handleExpenseSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setExpenseError(null);
    const form = event.currentTarget;
    const fd = new FormData(form);
    const scope = String(fd.get("scope") ?? "project").trim() === "overhead" ? "overhead" : "project";
    const projectId = String(fd.get("project_id") ?? "").trim();
    const amount = toNum(String(fd.get("amount") ?? "0"));
    const materialCatalogId = String(fd.get("material_catalog_id") ?? "").trim();
    const materialQuantity = toNum(String(fd.get("material_quantity") ?? "0"));
    const selectedMaterial = materials.find((material) => material.id === materialCatalogId);
    const materialAmount =
      selectedMaterial && materialQuantity > 0 ? materialQuantity * Number(selectedMaterial.unit_price ?? 0) : 0;
    const resolvedAmount = amount > 0 ? amount : materialAmount;
    const date = String(fd.get("date") ?? "").trim();
    if ((scope === "project" && !projectId) || resolvedAmount <= 0 || !date) {
      setExpenseError("Fill in the project, amount or material with quantity, and date before saving the cost.");
      setSyncStatus("Fill in the required fields for the cost.");
      return;
    }

    writeStoredObject(EXPENSE_DEFAULTS_KEY, {
      scope,
      project_id: scope === "project" ? projectId : "",
      category: expenseCategoryValue(String(fd.get("category") ?? "ostalo").trim()) || "ostalo",
      date
    } satisfies ExpenseDefaults);

    const item: QueueItem = {
      id: makeId(),
      type: "expense",
      payload: {
        scope,
        project_id: scope === "project" ? projectId : undefined,
        amount: resolvedAmount,
        category: expenseCategoryValue(String(fd.get("category") ?? (materialCatalogId ? "materijal" : "ostalo")).trim()) || "ostalo",
        description: String(fd.get("description") ?? "").trim(),
        date,
        material_catalog_id: materialCatalogId || undefined,
        material_quantity: materialQuantity > 0 ? materialQuantity : undefined
      }
    };

    await pushNowOrQueue(item, "The cost is saved.");
    form.reset();
    applyExpenseDefaults(readStoredObject<ExpenseDefaults>(EXPENSE_DEFAULTS_KEY));
  }

  async function handleWorkLogSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManageHours || isWorkLogSubmitting) return;
    setWorkLogError(null);
    const form = event.currentTarget;
    const fd = new FormData(form);
    const projectId = String(fd.get("project_id") ?? "").trim();
    let time: ReturnType<typeof resolveWorkTime>;
    try {
      time = resolveWorkTime({ start_time: fd.get("start_time"), end_time: fd.get("end_time"), hours: fd.get("hours") });
    } catch (error) {
      setWorkLogError(error instanceof Error ? error.message : "Choose working hours.");
      return;
    }
    const { hours } = time;
    const date = String(fd.get("date") ?? "").trim();
    if (!projectId || hours <= 0 || !date || selectedWorkers.length === 0) {
      setWorkLogError("For hours, select the project, date, hours and at least one worker.");
      setSyncStatus("For hours, select the project, date, hours and at least one worker.");
      return;
    }

    writeStoredObject(WORK_LOG_DEFAULTS_KEY, {
      time_mode: time.start_time ? "range" : "hours",
      project_id: projectId,
      hours: String(fd.get("hours") ?? "8"),
      start_time: time.start_time ?? undefined,
      end_time: time.end_time ?? undefined,
      date,
      note: String(fd.get("note") ?? "").trim(),
      worker_ids: selectedWorkers
    } satisfies WorkLogDefaults);

    const item: QueueItem = {
      id: makeId(),
      type: "work_log_bulk",
      payload: {
        project_id: projectId,
        worker_ids: selectedWorkers,
        hours,
        start_time: time.start_time ?? undefined,
        end_time: time.end_time ?? undefined,
        date,
        note: String(fd.get("note") ?? "").trim()
      }
    };

    setIsWorkLogSubmitting(true);
    try {
      await pushNowOrQueue(item, "Working hours have been saved.");
      form.reset();
      applyWorkLogDefaults(readStoredObject<WorkLogDefaults>(WORK_LOG_DEFAULTS_KEY));
    } catch {
      setWorkLogError("Entry not saved. Try again.");
    } finally { setIsWorkLogSubmitting(false); }
  }

  const selectedSet = useMemo(() => new Set(selectedWorkers), [selectedWorkers]);

  return (
    <div className="space-y-4">
      <article id="offline-queue" className="card row-between">
        <div>
          <h3 className="section-title">Offline queue</h3>
          <p className="section-subtitle">Entries are saved locally and automatically synced when the internet is restored.
          </p>
        </div>
        <div className="row">
          <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700">
            Queue: {queueCount}
          </span>
          <button type="button" className="secondary" onClick={syncQueue} disabled={isSyncing}>
            {isSyncing ? "Sync..." : "Sync now"}
          </button>
        </div>
      </article>

      {syncStatus ? <p className="small">{syncStatus}</p> : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <form id="expense-form" ref={expenseFormRef} className="form-shell" onSubmit={handleExpenseSubmit}>
          <div>
            <h3 className="section-title">Quick expense</h3>
            <p className="section-subtitle">It works online and offline, remembers the last project and the last category.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="field col-span-2">
              <span>Expense type</span>
              <select name="scope" defaultValue="project">
                <option value="project">Project expense</option>
                <option value="overhead">Overhead</option>
              </select>
              <p className="field-hint">If it is not related to the project, transfer it to the overhead.</p>
            </label>
            <label className="field col-span-2">
              <span>Project (only for project cost)</span>
              <select name="project_id">
                <option value="">No project</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
              <p className="field-hint">The system remembers the last used project for a faster next input.</p>
            </label>
            <label className="field">
              <span>Amount ({currency})</span>
              <input name="amount" type="number" min="0" step="0.01" />
            </label>
            <label className="field">
              <span>Date</span>
              <input name="date" type="date" defaultValue={today} required />
            </label>
            <label className="field">
              <span>Category</span>
              <input name="category" defaultValue="Other" placeholder="eg fuel" />
            </label>
            <ExpenseMaterialFields materials={materials} currency={currency} />
            <label className="field">
              <span>Description</span>
              <input name="description" placeholder="eg Diesel for a van" />
            </label>
          </div>
          <div className="space-y-2">
            <p className="page-focus-title">Frequent categories</p>
            <div className="row">
              {QUICK_CATEGORIES.map((category) => (
                <button
                  key={category}
                  type="button"
                  className="secondary !px-3 !py-1.5 text-xs"
                  onClick={() => {
                    const input = expenseFormRef.current?.elements.namedItem("category") as HTMLInputElement | null;
                    if (input) input.value = expenseCategoryLabel(category);
                  }}
                >
                  {expenseCategoryLabel(category)}
                </button>
              ))}
            </div>
          </div>
          {expenseError ? <p className="field-inline-error">{expenseError}</p> : null}
          <button type="submit">Save the cost</button>
        </form>

        {canManageHours ? (
          <form id="hours-form" ref={workLogFormRef} className="form-shell" onSubmit={handleWorkLogSubmit}>
            <div>
              <h3 className="section-title">Log hours</h3>
              <p className="section-subtitle">Mass input for multiple workers, online/offline, with last team memory.</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="field col-span-2">
                <span>Project</span>
                <select name="project_id" required>
                  <option value="">Select a project</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
                <p className="field-hint">The project is remembered for the next mass entry of hours.</p>
              </label>
              <label className="field col-span-2">
                <span>Date</span>
                <input name="date" type="date" defaultValue={today} required />
              </label>
              <WorkTimeRange key={workTimeKey} defaultStart={workTimeDefaults?.start_time} defaultEnd={workTimeDefaults?.end_time} defaultHours={workTimeDefaults?.time_mode === "hours" ? toNum(workTimeDefaults.hours ?? "8") : undefined} />
            </div>

            <div className="field">
              <div className="row-between">
                <span>Workers</span>
                <span className="small">Selected: {selectedWorkers.length}</span>
              </div>
              <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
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
                          setSelectedWorkers((prev) => {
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

            <label className="field">
              <span>Remark</span>
              <input name="note" placeholder="eg concreting of foundations" />
            </label>

            {workLogError ? <p className="field-inline-error">{workLogError}</p> : null}
            <button type="submit" disabled={isWorkLogSubmitting}>{isWorkLogSubmitting ? "Saving…" : "Save hours"}</button>
          </form>
        ) : (
          <article className="card">
            <p className="small">Only administrators and managers can log time.</p>
          </article>
        )}
      </div>
    </div>
  );
}
