"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireUser } from "@/lib/auth";
import {
  formatEstimateSaveErrorMessage,
  parseEstimateAmount,
  parseEstimateQuantity,
  saveCostSheetEstimateDrafts
} from "@/lib/cost-sheets/estimates";
import { createClient } from "@/lib/supabase/server";
import { setSuccessToast } from "@/lib/toast";

function redirectWithError(projectId: string, costSheetId: string, message: string): never {
  const params = new URLSearchParams();
  if (projectId) params.set("projectId", projectId);
  if (costSheetId) params.set("costSheetId", costSheetId);
  params.set("error", message);
  redirect(`/cost-sheets/estimates?${params.toString()}`);
}

export async function saveCostSheetEstimates(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();

  const projectId = String(formData.get("project_id") ?? "").trim();
  const costSheetId = String(formData.get("cost_sheet_id") ?? "").trim();
  const itemIds = formData
    .getAll("item_id")
    .map((value) => String(value ?? "").trim())
    .filter(Boolean);

  if (!costSheetId || itemIds.length === 0) {
    redirectWithError(projectId, costSheetId, "Nedostaje troskovnik ili stavke za spremanje.");
  }

  try {
    await saveCostSheetEstimateDrafts({
      supabase,
      userId: user.id,
      projectId,
      costSheetId,
      items: Array.from(new Set(itemIds)).map((itemId) => {
        const materialCatalogId = String(formData.get(`material_catalog_${itemId}`) ?? "").trim() || null;
        return {
          itemId,
          materialCatalogId,
          materialQuantity: materialCatalogId ? parseEstimateQuantity(formData.get(`material_qty_${itemId}`)) : null,
          laborCost: parseEstimateAmount(formData.get(`labor_cost_${itemId}`)),
          note: String(formData.get(`note_${itemId}`) ?? "").trim() || null
        };
      })
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : formatEstimateSaveErrorMessage("Nepoznata greska.");
    redirectWithError(projectId, costSheetId, message);
  }

  await setSuccessToast("Predvideni troskovi su spremljeni.");
  revalidatePath("/cost-sheets/estimates");
  revalidatePath("/material-prices");
  revalidatePath("/dashboard");
  revalidatePath("/projects");

  const params = new URLSearchParams();
  if (projectId) params.set("projectId", projectId);
  params.set("costSheetId", costSheetId);
  redirect(`/cost-sheets/estimates?${params.toString()}`);
}
