import Link from "next/link";
import { saveCostSheetEstimates } from "./actions";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { CostSheetsModuleTabs } from "@/components/cost-sheets-module-tabs";
import { CostSheetEstimatesTable } from "@/components/cost-sheet-estimates-table";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { getPublicAppSettings } from "@/lib/app-settings";
import { requireAdmin } from "@/lib/auth";
import { materialIconOrder } from "@/lib/material-icons";
import { createClient } from "@/lib/supabase/server";
import { formatAmount, formatMoney } from "@/lib/utils/money";

type SearchParams = {
  projectId?: string;
  costSheetId?: string;
  error?: string;
};

type ItemType = "category" | "section" | "item" | "subitem";

type CostSheetItemRow = {
  id: string;
  position: number | string | null;
  item_type: string | null;
  parent_item_id: string | null;
  code: string | null;
  sub_label: string | null;
  description: string | null;
  unit: string | null;
  quantity: number | string | null;
  unit_price: number | string | null;
};

type EstimateRow = {
  cost_sheet_item_id: string;
  material_catalog_id: string | null;
  material_quantity: number | string | null;
  material_cost: number | string | null;
  labor_cost: number | string | null;
  note: string | null;
};

type MaterialCatalogRow = {
  id: string;
  name: string;
  icon_key: string | null;
  unit: string | null;
  unit_price: number | string | null;
  pieces_per_unit: number | string | null;
  pieces_unit: string | null;
  is_active: boolean | null;
};

type CategoryInfo = {
  order: number;
  summaryLabel: string;
};

function normalizeItemType(value: string | null): ItemType {
  if (value === "category" || value === "section" || value === "subitem") {
    return value;
  }
  return "item";
}

function toNumber(value: number | string | null | undefined) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round3(value: number) {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function categoryPrefix(code: string, fallbackOrder: number) {
  const cleaned = String(code ?? "").trim();
  if (!cleaned) return `${fallbackOrder}.`;
  return cleaned.endsWith(".") ? cleaned : `${cleaned}.`;
}

function categorySummaryLabel(code: string | null, description: string | null, fallbackOrder: number) {
  const desc = String(description ?? "Category").trim().toUpperCase();
  return ` ${categoryPrefix(String(code ?? ""), fallbackOrder)} ${desc} TOTAL:`;
}

function buildCategoryMap(items: CostSheetItemRow[]) {
  const sortedItems = [...items].sort(
    (a, b) => Number(a.position ?? 0) - Number(b.position ?? 0)
  );
  const categoryByItemId = new Map<string, string | null>();
  const categoryInfoById = new Map<string, CategoryInfo>();
  let currentCategoryId: string | null = null;
  let currentSectionId: string | null = null;
  let categoryOrder = 0;

  for (const row of sortedItems) {
    const itemType = normalizeItemType(row.item_type);
    let categoryId: string | null = currentCategoryId ?? currentSectionId;

    if (itemType === "category") {
      categoryOrder += 1;
      currentCategoryId = row.id;
      currentSectionId = null;
      categoryId = row.id;
      categoryInfoById.set(row.id, {
        order: categoryOrder,
        summaryLabel: categorySummaryLabel(row.code, row.description, categoryOrder)
      });
    } else if (itemType === "section") {
      currentSectionId = row.id;
      categoryId = currentCategoryId ?? row.id;
      if (!currentCategoryId) {
        categoryOrder += 1;
        categoryInfoById.set(row.id, {
          order: categoryOrder,
          summaryLabel: categorySummaryLabel(row.code, row.description, categoryOrder)
        });
      }
    } else if (itemType === "subitem" && row.parent_item_id) {
      categoryId = categoryByItemId.get(row.parent_item_id) ?? currentCategoryId ?? currentSectionId;
    } else {
      categoryId = currentCategoryId ?? currentSectionId;
    }

    categoryByItemId.set(row.id, categoryId);
  }

  return { categoryByItemId, categoryInfoById };
}

export default async function CostSheetEstimatesPage(
  props: {
    searchParams?: Promise<SearchParams>;
  }
) {
  const searchParams = await props.searchParams;
  await requireAdmin();
  const supabase = await createClient();
  const settings = await getPublicAppSettings();
  const requestedProjectId = String(searchParams?.projectId ?? "").trim();
  const requestedCostSheetId = String(searchParams?.costSheetId ?? "").trim();
  const errorMessage = String(searchParams?.error ?? "").trim();

  const [{ data: costSheets }, { data: materialCatalogRows, error: materialCatalogError }] =
    await Promise.all([
      supabase
      .from("cost_sheets")
      .select("id, project_id, name, projects(name)")
      .order("created_at", { ascending: false }),
      supabase
        .from("material_price_catalog")
        .select("id, name, icon_key, unit, unit_price, pieces_per_unit, pieces_unit, is_active")
        .order("is_active", { ascending: false })
        .order("name", { ascending: true })
    ]);
  const allCostSheets = costSheets ?? [];
  const costSheetsForFallbackSelection = requestedProjectId
    ? allCostSheets.filter((sheet) => sheet.project_id === requestedProjectId)
    : allCostSheets;
  const selectedCostSheetId =
    requestedCostSheetId && allCostSheets.some((sheet) => sheet.id === requestedCostSheetId)
      ? requestedCostSheetId
      : costSheetsForFallbackSelection[0]?.id ?? allCostSheets[0]?.id ?? "";
  const selectedCostSheet =
    allCostSheets.find((sheet) => sheet.id === selectedCostSheetId) ?? null;
  const selectedProjectId = selectedCostSheet?.project_id || requestedProjectId || "";

  let items: CostSheetItemRow[] = [];
  let estimates: EstimateRow[] = [];
  let estimatesTableError = "";

  if (selectedCostSheetId) {
    const { data: itemRows, error: itemRowsError } = await supabase
      .from("cost_sheet_items")
      .select(
        "id, position, item_type, parent_item_id, code, sub_label, description, unit, quantity, unit_price"
      )
      .eq("cost_sheet_id", selectedCostSheetId)
      .is("deleted_at", null)
      .order("position", { ascending: true });

    items = itemRows ?? [];
    if (itemRowsError) {
      estimatesTableError = itemRowsError.message;
    }

    const itemIds = items.map((item) => item.id);
    if (itemIds.length > 0 && !estimatesTableError) {
      const { data: estimateRows, error: estimatesError } = await supabase
        .from("cost_sheet_item_estimates")
        .select(
          "cost_sheet_item_id, material_catalog_id, material_quantity, material_cost, labor_cost, note"
        )
        .in("cost_sheet_item_id", itemIds);

      estimates = (estimateRows ?? []) as EstimateRow[];
      if (estimatesError) {
        estimatesTableError = estimatesError.message;
      }
    }
  }

  const materialCatalog = ((materialCatalogRows ?? []) as MaterialCatalogRow[]).sort((a, b) => {
    const iconRank = materialIconOrder(a.icon_key) - materialIconOrder(b.icon_key);
    if (iconRank !== 0) return iconRank;

    const activeRank = Number(b.is_active !== false) - Number(a.is_active !== false);
    if (activeRank !== 0) return activeRank;

    return String(a.name ?? "").localeCompare(String(b.name ?? ""), "hr");
  });
  const materialCatalogById = new Map(
    materialCatalog.map((row) => [
      row.id,
      {
        id: row.id,
        name: String(row.name ?? "").trim() || "Material",
        icon: String(row.icon_key ?? "").trim() || "generic",
        unit: String(row.unit ?? "").trim() || "kom",
        unitPrice: Math.max(0, toNumber(row.unit_price)),
        piecesPerUnit: toNumber(row.pieces_per_unit),
        piecesUnit: String(row.pieces_unit ?? "").trim() || String(row.unit ?? "").trim() || "kom",
        isActive: row.is_active !== false
      }
    ])
  );

  const subitemParentIds = new Set(
    items
      .filter((row) => normalizeItemType(row.item_type) === "subitem" && row.parent_item_id)
      .map((row) => row.parent_item_id as string)
  );
  const { categoryByItemId, categoryInfoById } = buildCategoryMap(items);

  const estimateByItemId = new Map(
    estimates.map((row) => [
      row.cost_sheet_item_id,
      {
        materialCatalogId: String(row.material_catalog_id ?? "").trim() || "",
        materialQuantity:
          row.material_quantity === null || row.material_quantity === undefined
            ? null
            : Math.max(0, toNumber(row.material_quantity)),
        materialCost: Math.max(0, toNumber(row.material_cost)),
        laborCost: Math.max(0, toNumber(row.labor_cost)),
        note: String(row.note ?? "")
      }
    ])
  );

  const rows = items.map((row) => {
    const itemType = normalizeItemType(row.item_type);
    const isLeaf = itemType === "subitem" || (itemType === "item" && !subitemParentIds.has(row.id));
    const plannedQty = Math.max(0, toNumber(row.quantity));
    const unitPrice = Math.max(0, toNumber(row.unit_price));
    const plannedAmount = round2(plannedQty * unitPrice);
    const estimate = estimateByItemId.get(row.id);
    const materialCatalogId = estimate?.materialCatalogId ?? "";
    const linkedMaterial = materialCatalogId ? materialCatalogById.get(materialCatalogId) : undefined;
    const materialQuantity = round3(
      estimate?.materialQuantity === null || estimate?.materialQuantity === undefined
        ? plannedQty
        : estimate.materialQuantity
    );
    const materialCost = linkedMaterial
      ? round2(materialQuantity * linkedMaterial.unitPrice)
      : estimate?.materialCost ?? 0;
    const laborCost = estimate?.laborCost ?? 0;
    const predictedTotalCost = round2(materialCost + laborCost);
    const predictedMargin = round2(plannedAmount - predictedTotalCost);
    const displayCode =
      itemType === "subitem"
        ? `${String(row.sub_label ?? "").toUpperCase()})`
        : String(row.code ?? "").trim();
    const categoryId = categoryByItemId.get(row.id) ?? null;
    const categoryInfo = categoryId ? categoryInfoById.get(categoryId) : null;

    return {
      id: row.id,
      itemType,
      isLeaf,
      displayCode: displayCode || "-",
      description: String(row.description ?? "").trim() || "Item",
      unit: String(row.unit ?? "-"),
      plannedQty,
      unitPrice,
      plannedAmount,
      materialCatalogId,
      materialName: linkedMaterial?.name ?? "",
      materialQuantity,
      materialUnitPrice: linkedMaterial?.unitPrice ?? 0,
      materialCost,
      laborCost,
      predictedTotalCost,
      predictedMargin,
      note: estimate?.note ?? "",
      categoryKey: categoryId ?? "__uncategorized__",
      categoryLabel: categoryInfo?.summaryLabel ?? "OTHER TOTAL:",
      categoryOrder: categoryInfo?.order ?? 999
    };
  });

  const editableRows = rows.filter((row) => row.isLeaf);
  const plannedTotal = round2(editableRows.reduce((acc, row) => acc + row.plannedAmount, 0));
  const materialTotal = round2(editableRows.reduce((acc, row) => acc + row.materialCost, 0));
  const laborTotal = round2(editableRows.reduce((acc, row) => acc + row.laborCost, 0));
  const predictedCostTotal = round2(materialTotal + laborTotal);
  const predictedMarginTotal = round2(plannedTotal - predictedCostTotal);

  const categoryTotalsMap = new Map<
    string,
    {
      order: number;
      label: string;
      planned: number;
      material: number;
      labor: number;
      total: number;
      margin: number;
    }
  >();
  for (const row of editableRows) {
    const current = categoryTotalsMap.get(row.categoryKey) ?? {
      order: row.categoryOrder,
      label: row.categoryLabel,
      planned: 0,
      material: 0,
      labor: 0,
      total: 0,
      margin: 0
    };
    current.planned = round2(current.planned + row.plannedAmount);
    current.material = round2(current.material + row.materialCost);
    current.labor = round2(current.labor + row.laborCost);
    current.total = round2(current.total + row.predictedTotalCost);
    current.margin = round2(current.margin + row.predictedMargin);
    categoryTotalsMap.set(row.categoryKey, current);
  }
  const categoryTotals = Array.from(categoryTotalsMap.values()).sort((a, b) => {
    const orderCompare = a.order - b.order;
    if (orderCompare !== 0) return orderCompare;
    return a.label.localeCompare(b.label);
  });

  const bomByMaterial = new Map<
    string,
    {
      id: string;
      name: string;
      unit: string;
      unitPrice: number;
      piecesPerUnit: number;
      piecesUnit: string;
      totalQuantity: number;
      totalCost: number;
      usedRows: number;
    }
  >();
  for (const row of editableRows) {
    if (!row.materialCatalogId) continue;
    const material = materialCatalogById.get(row.materialCatalogId);
    if (!material) continue;
    const current = bomByMaterial.get(row.materialCatalogId) ?? {
      id: material.id,
      name: material.name,
      unit: material.unit,
      unitPrice: material.unitPrice,
      piecesPerUnit: material.piecesPerUnit,
      piecesUnit: material.piecesUnit,
      totalQuantity: 0,
      totalCost: 0,
      usedRows: 0
    };
    current.totalQuantity = round3(current.totalQuantity + row.materialQuantity);
    current.totalCost = round2(current.totalCost + row.materialCost);
    current.usedRows += 1;
    bomByMaterial.set(row.materialCatalogId, current);
  }
  const bomRows = Array.from(bomByMaterial.values()).sort((a, b) => a.name.localeCompare(b.name));
  const bomCostTotal = round2(bomRows.reduce((acc, row) => acc + row.totalCost, 0));
  const linkedRowsCount = editableRows.filter((row) => row.materialCatalogId).length;
  const manualRowsCount = editableRows.length - linkedRowsCount;

  const money = (value: number) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  const qty = (value: number, fractionDigits = 2) =>
    formatAmount(value, {
      format: settings.amount_format,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits
    });

  return (
    <section className="space-y-5 overflow-x-hidden">
      <CostSheetsModuleTabs />

      <div className="row-between">
        <div>
          <h2 className="section-title">Estimated cost</h2>
          <p className="section-subtitle">Auto-calculation of the cost of materials via the catalog + the cost of workers according to the items of the bill of quantities.
          </p>
        </div>
        <div className="row">
          <Link href={`/cost-sheets/bom?costSheetId=${encodeURIComponent(selectedCostSheetId)}`} className="button secondary">
            Complete bill of materials
          </Link>
          <Link href="/material-prices" className="button secondary">Material prices
          </Link>
          <Link href="/cost-sheets" className="button secondary">Back to the spendthrifts
          </Link>
          <Link href="/cost-sheets/progress" className="button secondary">Incomplete items
          </Link>
        </div>
      </div>

      {errorMessage ? (
        <article className="card border border-red-200 bg-red-50">
          <p className="danger">{decodeURIComponent(errorMessage)}</p>
        </article>
      ) : null}

      {materialCatalogError ? (
        <article className="card border border-red-200 bg-red-50">
          <p className="danger">The material catalog is not available ({materialCatalogError.message}). Start the DB migration:
            <code className="ml-1">20260312_material_price_catalog.sql</code>
          </p>
        </article>
      ) : null}

      <article className="card">
        <div className="space-y-3">
          <div>
            <h3 className="section-title">Bill of quantities</h3>
            <p className="section-subtitle">As soon as you open the tab, you immediately get a list of all expenses. The selection change is displayed automatically.
            </p>
          </div>
          {allCostSheets.length > 0 ? (
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[320px] flex-1">
                <AutoSubmitSelect
                  label="Bill of quantities"
                  name="costSheetId"
                  defaultValue={selectedCostSheetId}
                  formClassName="w-full"
                  selectClassName="w-full"
                  options={allCostSheets.map((sheet) => ({
                    value: sheet.id,
                    label: `${sheet.name} (${(sheet.projects as { name?: string } | null)?.name ?? "-"})`
                  }))}
                />
              </div>
              <Link href="/cost-sheets/estimates" className="button secondary">
                Reset
              </Link>
            </div>
          ) : (
            <p className="small">There are no spenders available.</p>
          )}
        </div>
      </article>

      {!selectedCostSheet ? (
        <article className="card">
          <p className="small">There are no expense accounts to display. First, create at least one expense report.</p>
        </article>
      ) : null}

      {selectedCostSheet && estimatesTableError ? (
        <article className="card border border-red-200 bg-red-50">
          <p className="danger">The table of estimated costs is not available ({estimatesTableError}). Start DB migrations:
            <code className="ml-1">20260312_cost_sheet_item_estimates.sql</code>
            <code className="ml-1">20260312_material_price_catalog.sql</code>
          </p>
        </article>
      ) : null}

      {selectedCostSheet && !estimatesTableError ? (
        <>
          <div className="stat-grid">
            <article className="stat-card">
              <p className="stat-label">Budgeted Revenue (BoQ)</p>
              <p className="stat-value">{money(plannedTotal)}</p>
              <p className="stat-meta">Quantity x units. price from the cost book</p>
            </article>
            <article className="stat-card">
              <p className="stat-label">Estimated cost of materials</p>
              <p className="stat-value">{money(materialTotal)}</p>
              <p className="stat-meta">{`Related materials: ${linkedRowsCount} items`}</p>
            </article>
            <article className="stat-card">
              <p className="stat-label">Estimated cost of workers</p>
              <p className="stat-value">{money(laborTotal)}</p>
              <p className="stat-meta">Manual entry by item</p>
            </article>
            <article className="stat-card">
              <p className="stat-label">Estimated margin</p>
              <p className="stat-value">{money(predictedMarginTotal)}</p>
              <p className="stat-meta">{`Total prev. expense: ${money(predictedCostTotal)}`}</p>
            </article>
          </div>

          <form action={saveCostSheetEstimates} className="card space-y-4 overflow-hidden">
            <input type="hidden" name="project_id" value={selectedProjectId || selectedCostSheet.project_id} />
            <input type="hidden" name="cost_sheet_id" value={selectedCostSheet.id} />
            <div className="row-between">
              <div>
                <h3 className="section-title">Entry by item</h3>
              </div>
              <div className="row items-center gap-2">
                <a
                  href={`/api/cost-sheets/estimates/export?costSheetId=${selectedCostSheet.id}&format=xlsx`}
                  className="button secondary"
                >
                  Export XLSX
                </a>
                <a
                  href={`/api/cost-sheets/estimates/export?costSheetId=${selectedCostSheet.id}&format=csv`}
                  className="button secondary"
                >
                  Export CSV
                </a>
                <button type="submit">Save estimated costs</button>
              </div>
            </div>
            <CostSheetEstimatesTable
              projectId={selectedProjectId || selectedCostSheet.project_id}
              costSheetId={selectedCostSheet.id}
              rows={rows}
              materialCatalog={materialCatalog.map((material) => ({
                id: material.id,
                name: String(material.name ?? "").trim() || "Material",
                icon: String(material.icon_key ?? "").trim() || "generic",
                unit: String(material.unit ?? "").trim() || "kom",
                unitPrice: Math.max(0, toNumber(material.unit_price)),
                isActive: material.is_active !== false
              }))}
              amountFormat={settings.amount_format}
              currency={settings.default_currency}
            />
          </form>

          <article className="card overflow-hidden">
            <div className="row-between">
              <div>
                <h3 className="section-title">Totals by category</h3>
                <p className="section-subtitle">Estimated costs and margin classified by bill of quantities categories.
                </p>
              </div>
            </div>
            <div className="table-wrap">
              <table className="app-table min-w-[1200px]">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th className="text-right">Income plan</th>
                    <th className="text-right">Estimated materials</th>
                    <th className="text-right">Estimated labor</th>
                    <th className="text-right">Total prev. charge</th>
                    <th className="text-right">Prev. margin</th>
                  </tr>
                </thead>
                <tbody>
                  {categoryTotals.map((row) => (
                    <tr key={`${row.order}-${row.label}`}>
                      <td className="font-semibold text-slate-900">{row.label}</td>
                      <td className="num">{money(row.planned)}</td>
                      <td className="num">{money(row.material)}</td>
                      <td className="num">{money(row.labor)}</td>
                      <td className="num">{money(row.total)}</td>
                      <td className={`num font-semibold ${row.margin >= 0 ? "text-emerald-700" : "text-red-700"}`}>
                        {money(row.margin)}
                      </td>
                    </tr>
                  ))}
                  {categoryTotals.length === 0 ? <EmptyTableStateRow colSpan={6} /> : null}
                </tbody>
                {categoryTotals.length > 0 ? (
                  <tfoot>
                    <tr className="bg-slate-100">
                      <td className="px-4 py-3 text-sm font-semibold text-slate-900">TOTAL</td>
                      <td className="px-4 py-3 text-right text-sm font-semibold text-slate-900">
                        {money(plannedTotal)}
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-semibold text-slate-900">
                        {money(materialTotal)}
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-semibold text-slate-900">
                        {money(laborTotal)}
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-semibold text-slate-900">
                        {money(predictedCostTotal)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right text-sm font-semibold ${
                          predictedMarginTotal >= 0 ? "text-emerald-700" : "text-red-700"
                        }`}
                      >
                        {money(predictedMarginTotal)}
                      </td>
                    </tr>
                  </tfoot>
                ) : null}
              </table>
            </div>
          </article>

          <article className="card overflow-hidden">
            <div className="row-between">
              <div>
                <h3 className="section-title">BOM (Bill of Materials)</h3>
                <p className="section-subtitle">Total required quantity and cost classified by materials.
                </p>
              </div>
              <p className="small">{`Related Items: ${linkedRowsCount} | Unaffiliated: ${manualRowsCount}`}</p>
            </div>
            <div className="table-wrap">
              <table className="app-table min-w-[1050px]">
                <thead>
                  <tr>
                    <th>Material</th>
                    <th>Unit</th>
                    <th className="text-right">Total quantity</th>
                    <th className="text-right">Price/JM</th>
                    <th className="text-right">Total cost</th>
                    <th>Ratio</th>
                    <th className="text-right">Estimated quantity</th>
                    <th className="text-right">Used in items</th>
                  </tr>
                </thead>
                <tbody>
                  {bomRows.map((row) => {
                    const piecesTotal =
                      row.piecesPerUnit > 0 ? round2(row.totalQuantity * row.piecesPerUnit) : null;
                    return (
                      <tr key={row.id}>
                        <td className="font-medium text-slate-900">{row.name}</td>
                        <td>{row.unit}</td>
                        <td className="num">{qty(row.totalQuantity, 3)}</td>
                        <td className="num">{money(row.unitPrice)}</td>
                        <td className="num font-semibold text-slate-900">{money(row.totalCost)}</td>
                        <td>{`kom/${row.piecesUnit}`}</td>
                        <td className="num">{piecesTotal !== null ? qty(piecesTotal, 2) : "-"}</td>
                        <td className="num">{row.usedRows}</td>
                      </tr>
                    );
                  })}
                  {bomRows.length === 0 ? (
                    <EmptyTableStateRow
                      colSpan={8}
                      message="There are no related materials. Select the material in the items and save."
                    />
                  ) : null}
                </tbody>
              </table>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <p className="small">{`BOM material total: ${money(bomCostTotal)}`}</p>
              <p className="small">
                {manualRowsCount > 0
                  ? "Some of the items do not have an associated material, so their material cost is not in the BOM grouping."
                  : "All material items are linked through the catalog."}
              </p>
            </div>
          </article>
        </>
      ) : null}
    </section>
  );
}
