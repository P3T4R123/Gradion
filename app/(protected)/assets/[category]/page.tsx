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
          <h2 className="section-title">Imovina - {category.title}</h2>
          <p className="section-subtitle">{category.subtitle}</p>
        </div>
        <Link href="/assets" className="button secondary">
          Nazad na imovinu
        </Link>
      </div>

      {error ? (
        <article className="card border-red-200 bg-red-50 text-red-700">
          Tablica imovine nije dostupna. Pokreni DB migraciju za `asset_items`.
        </article>
      ) : null}

      <div className="stat-grid">
        <article className="stat-card">
          <p className="stat-label">Ukupna vrijednost ({category.title})</p>
          <p className="stat-value">{money(totalValue)}</p>
          <p className="stat-meta">Količina x cijena po stavci</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Broj stavki</p>
          <p className="stat-value">{(rows ?? []).length}</p>
          <p className="stat-meta">Evidentirano u kategoriji</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Prosječna cijena/stavka</p>
          <p className="stat-value">{money(avgUnitPrice)}</p>
          <p className="stat-meta">Najvažniji pregled cijena</p>
        </article>
      </div>

      {canManage ? (
        <form id="new-asset" action={createAssetItem} className="form-shell">
          <div>
            <h3 className="section-title">Nova stavka - {category.title}</h3>
            <p className="section-subtitle">Prvo unesite cijenu, zatim količinu i ostale podatke.</p>
          </div>
          <input type="hidden" name="category" value={category.slug} />
          <div className="form-grid">
            <label className="field">
              <span>Naziv stavke</span>
              <input name="name" required />
            </label>
            <label className="field">
              <span>Cijena po jedinici ({settings.default_currency})</span>
              <input name="unit_price" type="number" step="0.01" min="0" defaultValue="0" required />
            </label>
            <label className="field">
              <span>Količina</span>
              <input name="quantity" type="number" step="0.01" min="0" defaultValue="1" required />
            </label>
            <label className="field">
              <span>Jedinica mjere</span>
              <input name="unit" defaultValue="kom" />
            </label>
            <label className="field">
              <span>Projekt (opcionalno)</span>
              <select name="project_id" defaultValue="">
                <option value="">Bez projekta</option>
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
              <span>Datum nabave</span>
              <input name="purchase_date" type="date" />
            </label>
          </div>
          <label className="field">
            <span>Napomena</span>
            <textarea name="note" />
          </label>
          <button type="submit">Spremi stavku</button>
        </form>
      ) : (
        <article className="card">
          <p className="small">Uređivanje imovine dostupno je za admin i voditelj ulogu.</p>
        </article>
      )}

      <article className="card">
        <div className="mb-3">
          <h3 className="section-title">Lista stavki</h3>
          <p className="section-subtitle">Cijena je izdvojena kao glavni stupac za kontrolu vrijednosti.</p>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Naziv</th>
                <th>Projekt</th>
                <th className="text-right">Količina</th>
                <th className="text-right">Cijena/jed</th>
                <th className="text-right">Ukupno</th>
                <th>Status</th>
                <th>Datum</th>
                {canManage ? <th>Uredi</th> : null}
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((row) => (
                <tr key={row.id}>
                  <td className="font-medium text-slate-900">{row.name}</td>
                  <td>{(row.projects as { name?: string } | null)?.name ?? "-"}</td>
                  <td className="num">
                    {Number(row.quantity ?? 0).toLocaleString("hr-HR", {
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
                        <summary>Uredi</summary>
                        <form action={updateAssetItem} className="mt-3 grid gap-2">
                          <input type="hidden" name="id" value={row.id} />
                          <input type="hidden" name="category" value={category.slug} />
                          <label className="field">
                            <span>Naziv</span>
                            <input name="name" defaultValue={row.name} required />
                          </label>
                          <label className="field">
                            <span>Cijena po jedinici</span>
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
                            <span>Količina</span>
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
                            <span>Jedinica mjere</span>
                            <input name="unit" defaultValue={row.unit ?? "kom"} />
                          </label>
                          <label className="field">
                            <span>Projekt (opcionalno)</span>
                            <select name="project_id" defaultValue={row.project_id ?? ""}>
                              <option value="">Bez projekta</option>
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
                            <span>Datum nabave</span>
                            <input name="purchase_date" type="date" defaultValue={row.purchase_date ?? ""} />
                          </label>
                          <label className="field">
                            <span>Napomena</span>
                            <textarea name="note" defaultValue={row.note ?? ""} />
                          </label>
                          <button type="submit">Spremi izmjene</button>
                        </form>
                        <form action={deleteAssetItem} className="action-stack">
                          <input type="hidden" name="id" value={row.id} />
                          <input type="hidden" name="category" value={category.slug} />
                          <button type="submit" className="secondary">
                            Obriši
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
        <h3 className="section-title">Ostale kategorije</h3>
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
