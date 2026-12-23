"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { ASSET_CATEGORY_SLUGS } from "@/lib/assets-categories";
import { requireAdmin, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { setSuccessToast } from "@/lib/toast";

const ASSET_STATUSES = new Set(["active", "inactive", "sold", "damaged"]);

function parsePositiveNumber(raw: FormDataEntryValue | null, fallback = 0) {
  const value = Number(raw ?? fallback);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, value);
}

function parseCategory(raw: FormDataEntryValue | null) {
  const value = String(raw ?? "").trim();
  if (!ASSET_CATEGORY_SLUGS.includes(value)) return null;
  return value;
}

function parseStatus(raw: FormDataEntryValue | null) {
  const value = String(raw ?? "active").trim();
  if (!ASSET_STATUSES.has(value)) return "active";
  return value;
}

export async function createAssetItem(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const category = parseCategory(formData.get("category"));
  const name = String(formData.get("name") ?? "").trim();
  if (!category || !name) return;

  const supabase = await createClient();
  const payload = {
    category,
    project_id: String(formData.get("project_id") ?? "").trim() || null,
    name,
    unit: String(formData.get("unit") ?? "kom").trim() || "kom",
    quantity: parsePositiveNumber(formData.get("quantity"), 1),
    unit_price: parsePositiveNumber(formData.get("unit_price"), 0),
    status: parseStatus(formData.get("status")),
    purchase_date: String(formData.get("purchase_date") ?? "").trim() || null,
    note: String(formData.get("note") ?? "").trim() || null,
    created_by: user.id
  };

  const { data: created, error } = await supabase
    .from("asset_items")
    .insert(payload)
    .select("id")
    .single();
  if (error) {
    await setSuccessToast(`Spremanje nije uspjelo: ${error.message}`);
    revalidatePath(`/assets/${category}`);
    return;
  }

  await writeAuditLog({
    userId: user.id,
    entity: "asset_item",
    entityId: created?.id ?? null,
    action: "create",
    payload
  });

  await setSuccessToast("Stavka imovine je spremljena.");
  revalidatePath("/assets");
  revalidatePath(`/assets/${category}`);
  revalidatePath("/dashboard");
}

export async function updateAssetItem(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const id = String(formData.get("id") ?? "").trim();
  const category = parseCategory(formData.get("category"));
  const name = String(formData.get("name") ?? "").trim();
  if (!id || !category || !name) return;

  const supabase = await createClient();
  const payload = {
    project_id: String(formData.get("project_id") ?? "").trim() || null,
    name,
    unit: String(formData.get("unit") ?? "kom").trim() || "kom",
    quantity: parsePositiveNumber(formData.get("quantity"), 1),
    unit_price: parsePositiveNumber(formData.get("unit_price"), 0),
    status: parseStatus(formData.get("status")),
    purchase_date: String(formData.get("purchase_date") ?? "").trim() || null,
    note: String(formData.get("note") ?? "").trim() || null
  };

  const { error } = await supabase.from("asset_items").update(payload).eq("id", id);
  if (error) {
    await setSuccessToast(`Ažuriranje nije uspjelo: ${error.message}`);
    revalidatePath(`/assets/${category}`);
    return;
  }

  await writeAuditLog({
    userId: user.id,
    entity: "asset_item",
    entityId: id,
    action: "update",
    payload: { category, ...payload }
  });

  await setSuccessToast("Stavka imovine je ažurirana.");
  revalidatePath("/assets");
  revalidatePath(`/assets/${category}`);
  revalidatePath("/dashboard");
}

export async function deleteAssetItem(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const id = String(formData.get("id") ?? "").trim();
  const category = parseCategory(formData.get("category"));
  if (!id || !category) return;

  const supabase = await createClient();
  const { error } = await supabase.from("asset_items").delete().eq("id", id);
  if (error) {
    await setSuccessToast(`Brisanje nije uspjelo: ${error.message}`);
    revalidatePath(`/assets/${category}`);
    return;
  }

  await writeAuditLog({
    userId: user.id,
    entity: "asset_item",
    entityId: id,
    action: "delete",
    payload: { category }
  });

  await setSuccessToast("Stavka imovine je obrisana.");
  revalidatePath("/assets");
  revalidatePath(`/assets/${category}`);
  revalidatePath("/dashboard");
}
