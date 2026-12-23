"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireUser } from "@/lib/auth";
import {
  buildCostSheetTemplateItems,
  isCostSheetTemplateKey
} from "@/lib/cost-sheet-templates";
import { createClient } from "@/lib/supabase/server";
import { setSuccessToast } from "@/lib/toast";

export async function createCostSheet(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();

  const supabase = await createClient();
  const project_id = String(formData.get("project_id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  const statusRaw = String(formData.get("status") ?? "draft").trim();
  const status = statusRaw === "final" ? "final" : "draft";
  const templateKeyRaw = String(formData.get("template_key") ?? "").trim();

  if (!project_id || !name) {
    redirect("/cost-sheets?error=Select+a+project+and+enter+a+name.");
  }

  const { data: created, error } = await supabase
    .from("cost_sheets")
    .insert({
      project_id,
      name,
      notes: notes || null,
      status,
      created_by: user.id
    })
    .select("id")
    .single();

  if (error) {
    const isRlsError = error.message.toLowerCase().includes("row-level security policy");
    const hint = error.message.includes("does not exist")
      ? " Run migration db/migrations/20260213_cost_sheets.sql in Supabase SQL Editor."
      : isRlsError
      ? " You do not have the right to create an invoice (admin policy). Check profiles.role and RLS policy."
      : "";
    redirect(`/cost-sheets?error=${encodeURIComponent(`Failed to create bill of quantities: ${error.message}. ${hint}`)}`);
  }

  if (created?.id && isCostSheetTemplateKey(templateKeyRaw)) {
    const templateRows = buildCostSheetTemplateItems(created.id, templateKeyRaw);
    if (templateRows.length > 0) {
      const { error: templateError } = await supabase.from("cost_sheet_items").insert(templateRows);
      if (templateError) {
        redirect(
          `/cost-sheets?error=${encodeURIComponent(
            `The bill of quantities was created, but the template was not entered: ${templateError.message}`
          )}`
        );
      }
    }
  }

  revalidatePath("/cost-sheets");
  revalidatePath("/projects");

  if (created?.id) {
    await setSuccessToast("The bill has been saved.");
    redirect(`/cost-sheets/${created.id}`);
  }

  redirect("/cost-sheets?error=Could+not+create+the+bill+of+quantities.");
}

export async function deleteCostSheet(formData: FormData) {
  await requireAdmin();
  const supabase = await createClient();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;

  await supabase.from("cost_sheets").delete().eq("id", id);
  await setSuccessToast("The bill has been deleted.");
  revalidatePath("/cost-sheets");
  revalidatePath("/projects");
}

export async function duplicateCostSheet(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;

  const { data: sourceSheet } = await supabase
    .from("cost_sheets")
    .select("project_id, name, notes")
    .eq("id", id)
    .single();

  if (!sourceSheet) return;

  const { data: copiedSheet } = await supabase
    .from("cost_sheets")
    .insert({
      project_id: sourceSheet.project_id,
      name: `${sourceSheet.name} (copy)`,
      notes: sourceSheet.notes,
      status: "draft",
      created_by: user.id
    })
    .select("id")
    .single();

  if (!copiedSheet) return;

  const { data: sourceItemsData } = await supabase
    .from("cost_sheet_items")
    .select("id, position, item_type, parent_item_id, sub_label, code, description, unit, quantity, unit_price")
    .eq("cost_sheet_id", id)
    .order("position", { ascending: true });

  const sourceItems = sourceItemsData ?? [];

  if (sourceItems.length > 0) {
    const idMap = new Map<string, string>();
    for (const item of sourceItems) {
      idMap.set(item.id, crypto.randomUUID());
    }

    const parentRows = sourceItems
      .filter((item) => item.item_type !== "subitem")
      .map((item) => ({
        id: idMap.get(item.id),
        cost_sheet_id: copiedSheet.id,
        position: item.position,
        item_type:
          item.item_type === "category" || item.item_type === "section" || item.item_type === "subitem"
            ? item.item_type
            : "item",
        parent_item_id: null,
        sub_label: null,
        code: item.code,
        description: item.description,
        unit: item.unit,
        quantity: item.quantity,
        unit_price: item.unit_price
      }));

    const subRows = sourceItems
      .filter((item) => item.item_type === "subitem")
      .map((item) => ({
        id: idMap.get(item.id),
        cost_sheet_id: copiedSheet.id,
        position: item.position,
        item_type: "subitem" as const,
        parent_item_id: item.parent_item_id ? idMap.get(item.parent_item_id) ?? null : null,
        sub_label: item.sub_label,
        code: item.code,
        description: item.description,
        unit: item.unit,
        quantity: item.quantity,
        unit_price: item.unit_price
      }));

    if (parentRows.length > 0) {
      await supabase.from("cost_sheet_items").insert(parentRows);
    }
    if (subRows.length > 0) {
      await supabase.from("cost_sheet_items").insert(subRows);
    }
  }

  revalidatePath("/cost-sheets");
  revalidatePath("/projects");
  await setSuccessToast("The bill of costs is duplicated.");
}
