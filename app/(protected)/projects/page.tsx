import { loadCostedWorkLogs } from "@/lib/worker-settlement-server";
import Link from "next/link";
import {
  createProject,
  deleteProject,
  setProjectArchived,
  toggleProjectFavorite,
  toggleProjectReverseCharge,
  updateProject
} from "@/app/actions";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { QuickAddPanel } from "@/components/quick-add-panel";
import { SavedViews } from "@/components/saved-views";
import { StatusBadge } from "@/components/status-badge";
import { ProjectMarginSimulator } from "@/components/project-margin-simulator";
import { getPublicAppSettings } from "@/lib/app-settings";
import { getCurrentRole, requireUser } from "@/lib/auth";
import { formatDateHR } from "@/lib/date-format";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils/money";
import { WorkerMultiSelect } from "@/components/worker-multiselect";
import { term } from "@/lib/ui-glossary";

type ProjectsSearchParams = {
  view?: string;
  q?: string;
  new?: string;
};

export default async function ProjectsPage(
  props: {
    searchParams?: Promise<ProjectsSearchParams>;
  }
) {
  const searchParams = await props.searchParams;
  const user = await requireUser();
  const role = await getCurrentRole();
  const settings = await getPublicAppSettings();
  const supabase = await createClient();
  const viewModeRaw = String(searchParams?.view ?? "all");
  const viewMode =
    viewModeRaw === "favorites" || viewModeRaw === "active" || viewModeRaw === "archived"
      ? viewModeRaw
      : "all";
  const favoritesOnly = viewMode === "favorites";
  const queryRaw = String(searchParams?.q ?? "").trim();
  const queryText = queryRaw.toLowerCase();

  const [
    { data: projects },
    { data: workers },
    { data: projectWorkers },
    { data: expenses },
    { data: income },
    { data: workLogs },
    { data: favorites },
    { data: activityLogs }
  ] =
    await Promise.all([
    supabase
      .from("projects")
      .select("id, name, client, start_date, status, contract_value")
      .order("created_at", { ascending: false }),
    supabase
      .from("workers")
      .select("id, name")
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase.from("project_workers").select("project_id, worker_id"),
    supabase.from("expenses").select("project_id, amount").eq("scope", "project").is("deleted_at", null),
    supabase.from("income").select("project_id, amount").is("deleted_at", null),
    loadCostedWorkLogs(supabase),
    supabase.from("project_favorites").select("project_id").eq("user_id", user.id),
    supabase.from("audit_logs").select("id, entity, entity_id, action, payload, created_at").order("created_at", { ascending: false }).limit(120)
  ]);

  const expenseByProject = new Map<string, number>();
  for (const item of expenses ?? []) {
    const prev = expenseByProject.get(item.project_id) ?? 0;
    expenseByProject.set(item.project_id, prev + Number(item.amount ?? 0));
  }

  const incomeByProject = new Map<string, number>();
  for (const item of income ?? []) {
    const prev = incomeByProject.get(item.project_id) ?? 0;
    incomeByProject.set(item.project_id, prev + Number(item.amount ?? 0));
  }


  const laborByProject = new Map<string, number>();
  for (const item of workLogs ?? []) {
    const prev = laborByProject.get(item.project_id) ?? 0;
    laborByProject.set(item.project_id, prev + Number(item.earned_amount ?? 0));
  }

  const workerIdsByProject = new Map<string, string[]>();
  for (const link of projectWorkers ?? []) {
    const prev = workerIdsByProject.get(link.project_id) ?? [];
    workerIdsByProject.set(link.project_id, [...prev, link.worker_id]);
  }

  const favoriteSet = new Set((favorites ?? []).map((row) => row.project_id));

  const projectActivity = new Map<
    string,
    Array<{ id: string; action: string; entity: string; created_at: string }>
  >();
  for (const log of activityLogs ?? []) {
    const payloadProjectId = (log.payload as { project_id?: string } | null)?.project_id ?? null;
    const resolvedProjectId = log.entity === "project" ? log.entity_id : payloadProjectId;
    if (!resolvedProjectId) continue;
    const prev = projectActivity.get(resolvedProjectId) ?? [];
    if (prev.length >= 6) continue;
    projectActivity.set(resolvedProjectId, [
      ...prev,
      {
        id: log.id,
        action: log.action,
        entity: log.entity,
        created_at: log.created_at
      }
    ]);
  }

  const projectRows = (projects ?? []).map((project) => {
    const projectExpense = expenseByProject.get(project.id) ?? 0;
    const projectIncome = incomeByProject.get(project.id) ?? 0;
    const projectLabor = laborByProject.get(project.id) ?? 0;
    const profit = projectIncome - projectExpense - projectLabor;
    const plan = Number(project.contract_value ?? 0);
    const budgetUsagePct = plan > 0 ? ((projectExpense + projectLabor) / plan) * 100 : 0;
    const collectionPct = plan > 0 ? (projectIncome / plan) * 100 : 0;
    const marginPct = projectIncome > 0 ? (profit / projectIncome) * 100 : 0;
    const scoreRaw = 50 + marginPct * 0.4 + collectionPct * 0.25 - Math.max(0, budgetUsagePct - 100) * 0.6;
    const healthScore = Math.max(0, Math.min(100, Math.round(scoreRaw)));
    return { project, projectExpense, projectIncome, projectLabor, profit, plan, healthScore };
  });
  const filteredProjectRows = projectRows.filter((row) => {
    if (favoritesOnly && !favoriteSet.has(row.project.id)) return false;
    if (viewMode === "active" && row.project.status !== "aktivan") return false;
    if (viewMode === "archived" && row.project.status !== "arhiviran") return false;
    if (!queryText) return true;
    const hay = `${row.project.name} ${row.project.client ?? ""}`.toLowerCase();
    return hay.includes(queryText);
  });
  const totalProjectProfit = projectRows.reduce((acc, row) => acc + row.profit, 0);
  const activeCount = projectRows.filter((row) => row.project.status === "aktivan").length;
  const archivedCount = projectRows.filter((row) => row.project.status === "arhiviran").length;
  const money = (value: number, fractionDigits = 2) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits
    });

  return (
    <section className="space-y-5">
      <PageHeader
        title="Projects"
        description=""
        tabs={[
          { href: "#overview", label: "Overview" },
          { href: "#quick-add", label: "Add quickly" },
          { href: "#list", label: "List" },
          { href: "#activity", label: "Activity" }
        ]}
        actions={
          <>
            <Link href="#quick-add" className="button">New project
            </Link>
            <Link href="/dashboard" className="button secondary">Dashboard
            </Link>
          </>
        }
      />

      <div className="stat-grid">
        <article className="stat-card">
          <p className="stat-label">Total projects</p>
          <p className="stat-value">{projectRows.length}</p>
          <p className="stat-meta">Active and completed projects</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Active projects</p>
          <p className="stat-value">{activeCount}</p>
          <p className="stat-meta">Currently operational</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Total profit</p>
          <p className="stat-value">{money(totalProjectProfit, 0)}</p>
          <p className="stat-meta">Includes labor costs</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Archived projects</p>
          <p className="stat-value">{archivedCount}</p>
          <p className="stat-meta">Separated from the daily operational review</p>
        </article>
      </div>

      {(role === "admin" || role === "voditelj") && settings.feature_toggles.margin_simulator ? (
        <ProjectMarginSimulator
          projects={projectRows.map(({ project, projectIncome, projectExpense, projectLabor }) => ({
            id: project.id,
            name: project.name,
            revenue: projectIncome,
            expense: projectExpense,
            labor: projectLabor
          }))}
        />
      ) : null}

      {role === "admin" || role === "voditelj" ? (
        <section id="quick-add">
          <QuickAddPanel
            title="New project"
            subtitle="Quick-add form for basic opening of the project without cluttering it with advanced options."
            defaultOpen={
              searchParams?.new === "1" ||
              (viewMode === "all" && filteredProjectRows.length === 0)
            }
          >
            <form action={createProject} className="form-shell !border-0 !bg-transparent !p-0 !shadow-none">
              <div className="form-grid">
                <label className="field">
                  <span>Name of the project</span>
                  <input name="name" required placeholder="eg Roof renovation - Sesvete" />
                  <p className="field-hint">Mandatory. Use a name that people actually search for.</p>
                </label>
                <label className="field">
                  <span>Start date</span>
                  <input name="start_date" type="date" required />
                  <p className="field-hint">Mandatory. Use the planned start if the work has not yet started.</p>
                </label>
              </div>

              <details className="details-shell">
                <summary>Advanced fields and team</summary>
                <div className="mt-4 space-y-4">
                  <div className="form-grid">
                    <label className="field">
                      <span>Client</span>
                      <input name="client" placeholder="e.g. Northline Development" />
                      <p className="field-hint">Optional, but helps with later filtering and reports.</p>
                    </label>
                    <label className="field">
                      <span>Status</span>
                      <select name="status" defaultValue="aktivan">
                        <option value="aktivan">Active</option>
                        <option value="zavrsen">Completed</option>
                        <option value="arhiviran">archived</option>
                      </select>
                    </label>
                    <label className="field md:col-span-2">
                      <span>Contracted value ({settings.default_currency})</span>
                      <input
                        name="contract_value"
                        type="number"
                        step="0.01"
                        min="0"
                        defaultValue="0"
                        placeholder="0.00"
                      />
                      <p className="field-hint">If you do not have the final amount yet, leave `0` and top up later.</p>
                    </label>
                    <label className="field md:col-span-2">
                      <span>VAT reverse charge</span>
                      <span className="inline-flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
                        <input name="reverse_charge" type="checkbox" className="h-4 w-4 accent-accent-600" />
                        <span>Progress certificates, List of items and invoices without VAT for this project</span>
                      </span>
                    </label>
                  </div>

                  <div>
                    <p className="page-focus-title">The project team</p>
                    <p className="field-hint mb-3">Assign only people who actually start the project right away.</p>
                    <WorkerMultiSelect workers={workers ?? []} />
                  </div>
                </div>
              </details>

              <div className="pt-1">
                <button type="submit">{term("save")}project</button>
              </div>
            </form>
          </QuickAddPanel>
        </section>
      ) : (
        <article className="card">
          <p className="small">Project creation is available only to the admin user.</p>
        </article>
      )}

      <SavedViews scope="projects" />

      <FilterBar title="Project filter" subtitle="Narrow the list before opening details or editing.">
        <form method="get" className="form-grid">
          <label className="field">
            <span>Search</span>
            <input name="q" placeholder="Search project..." defaultValue={queryRaw} />
          </label>
          <label className="field">
            <span>View</span>
            <select name="view" defaultValue={viewMode}>
              <option value="all">All projects</option>
              <option value="active">Only active</option>
              <option value="archived">Archived only</option>
              <option value="favorites">Only favorites</option>
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" className="secondary">
              Filter
            </button>
            <a href="/projects" className="button secondary">
              Reset
            </a>
          </div>
        </form>
      </FilterBar>

      <article id="list" className="card">
        <div className="mb-4 row-between">
          <div>
            <h3 className="section-title">Project list</h3>
            <p className="section-subtitle">Financial overview, health score and quick actions without going to multiple screens.
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Fav</th>
                <th>Name</th>
                <th>Client</th>
                <th>Start date</th>
                <th>Status</th>
                <th className="text-right">Health</th>
                <th className="text-right">Contract value</th>
                <th>VAT</th>
                <th className="text-right">Cost</th>
                <th className="text-right">Income</th>
                <th className="text-right">Cost of labor</th>
                <th className="text-right">Profit</th>
                {role === "admin" || role === "voditelj" ? <th>Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {filteredProjectRows.map(({ project, projectExpense, projectIncome, projectLabor, profit, plan, healthScore }) => {
                const reverseCharge = settings.reverse_charge_project_ids.includes(project.id);
                return (
                  <tr key={project.id}>
                    <td>
                      <form action={toggleProjectFavorite}>
                        <input type="hidden" name="project_id" value={project.id} />
                        <button type="submit" className="secondary !px-2 !py-1" title={favoriteSet.has(project.id) ? "Remove from favorites" : "Add to favorites"}>
                          {favoriteSet.has(project.id) ? "★" : "☆"}
                        </button>
                      </form>
                    </td>
                    <td>
                      <Link
                        href={`/projects/${project.id}/overview`}
                        className="project-name-link"
                      >
                        {project.name}
                      </Link>
                    </td>
                    <td>{project.client || "-"}</td>
                    <td>{formatDateHR(project.start_date)}</td>
                    <td>
                      <StatusBadge status={project.status} />
                    </td>
                    <td className="num">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          healthScore >= 75
                            ? "bg-emerald-100 text-emerald-700"
                            : healthScore >= 55
                            ? "bg-amber-100 text-amber-700"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {healthScore}
                      </span>
                    </td>
                    <td className="num">{money(plan, 2)}</td>
                    <td>
                      {role === "admin" || role === "voditelj" ? (
                        <form action={toggleProjectReverseCharge} className="inline-flex items-center gap-2">
                          <input type="hidden" name="project_id" value={project.id} />
                          <input type="hidden" name="enabled" value={reverseCharge ? "false" : "true"} />
                          <button
                            type="submit"
                            role="switch"
                            aria-checked={reverseCharge}
                            aria-label={` ${reverseCharge ? "Turn it off" : "Turn it on"} VAT reverse charge for ${project.name}`}
                            title={
                              reverseCharge
                                ? "Exclude transfer of tax liability and return VAT 25%"
                                : "Include transfer of tax liability and remove VAT"
                            }
                            className={`project-tax-switch ${reverseCharge ? "is-active" : ""}`}
                          >
                            <span
                              aria-hidden="true"
                              className="project-tax-switch__thumb"
                            />
                          </button>
                          <span
                            className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${
                              reverseCharge
                                ? "bg-sky-100 text-sky-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {reverseCharge ? "VAT reverse charge" : "VAT 25%"}
                          </span>
                        </form>
                      ) : reverseCharge ? (
                        <span className="rounded-full bg-sky-100 px-2.5 py-1 text-xs font-semibold text-sky-700">
                          VAT reverse charge
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                          VAT 25%
                        </span>
                      )}
                    </td>
                    <td className="num">{money(projectExpense, 2)}</td>
                    <td className="num">{money(projectIncome, 2)}</td>
                    <td className="num">{money(projectLabor, 2)}</td>
                    <td className="num">{money(profit, 2)}</td>
                    {role === "admin" || role === "voditelj" ? (
                      <td>
                        <details className="details-shell">
                          <summary>More</summary>
                          <div className="mt-2">
                            <div className="row">
                              <Link
                                href={`/projects/${project.id}/overview`}
                                className="button"
                              >Open overview
                              </Link>
                              <Link href={`/cost-sheets?projectId=${project.id}`} className="button secondary">Bills of quantities
                              </Link>
                              <Link href={`/situations?projectId=${project.id}`} className="button secondary">Progress certificates
                              </Link>
                              {settings.feature_toggles.project_timeline ? (
                                <Link href={`/projects/${project.id}/timeline`} className="button secondary">
                                  Timeline
                                </Link>
                              ) : null}
                              <Link href={`/change-orders`} className="button secondary">Change orders
                              </Link>
                            </div>
                          </div>
                          <form action={updateProject} className="mt-3 grid gap-2">
                            <input type="hidden" name="id" value={project.id} />
                            <input type="hidden" name="update_workers" value="1" />
                            <label className="field">
                              <span>Name</span>
                              <input name="name" defaultValue={project.name} required />
                            </label>
                            <label className="field">
                              <span>Client</span>
                              <input name="client" defaultValue={project.client ?? ""} />
                            </label>
                            <label className="field">
                              <span>Start date</span>
                              <input name="start_date" type="date" defaultValue={project.start_date} required />
                            </label>
                            <label className="field">
                              <span>Status</span>
                              <select name="status" defaultValue={project.status}>
                                <option value="aktivan">Active</option>
                                <option value="zavrsen">Completed</option>
                                <option value="arhiviran">archived</option>
                              </select>
                            </label>
                            <label className="field">
                              <span>Contracted value ({settings.default_currency})</span>
                              <input
                                name="contract_value"
                                type="number"
                                step="0.01"
                                min="0"
                                defaultValue={Number(project.contract_value ?? 0)}
                              />
                            </label>
                            <label className="field">
                              <span>VAT reverse charge</span>
                              <span className="inline-flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                                <input
                                  name="reverse_charge"
                                  type="checkbox"
                                  className="h-4 w-4 accent-accent-600"
                                  defaultChecked={reverseCharge}
                                />
                                <span>Progress certificates, List of items and invoices without VAT</span>
                              </span>
                            </label>
                            <div className="field">
                              <span>Assigned workers</span>
                              <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
                                {(workers ?? []).map((worker) => {
                                  const checked = (workerIdsByProject.get(project.id) ?? []).includes(worker.id);
                                  return (
                                    <label
                                      key={`${project.id}-${worker.id}`}
                                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                                    >
                                      <input
                                        type="checkbox"
                                        className="h-3.5 w-3.5 accent-accent-600"
                                        name="worker_ids"
                                        value={worker.id}
                                        defaultChecked={checked}
                                      />
                                      <span>{worker.name}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                            <button type="submit">{term("saveChanges")}</button>
                          </form>
                          <form action={deleteProject} className="action-stack">
                            <input type="hidden" name="id" value={project.id} />
                            <button className="secondary" type="submit">Delete the project
                            </button>
                          </form>
                          <form action={setProjectArchived} className="action-stack">
                            <input type="hidden" name="id" value={project.id} />
                            <input
                              type="hidden"
                              name="archived"
                              value={project.status === "arhiviran" ? "0" : "1"}
                            />
                            <button className="secondary" type="submit">
                              {project.status === "arhiviran" ? "Restore from archive" : "Archive the project"}
                            </button>
                          </form>
                        </details>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
              {filteredProjectRows.length === 0 ? <EmptyTableStateRow colSpan={role === "admin" || role === "voditelj" ? 13 : 12} /> : null}
            </tbody>
          </table>
        </div>
      </article>

      <article id="activity" className="card">
        <div className="mb-3">
          <h3 className="section-title">Activity feed by project</h3>
          <p className="section-subtitle">The last changes from the audit log, grouped by project.</p>
        </div>
        <div className="space-y-2">
          {filteredProjectRows.map(({ project }) => {
            const logs = projectActivity.get(project.id) ?? [];
            if (logs.length === 0) return null;
            return (
              <details key={`logs-${project.id}`} className="rounded-xl border border-slate-200 bg-white p-3">
                <summary className="cursor-pointer text-sm font-semibold text-slate-800">
                  {project.name} ({logs.length})
                </summary>
                <ul className="mt-2 space-y-1">
                  {logs.map((log) => (
                    <li key={log.id} className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 text-sm text-slate-700">
                      {formatDateHR(log.created_at)} | {log.entity} | {log.action}
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
          {filteredProjectRows.every((row) => (projectActivity.get(row.project.id) ?? []).length === 0) ? (
            <p className="small">There are no recent activities for the displayed projects.</p>
          ) : null}
        </div>
      </article>
    </section>
  );
}
