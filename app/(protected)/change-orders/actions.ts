"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireUser } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { createClient } from "@/lib/supabase/server";
import { setSuccessToast } from "@/lib/toast";

export async function createChangeOrder(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();
  const project_id = String(formData.get("project_id") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const amount = Number(formData.get("amount") ?? 0);
  const statusRaw = String(formData.get("status") ?? "proposed");
  const status = ["proposed", "approved", "rejected"].includes(statusRaw) ? statusRaw : "proposed";
  const effective_date = String(formData.get("effective_date") ?? "").trim() || null;

  if (!project_id || !title) return;

  const { data: created } = await supabase
    .from("project_change_orders")
    .insert({
      project_id,
      title,
      description: description || null,
      amount: Math.max(0, amount),
      status,
      effective_date,
      created_by: user.id
    })
    .select("id")
    .single();

  await writeAuditLog({
    userId: user.id,
    entity: "change_order",
    entityId: created?.id ?? null,
    action: "create",
    payload: { project_id, title, amount, status }
  });

  await setSuccessToast("The change order has been saved.");
  revalidatePath("/change-orders");
  revalidatePath("/dashboard");
}

export async function updateChangeOrder(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();
  const id = String(formData.get("id") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const amount = Number(formData.get("amount") ?? 0);
  const statusRaw = String(formData.get("status") ?? "proposed");
  const status = ["proposed", "approved", "rejected"].includes(statusRaw) ? statusRaw : "proposed";
  const effective_date = String(formData.get("effective_date") ?? "").trim() || null;
  if (!id || !title) return;

  await supabase
    .from("project_change_orders")
    .update({
      title,
      description: description || null,
      amount: Math.max(0, amount),
      status,
      effective_date
    })
    .eq("id", id);

  await writeAuditLog({
    userId: user.id,
    entity: "change_order",
    entityId: id,
    action: "update",
    payload: { title, amount, status }
  });

  await setSuccessToast("The change order has been saved.");
  revalidatePath("/change-orders");
  revalidatePath("/dashboard");
}

export async function deleteChangeOrder(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;

  await supabase.from("project_change_orders").delete().eq("id", id);
  await writeAuditLog({
    userId: user.id,
    entity: "change_order",
    entityId: id,
    action: "delete"
  });
  await setSuccessToast("The change order has been deleted.");
  revalidatePath("/change-orders");
  revalidatePath("/dashboard");
}
