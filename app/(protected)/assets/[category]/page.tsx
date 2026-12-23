import Link from "next/link";
import { notFound } from "next/navigation";
import { ASSET_CATEGORIES, ASSET_CATEGORY_MAP } from "@/lib/assets-categories";
import {
  createAssetItem,
  deleteAssetItem,
  updateAssetItem
} from "@/app/(protected)/assets/actions";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { StatusBadge } from "@/components/status-badge";
import { getPublicAppSettings } from "@/lib/app-settings";
import { getCurrentRole } from "@/lib/auth";
import { formatDateHR } from "@/lib/date-format";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils/money";

export default async function AssetCategoryPage(
  props: {
    params: Promise<{ category: string }>;
  }
) {
  const params = await props.params;
  const category = ASSET_CATEGORY_MAP.get(params.category);
  if (!category) notFound();
  const role = await getCurrentRole();
  const canManage = role === "admin" || role === "voditelj";
  const settings = await getPublicAppSettings();
  const supabase = await createClient();

  const [{ data: projects }, { data: rows, error }] = await Promise.all([
    supabase.from("projects").select("id, name").order("name", { ascending: true }),
    supabase
      .from("asset_items")
      .select("id, category, project_id, name, unit, quantity, unit_price, status, purchase_date, note, created_at, projects(name)")
      .eq("category", category.slug)
      .order("created_at", { ascending: false })
  ]);

  const totalValue = (rows ?? []).reduce(
    (acc, row) => acc + Number(row.quantity ?? 0) * Number(row.unit_price ?? 0),
    0
  );
  const avgUnitPrice =
    (rows ?? []).length > 0
      ? (rows ?? []).reduce((acc, row) => acc + Number(row.unit_price ?? 0), 0) / (rows ?? []).length
      : 0;
  const money = (value: number) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  return (
    <section className="space-y-5">
      <div className="row-between">
        <div>
          <h2 className="section-title">Property - {category.title}</h2>
          <p className="section-subtitle">{category.subtitle}</p>
        </div>
        <Link href="/assets" className="button secondary">Back to property
        </Link>
      </div>

      {error ? (
        <article className="card border-red-200 bg-red-50 text-red-700">The property table is not available. Start DB migration for `asset_items`.
        </article>
      ) : null}

      <div className="stat-grid">
        <article className="stat-card">
          <p className="stat-label">Total value ({category.title})</p>
          <p className="stat-value">{money(totalValue)}</p>
          <p className="stat-meta">Quantity x price per item</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Number of items</p>
          <p className="stat-value">{(rows ?? []).length}</p>
          <p className="stat-meta">Recorded in this category</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Average price/item</p>
          <p className="stat-value">{money(avgUnitPrice)}</p>
          <p className="stat-meta">The most important price overview</p>
        </article>
      </div>

      {canManage ? (
        <form id="new-asset" action={createAssetItem} className="form-shell">
          <div>
            <h3 className="section-title">New Item - {category.title}</h3>
            <p className="section-subtitle">First enter the price, then the quantity and other information.</p>
          </div>
          <input type="hidden" name="category" value={category.slug} />
          <div className="form-grid">
            <label className="field">
              <span>The name of the item</span>
              <input name="name" required />
            </label>
            <label className="field">
              <span>Price per unit ({settings.default_currency})</span>
              <input name="unit_price" type="number" step="0.01" min="0" defaultValue="0" required />
            </label>
            <label className="field">
              <span>Amount</span>
              <input name="quantity" type="number" step="0.01" min="0" defaultValue="1" required />
            </label>
            <label className="field">
              <span>Unit of measure</span>
              <input name="unit" defaultValue="kom" />
            </label>
            <label className="field">
              <span>Project (optional)</span>
              <select name="project_id" defaultValue="">
                <option value="">No project</option>
                {(projects ?? []).map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Status</span>
              <select name="status" defaultValue="active">
                <option value="active">active</option>
                <option value="inactive">inactive</option>
                <option value="sold">sold</option>
                <option value="damaged">damaged</option>
              </select>
            </label>
            <label className="field">
              <span>Date of acquisition</span>
              <input name="purchase_date" type="date" />
            </label>
          </div>
          <label className="field">
            <span>Remark</span>
            <textarea name="note" />
          </label>
          <button type="submit">Save item</button>
        </form>
      ) : (
        <article className="card">
          <p className="small">Asset editing is available for admin and manager role.</p>
        </article>
      )}

      <article className="card">
        <div className="mb-3">
          <h3 className="section-title">List of items</h3>
          <p className="section-subtitle">Price is set aside as the main column for value control.</p>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Project</th>
                <th className="text-right">Amount</th>
                <th className="text-right">Price/unit</th>
                <th className="text-right">In total</th>
                <th>Status</th>
                <th>Date</th>
                {canManage ? <th>Edit</th> : null}
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((row) => (
                <tr key={row.id}>
                  <td className="font-medium text-slate-900">{row.name}</td>
                  <td>{(row.projects as { name?: string } | null)?.name ?? "-"}</td>
                  <td className="num">
                    {Number(row.quantity ?? 0).toLocaleString("en-GB", {
                      minimumFractionDigits: 0,
                      maximumFractionDigits: 2
                    })}{" "}
                    {row.unit ?? ""}
                  </td>
                  <td className="num text-accent-800">{money(Number(row.unit_price ?? 0))}</td>
                  <td className="num">{money(Number(row.quantity ?? 0) * Number(row.unit_price ?? 0))}</td>
                  <td>
                    <StatusBadge status={row.status} />
                  </td>
                  <td>{formatDateHR(row.purchase_date)}</td>
                  {canManage ? (
                    <td>
                      <details className="details-shell">
                        <summary>Edit</summary>
                        <form action={updateAssetItem} className="mt-3 grid gap-2">
                          <input type="hidden" name="id" value={row.id} />
                          <input type="hidden" name="category" value={category.slug} />
                          <label className="field">
                            <span>Name</span>
                            <input name="name" defaultValue={row.name} required />
                          </label>
                          <label className="field">
                            <span>Price per unit</span>
                            <input
                              name="unit_price"
                              type="number"
                              step="0.01"
                              min="0"
                              defaultValue={Number(row.unit_price ?? 0)}
                              required
                            />
                          </label>
                          <label className="field">
                            <span>Amount</span>
                            <input
                              name="quantity"
                              type="number"
                              step="0.01"
                              min="0"
                              defaultValue={Number(row.quantity ?? 0)}
                              required
                            />
                          </label>
                          <label className="field">
                            <span>Unit of measure</span>
                            <input name="unit" defaultValue={row.unit ?? "kom"} />
                          </label>
                          <label className="field">
                            <span>Project (optional)</span>
                            <select name="project_id" defaultValue={row.project_id ?? ""}>
                              <option value="">No project</option>
                              {(projects ?? []).map((project) => (
                                <option key={project.id} value={project.id}>
                                  {project.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="field">
                            <span>Status</span>
                            <select name="status" defaultValue={row.status}>
                              <option value="active">active</option>
                              <option value="inactive">inactive</option>
                              <option value="sold">sold</option>
                              <option value="damaged">damaged</option>
                            </select>
                          </label>
                          <label className="field">
                            <span>Date of acquisition</span>
                            <input name="purchase_date" type="date" defaultValue={row.purchase_date ?? ""} />
                          </label>
                          <label className="field">
                            <span>Remark</span>
                            <textarea name="note" defaultValue={row.note ?? ""} />
                          </label>
                          <button type="submit">Save changes</button>
                        </form>
                        <form action={deleteAssetItem} className="action-stack">
                          <input type="hidden" name="id" value={row.id} />
                          <input type="hidden" name="category" value={category.slug} />
                          <button type="submit" className="secondary">Delete
                          </button>
                        </form>
                      </details>
                    </td>
                  ) : null}
                </tr>
              ))}
              {(rows ?? []).length === 0 ? (
                <EmptyTableStateRow colSpan={canManage ? 8 : 7} />
              ) : null}
            </tbody>
          </table>
        </div>
      </article>

      <article className="card">
        <h3 className="section-title">Other categories</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {ASSET_CATEGORIES.filter((item) => item.slug !== category.slug).map((item) => (
            <Link key={item.slug} href={`/assets/${item.slug}`} className="button secondary">
              {item.title}
            </Link>
          ))}
        </div>
      </article>
    </section>
  );
}
