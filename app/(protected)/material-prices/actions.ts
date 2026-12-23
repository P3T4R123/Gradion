"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { requireAdmin, requireUser } from "@/lib/auth";
import { normalizeMaterialIconKey } from "@/lib/material-icons";
import { normalizeMaterialUnit } from "@/lib/material-units";
import { createClient } from "@/lib/supabase/server";
import { setSuccessToast } from "@/lib/toast";

function clean(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

function parseAmount(value: FormDataEntryValue | null) {
  const raw = clean(value);
  if (!raw) return 0;
  const normalized = raw.replace(/\s+/g, "").replace(",", ".");
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round((parsed + Number.EPSILON) * 100) / 100;
}

function parseQuantity(value: FormDataEntryValue | null) {
  const raw = clean(value);
  if (!raw) return null;
  const normalized = raw.replace(/\s+/g, "").replace(",", ".");
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round((parsed + Number.EPSILON) * 1000) / 1000;
}

function optionalText(value: FormDataEntryValue | null) {
  return clean(value) || null;
}

function resolveSupplier(formData: FormData) {
  const custom = clean(formData.get("supplier_custom"));
  if (custom) return custom;
  const selected = clean(formData.get("supplier_select"));
  return selected || null;
}

function revalidateMaterialPages() {
  revalidatePath("/material-prices");
  revalidatePath("/cost-sheets/estimates");
  revalidatePath("/dashboard");
}

export async function createMaterialPrice(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();

  const name = clean(formData.get("name"));
  if (!name) return { ok: false };

  const unit = normalizeMaterialUnit(clean(formData.get("unit")), "kom");
  const piecesPerUnit = parseQuantity(formData.get("pieces_per_unit"));
  const piecesUnit =
    piecesPerUnit === null
      ? null
      : normalizeMaterialUnit(clean(formData.get("pieces_unit")), unit);

  const payload = {
    name,
    icon_key: normalizeMaterialIconKey(clean(formData.get("icon_key"))),
    unit,
    unit_price: parseAmount(formData.get("unit_price")),
    pieces_per_unit: piecesPerUnit,
    pieces_unit: piecesUnit,
    supplier: resolveSupplier(formData),
    source_url: optionalText(formData.get("source_url")),
    note: optionalText(formData.get("note")),
    is_active: true,
    created_by: user.id
  };

  const { data, error } = await supabase
    .from("material_price_catalog")
    .insert(payload)
    .select("id")
    .single();

  if (error) {
    await setSuccessToast(`Spremanje materijala nije uspjelo: ${error.message}`);
    revalidateMaterialPages();
    return { ok: false };
  }

  await writeAuditLog({
    userId: user.id,
    entity: "material_price_catalog",
    entityId: data?.id ?? null,
    action: "create",
    payload
  });

  await setSuccessToast("Materijal je spremljen.");
  revalidateMaterialPages();
  return { ok: true };
}

export async function updateMaterialPrice(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();

  const id = clean(formData.get("id"));
  const name = clean(formData.get("name"));
  if (!id || !name) return;

  const unit = normalizeMaterialUnit(clean(formData.get("unit")), "kom");
  const piecesPerUnit = parseQuantity(formData.get("pieces_per_unit"));
  const piecesUnit =
    piecesPerUnit === null
      ? null
      : normalizeMaterialUnit(clean(formData.get("pieces_unit")), unit);

  const payload = {
    name,
    icon_key: normalizeMaterialIconKey(clean(formData.get("icon_key"))),
    unit,
    unit_price: parseAmount(formData.get("unit_price")),
    pieces_per_unit: piecesPerUnit,
    pieces_unit: piecesUnit,
    supplier: resolveSupplier(formData),
    source_url: optionalText(formData.get("source_url")),
    note: optionalText(formData.get("note")),
    updated_at: new Date().toISOString()
  };

  const { error } = await supabase.from("material_price_catalog").update(payload).eq("id", id);
  if (error) {
    await setSuccessToast(`Azuriranje materijala nije uspjelo: ${error.message}`);
    revalidateMaterialPages();
    return;
  }

  await writeAuditLog({
    userId: user.id,
    entity: "material_price_catalog",
    entityId: id,
    action: "update",
    payload
  });

  await setSuccessToast("Materijal je azuriran.");
  revalidateMaterialPages();
}

export async function deleteMaterialPrice(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();

  const id = clean(formData.get("id"));
  if (!id) return;

  const { error } = await supabase.from("material_price_catalog").delete().eq("id", id);
  if (error) {
    await setSuccessToast(`Brisanje materijala nije uspjelo: ${error.message}`);
    revalidateMaterialPages();
    return;
  }

  await writeAuditLog({
    userId: user.id,
    entity: "material_price_catalog",
    entityId: id,
    action: "delete",
    payload: { id }
  });

  await setSuccessToast("Materijal je obrisan.");
  revalidateMaterialPages();
}
