import Link from "next/link";
import { CostSheetsModuleTabs } from "@/components/cost-sheets-module-tabs";
import { requireAdmin } from "@/lib/auth";
import { getPublicAppSettings } from "@/lib/app-settings";
import { formatDateHR } from "@/lib/date-format";
import { createClient } from "@/lib/supabase/server";
import { CostSheetVersionRollbackButton } from "@/components/cost-sheet-version-rollback-button";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { formatAmount, formatMoneyFromCents } from "@/lib/utils/money";

type SearchParams = {
  left?: string;
  right?: string;
};

type VersionItem = {
  id: string;
  position: number;
  code: string | null;
  description: string;
  unit: string;
  quantity: number;
  unit_price: number;
};

function toCents(value: number) {
  return Math.round((value + Number.EPSILON) * 100);
}

function toVersionItems(value: unknown) {
  if (!Array.isArray(value)) return [] as VersionItem[];
  return value
    .map((row) => ({
      id: String((row as { id?: string }).id ?? ""),
      position: Number((row as { position?: number }).position ?? 0),
      code: (row as { code?: string | null }).code ?? null,
      description: String((row as { description?: string }).description ?? ""),
      unit: String((row as { unit?: string }).unit ?? "-"),
      quantity: Number((row as { quantity?: number }).quantity ?? 0),
      unit_price: Number((row as { unit_price?: number }).unit_price ?? 0)
    }))
    .filter((row) => row.id && row.description)
    .sort((a, b) => a.position - b.position);
}

export default async function CostSheetVersionsPage(
  props: {
    params: Promise<{ id: string }>;
    searchParams?: Promise<SearchParams>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  await requireAdmin();
  const settings = await getPublicAppSettings();
  const supabase = await createClient();

  const [{ data: sheet }, { data: versions }] = await Promise.all([
    supabase
      .from("cost_sheets")
      .select("id, name")
      .eq("id", params.id)
      .maybeSingle(),
    supabase
      .from("cost_sheet_versions")
      .select("id, version_no, created_at, created_by, snapshot")
      .eq("cost_sheet_id", params.id)
      .order("version_no", { ascending: false })
      .limit(30)
  ]);

  if (!sheet) {
    return (
      <section className="card">
        <p className="small">The bill of costs was not found.</p>
      </section>
    );
  }

  const versionList = versions ?? [];
  const leftId = searchParams?.left ?? versionList[1]?.id ?? versionList[0]?.id ?? "";
  const rightId = searchParams?.right ?? versionList[0]?.id ?? "";
  const left = versionList.find((row) => row.id === leftId) ?? null;
  const right = versionList.find((row) => row.id === rightId) ?? null;

  const leftItems = toVersionItems((left?.snapshot as { items?: unknown } | null)?.items);
  const rightItems = toVersionItems((right?.snapshot as { items?: unknown } | null)?.items);

  const leftById = new Map(leftItems.map((item) => [item.id, item]));
  const rightById = new Map(rightItems.map((item) => [item.id, item]));
  const allIds = Array.from(new Set([...leftById.keys(), ...rightById.keys()]));

  const diffRows = allIds
    .map((id) => {
      const before = leftById.get(id) ?? null;
      const after = rightById.get(id) ?? null;
      const status =
        !before && after
          ? "added"
          : before && !after
          ? "removed"
          : before &&
            after &&
            (before.description !== after.description ||
              before.quantity !== after.quantity ||
              before.unit_price !== after.unit_price ||
              before.unit !== after.unit ||
              (before.code ?? "") !== (after.code ?? ""))
          ? "changed"
          : "same";

      const beforeTotal = before ? toCents(before.quantity * before.unit_price) : 0;
      const afterTotal = after ? toCents(after.quantity * after.unit_price) : 0;

      return {
        id,
        position: after?.position ?? before?.position ?? 999999,
        code: after?.code ?? before?.code ?? "",
        description: after?.description ?? before?.description ?? "-",
        unit: after?.unit ?? before?.unit ?? "-",
        beforeQty: before?.quantity ?? 0,
        afterQty: after?.quantity ?? 0,
        beforePrice: before?.unit_price ?? 0,
        afterPrice: after?.unit_price ?? 0,
        beforeTotal,
        afterTotal,
        status
      };
    })
    .sort((a, b) => a.position - b.position);
  const moneyFromCents = (cents: number) =>
    formatMoneyFromCents(cents, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  const numberValue = (value: number) =>
    formatAmount(value, {
      format: settings.amount_format,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  return (
    <section className="space-y-4">
      <CostSheetsModuleTabs />

      <div className="row-between">
        <div>
          <h2 className="section-title">Version compare</h2>
          <p className="section-subtitle">Bill of quantities: {sheet.name}| Comparison of snapshot versions and rollback.
          </p>
        </div>
        <div className="row">
          {right ? (
            <CostSheetVersionRollbackButton
              costSheetId={sheet.id}
              versionId={right.id}
              versionNo={right.version_no}
            />
          ) : null}
          <Link href={`/cost-sheets/${sheet.id}`} className="button secondary">Back to the editor
          </Link>
        </div>
      </div>

      <article className="form-shell">
        <form method="get" className="form-grid">
          <label className="field">
            <span>Compare from (left)</span>
            <select name="left" defaultValue={left?.id ?? ""}>
              {versionList.map((row) => (
                <option key={`left-${row.id}`} value={row.id}>
                  v{row.version_no} | {formatDateHR(row.created_at)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Compare to (right)</span>
            <select name="right" defaultValue={right?.id ?? ""}>
              {versionList.map((row) => (
                <option key={`right-${row.id}`} value={row.id}>
                  v{row.version_no} | {formatDateHR(row.created_at)}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button type="submit">Compare</button>
          </div>
        </form>
      </article>

      <div className="stat-grid">
        <article className="stat-card">
          <p className="stat-label">Left</p>
          <p className="stat-value">{left ? `v${left.version_no}` : "-"}</p>
          <p className="stat-meta">{left ? formatDateHR(left.created_at) : "There is no version"}</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Right</p>
          <p className="stat-value">{right ? `v${right.version_no}` : "-"}</p>
          <p className="stat-meta">{right ? formatDateHR(right.created_at) : "There is no version"}</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Changed</p>
          <p className="stat-value">{diffRows.filter((row) => row.status === "changed").length}</p>
          <p className="stat-meta">Items</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Added/Removed</p>
          <p className="stat-value">
            {diffRows.filter((row) => row.status === "added" || row.status === "removed").length}
          </p>
          <p className="stat-meta">Items</p>
        </article>
      </div>

      <article className="card">
        <div className="table-wrap">
          <table className="app-table min-w-[1300px]">
            <thead>
              <tr>
                <th>Status</th>
                <th>Code</th>
                <th>Description</th>
                <th>Unit</th>
                <th className="text-right">Qty (left)</th>
                <th className="text-right">Qty (right)</th>
                <th className="text-right">Price (left)</th>
                <th className="text-right">Price (right)</th>
                <th className="text-right">Amount (left)</th>
                <th className="text-right">Amount (right)</th>
              </tr>
            </thead>
            <tbody>
              {diffRows.map((row) => {
                const badgeClass =
                  row.status === "added"
                    ? "bg-emerald-100 text-emerald-700"
                    : row.status === "removed"
                    ? "bg-red-100 text-red-700"
                    : row.status === "changed"
                    ? "bg-amber-100 text-amber-700"
                    : "bg-slate-100 text-slate-700";
                const rowClass =
                  row.status === "added"
                    ? "bg-emerald-50/60"
                    : row.status === "removed"
                    ? "bg-red-50/60"
                    : row.status === "changed"
                    ? "bg-amber-50/50"
                    : "bg-white";

                return (
                  <tr key={row.id} className={rowClass}>
                    <td>
                      <span className={`rounded-full px-2 py-1 text-xs font-semibold ${badgeClass}`}>
                        {row.status}
                      </span>
                    </td>
                    <td>{row.code || "-"}</td>
                    <td className="font-medium text-slate-900">{row.description}</td>
                    <td>{row.unit}</td>
                    <td className="num">{numberValue(row.beforeQty)}</td>
                    <td className="num">{numberValue(row.afterQty)}</td>
                    <td className="num">{numberValue(row.beforePrice)}</td>
                    <td className="num">{numberValue(row.afterPrice)}</td>
                    <td className="num">{moneyFromCents(row.beforeTotal)}</td>
                    <td className="num">{moneyFromCents(row.afterTotal)}</td>
                  </tr>
                );
              })}
              {diffRows.length === 0 ? <EmptyTableStateRow colSpan={10} /> : null}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
