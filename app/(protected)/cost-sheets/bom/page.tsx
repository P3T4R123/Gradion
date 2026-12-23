import Link from "next/link";
import { CostSheetsModuleTabs } from "@/components/cost-sheets-module-tabs";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils/money";

type BomRow = {
  id: string;
  position: number;
  cost_sheet_item_id: string | null;
  material_name: string;
  quantity: number | string | null;
  unit: string | null;
  unit_price: number | string | null;
  estimated_cost: number | string | null;
  status: string;
  source_url: string | null;
  note: string | null;
};

type ItemRow = {
  id: string;
  code: string | null;
  sub_label: string | null;
  parent_item_id: string | null;
};

const statusLabel: Record<string, string> = {
  priced: "Price entered",
  needs_quantity: "Confirm quantity",
  needs_product: "Odabrati proizvod",
  reuse: "Ponovna uporaba",
  service: "Usluga"
};

export default async function CostSheetBomPage(
  props: {
    searchParams?: Promise<{ costSheetId?: string; view?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  await requireAdmin();
  const supabase = await createClient();
  const requestedId = String(searchParams?.costSheetId ?? "").trim();
  const { data: sheets } = await supabase
    .from("cost_sheets")
    .select("id,name,project_id")
    .order("created_at", { ascending: false });
  const selected = (sheets ?? []).find((sheet) => sheet.id === requestedId) ?? (sheets ?? [])[0];
  const sheetId = selected?.id ?? "";
  const [{ data: bom, error: bomError }, { data: items }] = sheetId
    ? await Promise.all([
        supabase
          .from("project_bom_lines")
          .select("id,position,cost_sheet_item_id,material_name,quantity,unit,unit_price,estimated_cost,status,source_url,note")
          .eq("cost_sheet_id", sheetId)
          .order("position", { ascending: true }),
        supabase
          .from("cost_sheet_items")
          .select("id,code,sub_label,parent_item_id")
          .eq("cost_sheet_id", sheetId)
          .is("deleted_at", null)
      ])
    : [{ data: [], error: null }, { data: [] }];
  const rows = (bom ?? []) as BomRow[];
  const itemById = new Map(((items ?? []) as ItemRow[]).map((item) => [item.id, item]));
  const itemCode = (itemId: string | null) => {
    const item = itemId ? itemById.get(itemId) : null;
    if (!item) return "—";
    const parent = item.parent_item_id ? itemById.get(item.parent_item_id) : null;
    return parent ? `${parent.code ?? ""}/${item.sub_label ?? ""}` : item.code ?? "—";
  };
  const priced = rows.filter((row) => row.status === "priced");
  const open = rows.length - priced.length;
  const view = String(searchParams?.view ?? "open");
  const visibleRows = view === "all" ? rows : view === "priced" ? priced : rows.filter((row) => row.status !== "priced");
  const filterHref = (value: string) =>
    `/cost-sheets/bom?costSheetId=${encodeURIComponent(sheetId)}&view=${value}`;
  const amountCents = rows.reduce(
    (total, row) => total + Math.round(Number(row.estimated_cost ?? 0) * 100),
    0
  );

  return (
    <section className="space-y-5 overflow-x-hidden">
      <CostSheetsModuleTabs />
      <div className="row-between">
        <div>
          <h1 className="section-title">Bill of Materials (BOM)</h1>
          <p className="section-subtitle">
            {selected?.name ?? "Select the bill of quantities"}· more materials per billing item
          </p>
        </div>
        <Link
          href={`/cost-sheets/estimates?costSheetId=${encodeURIComponent(sheetId)}&projectId=${encodeURIComponent(selected?.project_id ?? "")}`}
          className="button secondary"
        >Estimated cost
        </Link>
      </div>

      {bomError ? <p className="text-red-700">BOM is not available: {bomError.message}</p> : null}
      {!bomError && rows.length === 0 ? (
        <p>There is no separate list of materials for this bill of materials yet.</p>
      ) : null}

      {rows.length > 0 ? (
        <>
          <div className="card space-y-2">
            <p>
              <strong>{rows.length}</strong> material rows · <strong>{priced.length}</strong>confirmed · <strong>{open}</strong>awaiting product or quantity confirmation
            </p>
            <p>Sum of entered prices, including temporary selections: <strong>{formatMoney(amountCents / 100)}</strong>. Resolve all open items before using this as the procurement total.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={filterHref("open")} className="button secondary">Open ({open})</Link>
            <Link href={filterHref("priced")} className="button secondary">Confirmed ({priced.length})</Link>
            <Link href={filterHref("all")} className="button secondary">All ({rows.length})</Link>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-slate-50 text-left">
                <tr>
                  <th className="p-3">Item</th>
                  <th className="p-3">Material</th>
                  <th className="p-3">Amount</th>
                  <th className="p-3">Eat. price</th>
                  <th className="p-3">Expense</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Remark</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.id} className="border-t border-slate-200 align-top">
                    <td className="p-3 font-medium">{itemCode(row.cost_sheet_item_id)}</td>
                    <td className="p-3">
                      {row.source_url ? (
                        <a href={row.source_url} target="_blank" rel="noreferrer" className="underline">
                          {row.material_name}
                        </a>
                      ) : (
                        row.material_name
                      )}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      {row.quantity === null ? "—" : Number(row.quantity).toLocaleString("en-GB", { maximumFractionDigits: 3 })}{" "}
                      {row.unit ?? ""}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      {row.unit_price === null ? "—" : formatMoney(Number(row.unit_price))}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      {row.estimated_cost === null ? "—" : formatMoney(Number(row.estimated_cost))}
                    </td>
                    <td className="p-3">{statusLabel[row.status] ?? row.status}</td>
                    <td className="p-3 text-slate-600">{row.note ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}
