import {
  createChangeOrder,
  deleteChangeOrder,
  updateChangeOrder
} from "./actions";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { StatusBadge } from "@/components/status-badge";
import { getPublicAppSettings } from "@/lib/app-settings";
import { requireAdmin } from "@/lib/auth";
import { formatDateHR } from "@/lib/date-format";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils/money";

export default async function ChangeOrdersPage() {
  await requireAdmin();
  const settings = await getPublicAppSettings();
  const supabase = await createClient();

  const [{ data: projects }, { data: rows }] = await Promise.all([
    supabase.from("projects").select("id, name").order("name", { ascending: true }),
    supabase
      .from("project_change_orders")
      .select("id, project_id, title, description, amount, status, effective_date, created_at, projects(name)")
      .order("created_at", { ascending: false })
  ]);

  const approvedTotal = (rows ?? [])
    .filter((row) => row.status === "approved")
    .reduce((acc, row) => acc + Number(row.amount ?? 0), 0);
  const money = (value: number) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  return (
    <section className="space-y-5">
      <div>
        <h2 className="section-title">Aneksi ugovora</h2>
        <p className="section-subtitle">Promjene opsega i cijene po projektu.</p>
      </div>

      <div className="stat-grid">
        <article className="stat-card">
          <p className="stat-label">Ukupno aneksa</p>
          <p className="stat-value">{(rows ?? []).length}</p>
          <p className="stat-meta">Svi statusi</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Odobrena vrijednost</p>
          <p className="stat-value">{money(approvedTotal)}</p>
          <p className="stat-meta">Samo approved aneksi</p>
        </article>
      </div>

      <form action={createChangeOrder} className="form-shell">
        <div>
          <h3 className="section-title">Novi aneks</h3>
          <p className="section-subtitle">Dodaj promjenu ugovora za projekt.</p>
        </div>
        <div className="form-grid">
          <label className="field">
            <span>Projekt</span>
            <select name="project_id" required>
              <option value="">Odaberi projekt</option>
              {(projects ?? []).map((project) => (
                <option key={project.id} value={project.id}>{project.name}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Naziv</span>
            <input name="title" required />
          </label>
          <label className="field">
            <span>Iznos</span>
            <input name="amount" type="number" step="0.01" min="0" />
          </label>
          <label className="field">
            <span>Status</span>
            <select name="status" defaultValue="proposed">
              <option value="proposed">proposed</option>
              <option value="approved">approved</option>
              <option value="rejected">rejected</option>
            </select>
          </label>
          <label className="field">
            <span>Datum učinka</span>
            <input name="effective_date" type="date" />
          </label>
        </div>
        <label className="field">
          <span>Opis</span>
          <textarea name="description" />
        </label>
        <button type="submit">Spremi aneks</button>
      </form>

      <article className="card">
        <div className="mb-4">
          <h3 className="section-title">Lista aneksa</h3>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Projekt</th>
                <th>Naziv</th>
                <th>Datum</th>
                <th className="text-right">Iznos</th>
                <th>Status</th>
                <th>Uredi</th>
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((row) => (
                <tr key={row.id}>
                  <td>{(row.projects as { name?: string } | null)?.name ?? "-"}</td>
                  <td className="font-medium text-slate-900">{row.title}</td>
                  <td>{formatDateHR(row.effective_date)}</td>
                  <td className="num">{money(Number(row.amount ?? 0))}</td>
                  <td>
                    <StatusBadge status={row.status} />
                  </td>
                  <td>
                    <details className="details-shell">
                      <summary>Uredi</summary>
                      <form action={updateChangeOrder} className="mt-3 grid gap-2">
                        <input type="hidden" name="id" value={row.id} />
                        <label className="field">
                          <span>Naziv</span>
                          <input name="title" defaultValue={row.title} required />
                        </label>
                        <label className="field">
                          <span>Iznos</span>
                          <input name="amount" type="number" step="0.01" min="0" defaultValue={Number(row.amount ?? 0)} />
                        </label>
                        <label className="field">
                          <span>Status</span>
                          <select name="status" defaultValue={row.status}>
                            <option value="proposed">proposed</option>
                            <option value="approved">approved</option>
                            <option value="rejected">rejected</option>
                          </select>
                        </label>
                        <label className="field">
                          <span>Datum učinka</span>
                          <input name="effective_date" type="date" defaultValue={row.effective_date ?? ""} />
                        </label>
                        <label className="field">
                          <span>Opis</span>
                          <textarea name="description" defaultValue={row.description ?? ""} />
                        </label>
                        <button type="submit">Spremi</button>
                      </form>
                      <form action={deleteChangeOrder} className="action-stack">
                        <input type="hidden" name="id" value={row.id} />
                        <button type="submit" className="secondary">Obriši</button>
                      </form>
                    </details>
                  </td>
                </tr>
              ))}
              {(rows ?? []).length === 0 ? (
                <EmptyTableStateRow colSpan={6} />
              ) : null}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
