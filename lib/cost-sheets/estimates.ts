import { writeAuditLog } from "@/lib/audit";
import { createClient } from "@/lib/supabase/server";

export type CostSheetEstimateDraft = {
  itemId: string;
  materialCatalogId: string | null;
  materialQuantity: number | null;
  laborCost: number;
  note: string | null;
};

type SaveCostSheetEstimatesArgs = {
  supabase?: Awaited<ReturnType<typeof createClient>>;
  userId: string;
  projectId: string;
  costSheetId: string;
  items: CostSheetEstimateDraft[];
};

function roundAmount(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function roundQuantity(value: number) {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function parseEstimateAmount(value: FormDataEntryValue | string | number | null | undefined) {
  const raw = String(value ?? "").trim();
  if (!raw) return 0;
  const normalized = raw.replace(/\s+/g, "").replace(",", ".");
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return roundAmount(parsed);
}

export function parseEstimateQuantity(value: FormDataEntryValue | string | number | null | undefined) {
  const raw = String(value ?? "").trim();
  if (!raw) return 0;
  const normalized = raw.replace(/\s+/g, "").replace(",", ".");
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return roundQuantity(parsed);
}

export function formatEstimateSaveErrorMessage(message: string) {
  const normalized = String(message ?? "").trim();
  if (!normalized) {
    return "Spremanje predvidenih troskova nije uspjelo.";
  }
  const hint = normalized.toLowerCase().includes("material_catalog_id")
    ? " Pokreni DB migraciju 20260312_material_price_catalog.sql."
    : "";
  return `Spremanje predvidenih troskova nije uspjelo: ${normalized}${hint}`;
}

export async function saveCostSheetEstimateDrafts({
  supabase: providedSupabase,
  userId,
  projectId,
  costSheetId,
  items
}: SaveCostSheetEstimatesArgs) {
  const supabase = providedSupabase ?? (await createClient());
  const uniqueItems = Array.from(
    new Map(
      items
        .map((item) => {
          const materialCatalogId = String(item.materialCatalogId ?? "").trim() || null;
          return {
            itemId: String(item.itemId ?? "").trim(),
            materialCatalogId,
            materialQuantity: materialCatalogId ? parseEstimateQuantity(item.materialQuantity) : null,
            laborCost: parseEstimateAmount(item.laborCost),
            note: String(item.note ?? "").trim() || null
          };
        })
        .filter((item) => item.itemId)
        .map((item) => [item.itemId, item])
    ).values()
  );

  if (!costSheetId || uniqueItems.length === 0) {
    throw new Error("Nedostaje troskovnik ili stavke za spremanje.");
  }

  const selectedMaterialIds = Array.from(
    new Set(uniqueItems.map((item) => item.materialCatalogId).filter(Boolean))
  ) as string[];
  const materialUnitPriceById = new Map<string, number>();

  if (selectedMaterialIds.length > 0) {
    const { data: materialRows } = await supabase
      .from("material_price_catalog")
      .select("id, unit_price")
      .in("id", selectedMaterialIds);

    for (const row of materialRows ?? []) {
      materialUnitPriceById.set(row.id, parseEstimateAmount(row.unit_price));
    }
  }

  const rows = uniqueItems.map((item) => {
    const materialUnitPrice = item.materialCatalogId
      ? materialUnitPriceById.get(item.materialCatalogId) ?? null
      : null;
    const materialCost =
      item.materialCatalogId && materialUnitPrice !== null && item.materialQuantity !== null
        ? roundAmount(item.materialQuantity * materialUnitPrice)
        : 0;

    return {
      cost_sheet_item_id: item.itemId,
      material_catalog_id: item.materialCatalogId,
      material_quantity: item.materialQuantity,
      material_cost: materialCost,
      labor_cost: item.laborCost,
      note: item.note,
      updated_by: userId,
      updated_at: new Date().toISOString()
    };
  });

  const { error } = await supabase
    .from("cost_sheet_item_estimates")
    .upsert(rows, { onConflict: "cost_sheet_item_id" });

  if (error) {
    throw new Error(formatEstimateSaveErrorMessage(error.message));
  }

  await writeAuditLog({
    userId,
    entity: "cost_sheet",
    entityId: costSheetId,
    action: "save_estimates",
    payload: {
      project_id: projectId || null,
      rows: rows.length,
      linked_materials: rows.filter((row) => Boolean(row.material_catalog_id)).length
    }
  });

  return {
    rowsSaved: rows.length,
    linkedMaterials: rows.filter((row) => Boolean(row.material_catalog_id)).length
  };
}
