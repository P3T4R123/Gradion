import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { checkApiRateLimit, logDownload } from "@/lib/api-guard";
import { writeAuditLog } from "@/lib/audit";
import { rowsToCsv } from "@/lib/cost-sheets/io";
import { materialIconEmoji } from "@/lib/material-icons";
import { createClient, getRequestUser } from "@/lib/supabase/server";

export const runtime = "nodejs";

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
};

type CategoryInfo = {
  order: number;
  summaryLabel: string;
};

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

function normalizeItemType(value: string | null): ItemType {
  if (value === "category" || value === "section" || value === "subitem") {
    return value;
  }
  return "item";
}

function categoryPrefix(code: string, fallbackOrder: number) {
  const cleaned = String(code ?? "").trim();
  if (!cleaned) return `${fallbackOrder}.`;
  return cleaned.endsWith(".") ? cleaned : `${cleaned}.`;
}

function categorySummaryLabel(code: string | null, description: string | null, fallbackOrder: number) {
  const desc = String(description ?? "Kategorija").trim().toUpperCase();
  return `${categoryPrefix(String(code ?? ""), fallbackOrder)} ${desc} UKUPNO:`;
}

function buildCategoryMap(items: CostSheetItemRow[]) {
  const sortedItems = [...items].sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0));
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

async function assertAdmin() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await getRequestUser(supabase);
  if (!user) return { allowed: false, userId: null as string | null };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  return {
    allowed: profile?.role === "admin" || profile?.role === "voditelj",
    userId: user.id
  };
}

function safeFilename(base: string) {
  const cleaned = String(base ?? "")
    .replace(/[^\w\d-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 72);
  return cleaned || "predvideni-trosak";
}

export async function GET(request: Request) {
  const auth = await assertAdmin();
  if (!auth.allowed || !auth.userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rateLimit = await checkApiRateLimit({
    userId: auth.userId,
    endpoint: "/api/cost-sheets/estimates/export",
    maxRequests: 30,
    windowSeconds: 60
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter ?? 60) } }
    );
  }

  const url = new URL(request.url);
  const costSheetId = String(url.searchParams.get("costSheetId") ?? "").trim();
  if (!costSheetId) {
    return NextResponse.json({ error: "Missing costSheetId" }, { status: 400 });
  }
  const formatRaw = String(url.searchParams.get("format") ?? "xlsx").toLowerCase();
  const format = formatRaw === "csv" ? "csv" : "xlsx";

  const supabase = await createClient();

  const { data: sheet, error: sheetError } = await supabase
    .from("cost_sheets")
    .select("id, name, status, project_id, projects(name)")
    .eq("id", costSheetId)
    .single();
  if (sheetError || !sheet) {
    return NextResponse.json({ error: sheetError?.message ?? "Cost sheet not found" }, { status: 404 });
  }

  const { data: items, error: itemsError } = await supabase
    .from("cost_sheet_items")
    .select("id, position, item_type, parent_item_id, code, sub_label, description, unit, quantity, unit_price")
    .eq("cost_sheet_id", costSheetId)
    .is("deleted_at", null)
    .order("position", { ascending: true });
  if (itemsError) {
    return NextResponse.json({ error: itemsError.message }, { status: 500 });
  }

  const itemRows = (items ?? []) as CostSheetItemRow[];
  const itemIds = itemRows.map((item) => item.id);

  const { data: estimateRows, error: estimatesError } =
    itemIds.length > 0
      ? await supabase
          .from("cost_sheet_item_estimates")
          .select("cost_sheet_item_id, material_catalog_id, material_quantity, labor_cost, note")
          .in("cost_sheet_item_id", itemIds)
      : { data: [], error: null };
  if (estimatesError) {
    return NextResponse.json({ error: estimatesError.message }, { status: 500 });
  }

  const selectedMaterialIds = Array.from(
    new Set(
      (estimateRows ?? [])
        .map((row) => String(row.material_catalog_id ?? "").trim())
        .filter(Boolean)
    )
  );

  const { data: materialRows, error: materialError } =
    selectedMaterialIds.length > 0
      ? await supabase
          .from("material_price_catalog")
          .select("id, name, icon_key, unit, unit_price, pieces_per_unit, pieces_unit")
          .in("id", selectedMaterialIds)
      : { data: [], error: null };
  if (materialError) {
    return NextResponse.json({ error: materialError.message }, { status: 500 });
  }

  const materialById = new Map(
    ((materialRows ?? []) as MaterialCatalogRow[]).map((row) => [
      row.id,
      {
        id: row.id,
        name: String(row.name ?? "").trim() || "Materijal",
        iconKey: String(row.icon_key ?? "").trim() || "generic",
        unit: String(row.unit ?? "").trim() || "kom",
        unitPrice: Math.max(0, toNumber(row.unit_price)),
        piecesPerUnit: Math.max(0, toNumber(row.pieces_per_unit)),
        piecesUnit: String(row.pieces_unit ?? "").trim() || String(row.unit ?? "").trim() || "kom"
      }
    ])
  );

  const estimateByItemId = new Map(
    ((estimateRows ?? []) as EstimateRow[]).map((row) => [
      row.cost_sheet_item_id,
      {
        materialCatalogId: String(row.material_catalog_id ?? "").trim() || "",
        materialQuantity:
          row.material_quantity === null || row.material_quantity === undefined
            ? null
            : Math.max(0, toNumber(row.material_quantity)),
        laborCost: Math.max(0, toNumber(row.labor_cost)),
        note: String(row.note ?? "")
      }
    ])
  );

  const subitemParentIds = new Set(
    itemRows
      .filter((row) => normalizeItemType(row.item_type) === "subitem" && row.parent_item_id)
      .map((row) => row.parent_item_id as string)
  );
  const { categoryByItemId, categoryInfoById } = buildCategoryMap(itemRows);

  const lineRows = itemRows
    .map((row) => {
      const itemType = normalizeItemType(row.item_type);
      const isLeaf = itemType === "subitem" || (itemType === "item" && !subitemParentIds.has(row.id));
      if (!isLeaf) return null;

      const plannedQty = Math.max(0, toNumber(row.quantity));
      const unitPrice = Math.max(0, toNumber(row.unit_price));
      const plannedAmount = round2(plannedQty * unitPrice);
      const estimate = estimateByItemId.get(row.id);
      const materialCatalogId = estimate?.materialCatalogId ?? "";
      const material = materialCatalogId ? materialById.get(materialCatalogId) : undefined;
      const materialQuantity = round3(
        estimate?.materialQuantity === null || estimate?.materialQuantity === undefined
          ? plannedQty
          : estimate.materialQuantity
      );
      const materialCost = material ? round2(materialQuantity * material.unitPrice) : 0;
      const laborCost = estimate?.laborCost ?? 0;
      const predictedTotalCost = round2(materialCost + laborCost);
      const predictedMargin = round2(plannedAmount - predictedTotalCost);
      const categoryId = categoryByItemId.get(row.id) ?? null;
      const categoryInfo = categoryId ? categoryInfoById.get(categoryId) : null;
      const displayCode =
        itemType === "subitem"
          ? `${String(row.sub_label ?? "").toUpperCase()})`
          : String(row.code ?? "").trim();

      return {
        line_no: Number(row.position ?? 0),
        code: displayCode || "-",
        description: String(row.description ?? "").trim() || "Stavka",
        unit: String(row.unit ?? "kom"),
        planned_qty: plannedQty,
        unit_price: unitPrice,
        planned_amount: plannedAmount,
        material: material ? `${materialIconEmoji(material.iconKey)} ${material.name}` : "-",
        material_unit: material?.unit ?? "-",
        material_qty: material ? materialQuantity : 0,
        material_unit_price: material?.unitPrice ?? 0,
        material_cost: materialCost,
        labor_cost: laborCost,
        predicted_total_cost: predictedTotalCost,
        predicted_margin: predictedMargin,
        note: estimate?.note ?? "",
        category_order: categoryInfo?.order ?? 999,
        category_label: categoryInfo?.summaryLabel ?? "OSTALO UKUPNO:",
        material_catalog_id: materialCatalogId
      };
    })
    .filter((row) => row !== null)
    .sort((a, b) => a.line_no - b.line_no);

  const totals = lineRows.reduce(
    (acc, row) => {
      acc.planned += row.planned_amount;
      acc.material += row.material_cost;
      acc.labor += row.labor_cost;
      acc.predicted += row.predicted_total_cost;
      acc.margin += row.predicted_margin;
      return acc;
    },
    { planned: 0, material: 0, labor: 0, predicted: 0, margin: 0 }
  );

  const recapMap = new Map<string, { order: number; category: string; amount: number }>();
  for (const row of lineRows) {
    const current = recapMap.get(row.category_label) ?? {
      order: row.category_order,
      category: row.category_label,
      amount: 0
    };
    current.amount = round2(current.amount + row.predicted_total_cost);
    recapMap.set(row.category_label, current);
  }
  const recapRows = Array.from(recapMap.values()).sort((a, b) => {
    const orderCmp = a.order - b.order;
    if (orderCmp !== 0) return orderCmp;
    return a.category.localeCompare(b.category);
  });

  const bomMap = new Map<
    string,
    {
      material: string;
      unit: string;
      total_quantity: number;
      unit_price: number;
      total_cost: number;
      pieces_per_unit: number;
      pieces_unit: string;
    }
  >();
  for (const row of lineRows) {
    if (!row.material_catalog_id) continue;
    const material = materialById.get(row.material_catalog_id);
    if (!material) continue;
    const key = row.material_catalog_id;
    const current = bomMap.get(key) ?? {
      material: `${materialIconEmoji(material.iconKey)} ${material.name}`,
      unit: material.unit,
      total_quantity: 0,
      unit_price: material.unitPrice,
      total_cost: 0,
      pieces_per_unit: material.piecesPerUnit,
      pieces_unit: material.piecesUnit
    };
    current.total_quantity = round3(current.total_quantity + row.material_qty);
    current.total_cost = round2(current.total_cost + row.material_cost);
    bomMap.set(key, current);
  }
  const bomRows = Array.from(bomMap.values()).sort((a, b) => a.material.localeCompare(b.material));

  const baseName = safeFilename(`${sheet.name}-predvideni-trosak`);

  if (format === "csv") {
    const csvRows = lineRows.map((row) => ({
      line_no: row.line_no,
      code: row.code,
      description: row.description,
      unit: row.unit,
      planned_qty: row.planned_qty,
      unit_price: row.unit_price,
      planned_amount: row.planned_amount,
      material: row.material,
      material_unit: row.material_unit,
      material_qty: row.material_qty,
      material_unit_price: row.material_unit_price,
      material_cost: row.material_cost,
      labor_cost: row.labor_cost,
      predicted_total_cost: row.predicted_total_cost,
      predicted_margin: row.predicted_margin,
      note: row.note,
      category: row.category_label
    }));
    const csv = rowsToCsv(csvRows);

    await Promise.all([
      logDownload({
        userId: auth.userId,
        endpoint: "/api/cost-sheets/estimates/export",
        params: { costSheetId, format: "csv" }
      }),
      writeAuditLog({
        userId: auth.userId,
        entity: "cost_sheet",
        entityId: costSheetId,
        action: "export_estimates_csv"
      })
    ]);

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${baseName}.csv"`
      }
    });
  }

  const workbook = XLSX.utils.book_new();
  const headerSheet = XLSX.utils.json_to_sheet([
    {
      cost_sheet: String(sheet.name ?? ""),
      project: String((sheet.projects as { name?: string } | null)?.name ?? ""),
      status: String(sheet.status ?? "draft"),
      exported_at: new Date().toISOString()
    }
  ]);
  const linesSheet = XLSX.utils.json_to_sheet(
    lineRows.map((row) => ({
      line_no: row.line_no,
      code: row.code,
      description: row.description,
      unit: row.unit,
      planned_qty: row.planned_qty,
      unit_price: row.unit_price,
      planned_amount: row.planned_amount,
      material: row.material,
      material_unit: row.material_unit,
      material_qty: row.material_qty,
      material_unit_price: row.material_unit_price,
      material_cost: row.material_cost,
      labor_cost: row.labor_cost,
      predicted_total_cost: row.predicted_total_cost,
      predicted_margin: row.predicted_margin,
      note: row.note,
      category: row.category_label
    }))
  );
  const recapSheet = XLSX.utils.json_to_sheet(recapRows);
  const bomSheet = XLSX.utils.json_to_sheet(bomRows);
  const summarySheet = XLSX.utils.json_to_sheet([
    {
      planned_total: round2(totals.planned),
      material_total: round2(totals.material),
      labor_total: round2(totals.labor),
      predicted_total: round2(totals.predicted),
      margin_total: round2(totals.margin)
    }
  ]);

  XLSX.utils.book_append_sheet(workbook, headerSheet, "HEADER");
  XLSX.utils.book_append_sheet(workbook, linesSheet, "STAVKE");
  XLSX.utils.book_append_sheet(workbook, recapSheet, "REKAP");
  XLSX.utils.book_append_sheet(workbook, bomSheet, "BOM");
  XLSX.utils.book_append_sheet(workbook, summarySheet, "SUMMARY");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

  await Promise.all([
    logDownload({
      userId: auth.userId,
      endpoint: "/api/cost-sheets/estimates/export",
      params: { costSheetId, format: "xlsx" }
    }),
    writeAuditLog({
      userId: auth.userId,
      entity: "cost_sheet",
      entityId: costSheetId,
      action: "export_estimates_xlsx"
    })
  ]);

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${baseName}.xlsx"`
    }
  });
}
