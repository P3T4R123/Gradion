import Link from "next/link";
import {
  deleteMaterialPrice,
  updateMaterialPrice,
  createMaterialPrice
} from "./actions";
import { CostSheetsModuleTabs } from "@/components/cost-sheets-module-tabs";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { MaterialPriceCreateForm } from "@/components/material-price-create-form";
import { getPublicAppSettings } from "@/lib/app-settings";
import { requireAdmin } from "@/lib/auth";
import {
  MATERIAL_ICON_OPTIONS,
  materialIconLabel,
  materialIconOrder,
  materialIconEmoji,
  normalizeMaterialIconKey
} from "@/lib/material-icons";
import { MATERIAL_UNITS, normalizeMaterialUnit } from "@/lib/material-units";
import { createClient } from "@/lib/supabase/server";
import { formatAmount, formatMoney } from "@/lib/utils/money";

function toNumber(value: number | string | null | undefined) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export default async function MaterialPricesPage() {
  await requireAdmin();
  const supabase = await createClient();
  const settings = await getPublicAppSettings();

  const { data: rows, error } = await supabase
    .from("material_price_catalog")
    .select("id, name, icon_key, unit, unit_price, pieces_per_unit, pieces_unit, supplier, source_url, note, is_active, created_at")
    .order("is_active", { ascending: false })
    .order("name", { ascending: true });

  const activeCount = (rows ?? []).filter((row) => row.is_active !== false).length;
  const inactiveCount = Math.max(0, (rows ?? []).length - activeCount);
  const sortedRows = [...(rows ?? [])].sort((a, b) => {
    const iconRank = materialIconOrder(a.icon_key) - materialIconOrder(b.icon_key);
    if (iconRank !== 0) return iconRank;

    const activeRank = Number(b.is_active !== false) - Number(a.is_active !== false);
    if (activeRank !== 0) return activeRank;

    return String(a.name ?? "").localeCompare(String(b.name ?? ""), "hr");
  });
  const supplierOptions = Array.from(
    new Set(
      (rows ?? [])
        .map((row) => String(row.supplier ?? "").trim())
        .filter((value) => value.length > 0)
    )
  ).sort((a, b) => a.localeCompare(b));

  const money = (value: number) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  const qty = (value: number, fractionDigits = 3) =>
    formatAmount(value, {
      format: settings.amount_format,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits
    });

  return (
    <section className="material-prices-page w-full space-y-5">
      <div className="w-full max-w-5xl space-y-5">
        <CostSheetsModuleTabs />

        <div className="row-between">
          <div>
            <h2 className="section-title">Cijene materijala</h2>
            <p className="section-subtitle">
              Katalog materijala za auto-izracun u predvidenim troskovima i BOM izvjestaju.
            </p>
          </div>
          <div className="row">
            <Link href="/cost-sheets/estimates" className="button secondary">
              Predvideni trosak
            </Link>
            <Link href="/cost-sheets" className="button secondary">
              Troskovnici
            </Link>
          </div>
        </div>

        {error ? (
          <article className="card border border-red-200 bg-red-50">
            <p className="danger">
              Tablica kataloga materijala nije dostupna ({error.message}). Pokreni DB migracije:
              <code className="ml-1">20260312_material_price_catalog.sql</code>
              <code className="ml-1">20260312_material_price_catalog_supplier_source.sql</code>
              <code className="ml-1">20260312_material_price_catalog_pieces_unit.sql</code>
              <code className="ml-1">20260312_material_price_catalog_icons.sql</code>
            </p>
          </article>
        ) : null}

        <div className="stat-grid">
          <article className="stat-card">
            <p className="stat-label">Ukupno materijala</p>
            <p className="stat-value">{(rows ?? []).length}</p>
            <p className="stat-meta">Ukupno unosa u katalogu</p>
          </article>
          <article className="stat-card">
            <p className="stat-label">Aktivni materijali</p>
            <p className="stat-value">{activeCount}</p>
            <p className="stat-meta">Aktivni za odabir u procjenama</p>
          </article>
          <article className="stat-card">
            <p className="stat-label">Neaktivni materijali</p>
            <p className="stat-value">{inactiveCount}</p>
            <p className="stat-meta">Povijesni zapisi</p>
          </article>
        </div>

        <MaterialPriceCreateForm
          defaultCurrency={settings.default_currency}
          supplierOptions={supplierOptions}
          createAction={createMaterialPrice}
        />
      </div>

      <article className="card w-full max-w-5xl">
        <div className="mb-3">
          <h3 className="section-title">Katalog materijala</h3>
          <p className="section-subtitle">Materijali koje biras u tabu Predvideni trosak.</p>
        </div>
        <div className="table-wrap">
          <table className="app-table min-w-[1760px]">
            <thead>
              <tr>
                <th>Ikona</th>
                <th>Naziv</th>
                <th>JM</th>
                <th className="text-right">Cijena neto/JM</th>
                <th className="text-right">PDV 25%</th>
                <th className="text-right">Cijena s PDV-om/JM</th>
                <th className="text-right">Kom/JM</th>
                <th>Jedinica za kom/JM</th>
                <th>Dobavljac</th>
                <th>Izvor</th>
                <th>Napomena</th>
                <th>Uredi</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                const tableRows: React.JSX.Element[] = [];
                let currentIconGroup = "";

                for (const row of sortedRows) {
                  const net = Math.max(0, toNumber(row.unit_price));
                  const vat = round2(net * 0.25);
                  const gross = round2(net + vat);
                  const selectedSupplier = String(row.supplier ?? "").trim();
                  const supplierInList = supplierOptions.includes(selectedSupplier);
                  const iconKey = normalizeMaterialIconKey(String(row.icon_key ?? ""));

                  if (iconKey !== currentIconGroup) {
                    currentIconGroup = iconKey;
                    tableRows.push(
                      <tr key={`group-${iconKey}`} className="bg-slate-100">
                        <td colSpan={12} className="px-4 py-2 text-sm font-semibold text-slate-800">
                          {materialIconEmoji(iconKey)} {materialIconLabel(iconKey)}
                        </td>
                      </tr>
                    );
                  }

                  tableRows.push(
                    <tr key={`${row.id}-view`}>
                      <td className="text-center text-xl">{materialIconEmoji(iconKey)}</td>
                      <td className="font-medium text-slate-900">{row.name}</td>
                      <td>{row.unit ?? "kom"}</td>
                      <td className="num">{money(net)}</td>
                      <td className="num">{money(vat)}</td>
                      <td className="num">{money(gross)}</td>
                      <td className="num">
                        {toNumber(row.pieces_per_unit) > 0 ? qty(toNumber(row.pieces_per_unit), 3) : "-"}
                      </td>
                      <td>{row.pieces_unit ?? row.unit ?? "kom"}</td>
                      <td>{row.supplier ?? "-"}</td>
                      <td>
                        {row.source_url ? (
                          <a
                            href={row.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="button secondary !px-2.5 !py-1.5 !text-xs"
                          >
                            Otvori link
                          </a>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td>{row.note ?? "-"}</td>
                      <td className="text-xs text-slate-500">Panel ispod</td>
                    </tr>
                  );

                  tableRows.push(
                    <tr key={`${row.id}-edit`} className="bg-white">
                      <td colSpan={12} className="!p-3">
                        <details className="details-shell w-full">
                          <summary className="!inline-flex !w-auto !min-w-0 !rounded-md !border-slate-200 !bg-slate-100 !px-2.5 !py-1 !text-xs !font-medium !text-slate-700">
                            Uredi
                          </summary>
                          <div className="mt-3 space-y-3">
                            <form
                              action={updateMaterialPrice}
                              className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-2"
                            >
                              <input type="hidden" name="id" value={row.id} />
                              <label className="field">
                                <span>Naziv</span>
                                <input name="name" defaultValue={row.name} required />
                              </label>
                              <label className="field">
                                <span>Ikona materijala</span>
                                <select name="icon_key" defaultValue={iconKey}>
                                  {MATERIAL_ICON_OPTIONS.map((option) => (
                                    <option key={`edit-icon-${row.id}-${option.key}`} value={option.key}>
                                      {option.emoji} {option.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="field">
                                <span>Jedinica mjere</span>
                                <select
                                  name="unit"
                                  defaultValue={normalizeMaterialUnit(String(row.unit ?? ""), "kom")}
                                >
                                  {MATERIAL_UNITS.map((option) => (
                                    <option key={`edit-unit-${row.id}-${option.value}`} value={option.value}>
                                      {option.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="field">
                                <span>Cijena bez PDV-a/JM</span>
                                <input
                                  name="unit_price"
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  defaultValue={net.toFixed(2)}
                                  required
                                />
                              </label>
                              <label className="field">
                                <span>Komada po jedinici (opcionalno)</span>
                                <input
                                  name="pieces_per_unit"
                                  type="number"
                                  min="0"
                                  step="0.001"
                                  defaultValue={
                                    toNumber(row.pieces_per_unit) > 0
                                      ? toNumber(row.pieces_per_unit).toFixed(3)
                                      : ""
                                  }
                                />
                              </label>
                              <label className="field">
                                <span>Jedinica za kom/JM</span>
                                <select
                                  name="pieces_unit"
                                  defaultValue={normalizeMaterialUnit(
                                    String(row.pieces_unit ?? row.unit ?? "kom"),
                                    "kom"
                                  )}
                                >
                                  {MATERIAL_UNITS.map((option) => (
                                    <option key={`edit-pieces-${row.id}-${option.value}`} value={option.value}>
                                      {option.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="field">
                                <span>Dobavljac (postojeci)</span>
                                <select
                                  name="supplier_select"
                                  defaultValue={supplierInList ? selectedSupplier : ""}
                                >
                                  <option value="">-- bez odabira --</option>
                                  {supplierOptions.map((supplier) => (
                                    <option key={`edit-supplier-${row.id}-${supplier}`} value={supplier}>
                                      {supplier}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label className="field">
                                <span>Novi dobavljac (opcionalno)</span>
                                <input
                                  name="supplier_custom"
                                  defaultValue={supplierInList ? "" : selectedSupplier}
                                  placeholder="upisi ako nije na listi"
                                />
                              </label>
                              <label className="field">
                                <span>Link izvora (opcionalno)</span>
                                <input
                                  name="source_url"
                                  type="url"
                                  defaultValue={row.source_url ?? ""}
                                  placeholder="https://..."
                                />
                              </label>
                              <label className="field md:col-span-2">
                                <span>Napomena</span>
                                <input name="note" defaultValue={row.note ?? ""} />
                              </label>
                              <div className="md:col-span-2">
                                <button type="submit">Spremi izmjene</button>
                              </div>
                            </form>
                            <form
                              action={deleteMaterialPrice}
                              className="rounded-xl border border-slate-200 bg-white p-3"
                            >
                              <input type="hidden" name="id" value={row.id} />
                              <button type="submit" className="secondary !w-full">
                                Obrisi
                              </button>
                            </form>
                          </div>
                        </details>
                      </td>
                    </tr>
                  );
                }

                return tableRows;
              })()}
              {sortedRows.length === 0 ? <EmptyTableStateRow colSpan={12} /> : null}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
