import {
  bulkEditWorkLogs,
  createBulkWorkLogs,
  createWorkLog,
  deleteWorkLog,
  restoreWorkLog,
  updateWorkLog
} from "@/app/actions";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { SavedViewBar } from "@/components/saved-view-bar";
import { WorkerBulkPicker } from "@/components/worker-bulk-picker";
import { WorkTimeRange } from "@/components/work-time-range";
import { WorkLogForm } from "@/components/work-log-form";
import { getCurrentRole } from "@/lib/auth";
import { formatDateHR } from "@/lib/date-format";
import { createClient } from "@/lib/supabase/server";
import { isWorkLogWorker } from "@/lib/work-log-workers";
import { getWorkDuration } from "@/lib/work-time";

type SearchParams = {
  worker_id?: string;
  project_id?: string;
  from?: string;
  to?: string;
};

type WorkLogRow = {
  id: string;
  worker_id: string;
  project_id: string;
  date: string;
  hours: number | string | null;
  start_time: string | null;
  end_time: string | null;
  note: string | null;
  workers: { name?: string } | null;
  projects: { name?: string } | null;
};

export default async function WorkLogsPage(
  props: {
    searchParams: Promise<SearchParams>;
  }
) {
  const searchParams = await props.searchParams;
  const role = await getCurrentRole();
  const supabase = await createClient();
  const restoreThreshold = new Date(Date.now() - 10_000).toISOString();

  const workerFilter = searchParams.worker_id ?? "";
  const projectFilter = searchParams.project_id ?? "";
  const fromFilter = searchParams.from ?? "";
  const toFilter = searchParams.to ?? "";

  const [{ data: workers }, { data: projects }] = await Promise.all([
    supabase.from("workers").select("id, name, is_active").order("name", { ascending: true }),
    supabase.from("projects").select("id, name").order("name", { ascending: true })
  ]);
  const availableWorkers = (workers ?? []).filter(isWorkLogWorker);

  let query = supabase
    .from("work_logs")
    .select("id, worker_id, project_id, date, hours, start_time, end_time, note, workers(name), projects(name), deleted_at")
    .order("date", { ascending: false })
    .is("deleted_at", null)
    .limit(100);

  if (workerFilter) query = query.eq("worker_id", workerFilter);
  if (projectFilter) query = query.eq("project_id", projectFilter);
  if (fromFilter) query = query.gte("date", fromFilter);
  if (toFilter) query = query.lte("date", toFilter);

  const [{ data: workLogs }, { data: restorableWorkLogs }] = await Promise.all([
    query,
    supabase
      .from("work_logs")
      .select("id, date, hours, workers(name), projects(name), deleted_at")
      .not("deleted_at", "is", null)
      .gte("deleted_at", restoreThreshold)
      .order("deleted_at", { ascending: false })
      .limit(8)
  ]);
  const logs = (workLogs ?? []) as WorkLogRow[];
  const totalHours = logs.reduce((acc, item) => acc + Number(item.hours ?? 0), 0);
  const avgHours = logs.length > 0 ? totalHours / logs.length : 0;
  const uniqueWorkers = new Set(logs.map((item) => item.worker_id)).size;
  const uniqueProjects = new Set(logs.map((item) => item.project_id)).size;
  const groupedByDate = new Map<string, WorkLogRow[]>();
  for (const item of logs) {
    const existing = groupedByDate.get(item.date) ?? [];
    groupedByDate.set(item.date, [...existing, item]);
  }
  const dateGroups = Array.from(groupedByDate.entries()).map(([date, items]) => ({
    date,
    items,
    totalHours: items.reduce((acc, row) => acc + Number(row.hours ?? 0), 0),
    workersCount: new Set(items.map((row) => row.worker_id)).size
  }));

  return (
    <section className="space-y-5">
      <div>
        <h2 className="section-title">Radni sati</h2>
        <p className="section-subtitle">Evidencija angažmana radnika po projektima i datumima.</p>
      </div>
      {restorableWorkLogs && restorableWorkLogs.length > 0 ? (
        <article className="card border-amber-200 bg-amber-50/60">
          <h3 className="section-title text-amber-900">Nedavno obrisani unosi sati</h3>
          <p className="section-subtitle text-amber-700">Vraćanje je moguće unutar 10 sekundi.</p>
          <div className="mt-3 grid gap-2">
            {restorableWorkLogs.map((row) => (
              <form key={row.id} action={restoreWorkLog} className="row-between rounded-xl border border-amber-200 bg-white px-3 py-2">
                <input type="hidden" name="id" value={row.id} />
                <p className="text-sm text-slate-700">
                  {formatDateHR(row.date)} | {(row.workers as { name?: string } | null)?.name ?? "-"} | {(row.projects as { name?: string } | null)?.name ?? "-"} | {Number(row.hours ?? 0).toFixed(2)} h
                </p>
                <button type="submit" className="secondary">
                  Vrati
                </button>
              </form>
            ))}
          </div>
        </article>
      ) : null}
      <div className="stat-grid">
        <article className="stat-card">
          <p className="stat-label">Ukupno sati</p>
          <p className="stat-value">{totalHours.toFixed(1)} h</p>
          <p className="stat-meta">Prema aktivnom filteru</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Prosjecno sati</p>
          <p className="stat-value">{avgHours.toFixed(1)} h</p>
          <p className="stat-meta">Po unosu</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Radnici</p>
          <p className="stat-value">{uniqueWorkers}</p>
          <p className="stat-meta">Sa evidentiranim satima</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Projekti</p>
          <p className="stat-value">{uniqueProjects}</p>
          <p className="stat-meta">U prikazanom periodu</p>
        </article>
      </div>
      <SavedViewBar
        moduleKey="work-logs"
        currentParams={{
          worker_id: workerFilter,
          project_id: projectFilter,
          from: fromFilter,
          to: toFilter
        }}
        presets={[
          {
            label: "Ovaj tjedan",
            params: {
              from: new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10),
              to: new Date().toISOString().slice(0, 10)
            }
          },
          {
            label: "Ovaj mjesec",
            params: {
              from: new Date(new Date().getFullYear(), new Date().getMonth(), 1)
                .toISOString()
                .slice(0, 10),
              to: new Date().toISOString().slice(0, 10)
            }
          },
          { label: "Svi zapisi", params: {} }
        ]}
      />
      {role === "admin" || role === "voditelj" ? (
        <WorkLogForm action={createBulkWorkLogs} className="form-shell" resetOnSuccess>
          <div>
            <h3 className="section-title">Grupni unos sati</h3>
            <p className="section-subtitle">
              Označi radnike i odaberi početak i kraj rada za isti datum i projekt.
            </p>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Datum</span>
              <input name="date" type="date" required />
            </label>
            <label className="field">
              <span>Projekt</span>
              <select name="project_id" required>
                <option value="">Odaberi projekt</option>
                {(projects ?? []).map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>

            <WorkTimeRange />
          </div>

          <WorkerBulkPicker workers={availableWorkers} />

          <label className="field">
            <span>Napomena</span>
            <input name="note" />
          </label>

          <button type="submit">Spremi sate za označene radnike</button>
        </WorkLogForm>
      ) : (
        <article className="card">
          <p className="small">Upravljanje radnim satima je dostupno samo admin korisniku.</p>
        </article>
      )}

      {role === "admin" || role === "voditelj" ? (
        <WorkLogForm action={createWorkLog} className="form-shell" resetOnSuccess>
          <div>
            <h3 className="section-title">Pojedinačni unos</h3>
            <p className="section-subtitle">
              Odaberi početak i kraj rada za jednog radnika.
            </p>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Datum</span>
              <input name="date" type="date" required />
            </label>

            <label className="field">
              <span>Radnik</span>
              <select name="worker_id" required>
                <option value="">Odaberi radnika</option>
                {availableWorkers.map((worker) => (
                  <option key={worker.id} value={worker.id}>
                    {worker.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Projekt</span>
              <select name="project_id" required>
                <option value="">Odaberi projekt</option>
                {(projects ?? []).map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>

            <WorkTimeRange />
          </div>

          <label className="field">
            <span>Napomena</span>
            <input name="note" />
          </label>

          <button type="submit" className="secondary">Spremi pojedinačni unos</button>
        </WorkLogForm>
      ) : null}

      <article className="form-shell">
        <div>
          <h3 className="section-title">Filter</h3>
          <p className="section-subtitle">Brzo filtriranje po radniku, projektu i periodu.</p>
        </div>
        <form className="form-grid" method="get">
          <label className="field">
            <span>Radnik</span>
            <select name="worker_id" defaultValue={workerFilter}>
              <option value="">Svi radnici</option>
              {(workers ?? []).map((worker) => (
                <option key={worker.id} value={worker.id}>
                  {worker.name}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Projekt</span>
            <select name="project_id" defaultValue={projectFilter}>
              <option value="">Svi projekti</option>
              {(projects ?? []).map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Od datuma</span>
            <input name="from" type="date" defaultValue={fromFilter} />
          </label>

          <label className="field">
            <span>Do datuma</span>
            <input name="to" type="date" defaultValue={toFilter} />
          </label>

          <div className="flex items-end gap-2">
            <button type="submit">Primijeni filter</button>
            <a className="button secondary" href="/work-logs">
              Reset
            </a>
          </div>
        </form>
      </article>

      {(role === "admin" || role === "voditelj") ? (
        <WorkLogForm action={bulkEditWorkLogs} className="form-shell">
          <div>
            <h3 className="section-title">Masovno uređivanje satnica</h3>
            <p className="section-subtitle">Promijeni projekt/datum/sate za više unosa po scope filteru.</p>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Scope radnik</span>
              <select name="scope_worker_id">
                <option value="">Svi radnici</option>
                {(workers ?? []).map((worker) => (
                  <option key={`scope-worker-${worker.id}`} value={worker.id}>
                    {worker.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Scope projekt</span>
              <select name="scope_project_id">
                <option value="">Svi projekti</option>
                {(projects ?? []).map((project) => (
                  <option key={`scope-project-${project.id}`} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Od datuma</span>
              <input type="date" name="from" />
            </label>
            <label className="field">
              <span>Do datuma</span>
              <input type="date" name="to" />
            </label>
            <label className="field">
              <span>Novi projekt</span>
              <select name="project_id">
                <option value="">Ne mijenjaj</option>
                {(projects ?? []).map((project) => (
                  <option key={`target-project-${project.id}`} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Novi datum</span>
              <input type="date" name="date" />
            </label>
            <WorkTimeRange optional />
            <label className="field">
              <span>Napomena (override)</span>
              <input name="note" />
            </label>
          </div>
          <button type="submit" className="secondary">
            Primijeni masovno
          </button>
        </WorkLogForm>
      ) : null}

      <article className="card">
        <div className="mb-4">
          <h3 className="section-title">Lista radnih sati po datumu</h3>
          <p className="section-subtitle">Otvori datum i pogledaj unose po radniku.</p>
        </div>
        <div className="space-y-3">
          {dateGroups.map((group, index) => (
            <details key={group.date} className="rounded-xl border border-slate-200 bg-white" open={index === 0}>
              <summary className="cursor-pointer list-none px-4 py-3">
                <div className="row-between">
                  <div>
                    <p className="font-semibold text-slate-900">{formatDateHR(group.date)}</p>
                    <p className="small">
                      {group.items.length} unosa | {group.workersCount} radnika
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    {group.totalHours.toFixed(2)} h
                  </p>
                </div>
              </summary>
              <div className="border-t border-slate-100 p-4">
                <div className="table-wrap">
                  <table className="app-table">
                    <thead>
                      <tr>
                        <th>Radnik</th>
                        <th>Projekt</th>
                        <th>Radno vrijeme</th>
                        <th className="text-right">Sati</th>
                        <th>Napomena</th>
                        {role === "admin" || role === "voditelj" ? <th>Akcije</th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {group.items.map((item) => (
                        <tr key={item.id}>
                          <td className="font-medium text-slate-900">
                            {(item.workers as { name?: string } | null)?.name ?? "-"}
                          </td>
                          <td>{(item.projects as { name?: string } | null)?.name ?? "-"}</td>
                          <td className="whitespace-nowrap">
                            {item.start_time && item.end_time ? (
                              <><span className="tabular-nums">{item.start_time.slice(0, 5)} – {item.end_time.slice(0, 5)}</span>{getWorkDuration(item.start_time, item.end_time)?.overnight ? <span className="ml-1 text-xs text-amber-700">+1 dan</span> : null}</>
                            ) : <span className="text-slate-400">—</span>}
                          </td>
                          <td className="num">{Number(item.hours ?? 0).toFixed(2)}</td>
                          <td>{item.note || "-"}</td>
                          {role === "admin" || role === "voditelj" ? (
                            <td>
                              <details className="details-shell">
                                <summary>Uredi</summary>
                                <WorkLogForm action={updateWorkLog} className="mt-3 grid gap-2">
                                  <input name="id" type="hidden" value={item.id} />
                                  <label className="field">
                                    <span>Datum</span>
                                    <input name="date" type="date" defaultValue={item.date} required />
                                  </label>
                                  <label className="field">
                                    <span>Radnik</span>
                                    <select name="worker_id" defaultValue={item.worker_id} required>
                                      {(workers ?? []).map((worker) => (
                                        <option key={worker.id} value={worker.id}>
                                          {worker.name}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                  <label className="field">
                                    <span>Projekt</span>
                                    <select name="project_id" defaultValue={item.project_id} required>
                                      {(projects ?? []).map((project) => (
                                        <option key={project.id} value={project.id}>
                                          {project.name}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                  <WorkTimeRange defaultStart={item.start_time} defaultEnd={item.end_time} defaultHours={Number(item.hours ?? 0)} />
                                  <label className="field">
                                    <span>Napomena</span>
                                    <input name="note" defaultValue={item.note ?? ""} />
                                  </label>
                                  <button type="submit">Spremi</button>
                                </WorkLogForm>

                                <form action={deleteWorkLog} className="action-stack">
                                  <input name="id" type="hidden" value={item.id} />
                                  <button className="secondary" type="submit">
                                    Obrisi
                                  </button>
                                </form>
                              </details>
                            </td>
                          ) : null}
                        </tr>
                      ))}
                      {group.items.length === 0 ? <EmptyTableStateRow colSpan={role === "admin" || role === "voditelj" ? 6 : 5} /> : null}
                    </tbody>
                  </table>
                </div>
              </div>
            </details>
          ))}
          {dateGroups.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              Nema radnih sati za prikaz po trenutnim filterima.
            </div>
          ) : null}
        </div>
      </article>
    </section>
  );
}
