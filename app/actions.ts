"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentRole, requireUser } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { setSuccessToast } from "@/lib/toast";
import { term } from "@/lib/ui-glossary";
import { isWorkLogWorker } from "@/lib/work-log-workers";
import { workTimeFromForm } from "@/lib/work-time";
import { localToday, payTerms, validDate } from "@/lib/worker-settlement";

const SOFT_DELETE_RESTORE_WINDOW_MS = 10_000;

function getReceiptStoragePathFromPublicUrl(publicUrl: string) {
  try {
    const parsed = new URL(publicUrl);
    const marker = "/storage/v1/object/public/receipts/";
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return null;
    return decodeURIComponent(parsed.pathname.slice(idx + marker.length));
  } catch {
    return null;
  }
}

function resolveExpenseCategory(formData: FormData) {
  const category = String(formData.get("category") ?? "").trim();
  const customCategory = String(formData.get("custom_category") ?? "").trim();
  if (category === "__new__") {
    return customCategory || "ostalo";
  }
  return category || "ostalo";
}

function resolveExpenseScope(formData: FormData) {
  const scope = String(formData.get("scope") ?? "project").trim();
  return scope === "overhead" ? "overhead" : "project";
}

function normalizeProjectTaxIds(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => String(item ?? "").trim())
    .filter(Boolean);
}

async function setProjectReverseCharge(projectId: string, enabled: boolean) {
  const admin = createAdminClient();
  const { data, error: settingsError } = await admin
    .from("app_settings")
    .select("feature_toggles")
    .eq("id", true)
    .maybeSingle();

  if (settingsError) {
    throw new Error(settingsError.message);
  }

  const featureToggles = {
    ...((data?.feature_toggles as Record<string, unknown> | null) ?? {})
  };
  const ids = new Set(normalizeProjectTaxIds(featureToggles.reverse_charge_project_ids));
  if (enabled) {
    ids.add(projectId);
  } else {
    ids.delete(projectId);
  }
  featureToggles.reverse_charge_project_ids = Array.from(ids);

  const { error: updateError } = await admin
    .from("app_settings")
    .update({ feature_toggles: featureToggles })
    .eq("id", true);

  if (updateError) {
    throw new Error(updateError.message);
  }
}

async function resolveExpenseMaterial(
  supabase: Awaited<ReturnType<typeof createClient>>,
  formData: FormData,
  amount: number,
  category: string,
  description: string
) {
  const materialCatalogId = String(formData.get("material_catalog_id") ?? "").trim();
  const materialQuantityRaw = Number(formData.get("material_quantity") ?? 0);
  const material_quantity =
    Number.isFinite(materialQuantityRaw) && materialQuantityRaw > 0 ? materialQuantityRaw : null;

  if (!materialCatalogId) {
    return {
      amount,
      category,
      description,
      material_catalog_id: null as string | null,
      material_quantity
    };
  }

  const { data: material } = await supabase
    .from("material_price_catalog")
    .select("id, name, unit, unit_price")
    .eq("id", materialCatalogId)
    .maybeSingle();

  if (!material) {
    return {
      amount,
      category,
      description,
      material_catalog_id: null as string | null,
      material_quantity: null as number | null
    };
  }

  const unitPrice = Number(material.unit_price ?? 0);
  const computedAmount =
    amount > 0 ? amount : material_quantity && unitPrice > 0 ? material_quantity * unitPrice : amount;
  const materialSummary =
    material_quantity && material_quantity > 0
      ? `${material.name} (${material_quantity} ${material.unit ?? "kom"})`
      : `${material.name}`;

  return {
    amount: computedAmount,
    category: category || "materijal",
    description: description.trim() ? description : materialSummary,
    material_catalog_id: material.id as string,
    material_quantity
  };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function createProject(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const name = String(formData.get("name") ?? "").trim();
  const client = String(formData.get("client") ?? "").trim();
  const start_date = String(formData.get("start_date") ?? "");
  const status = String(formData.get("status") ?? "aktivan");
  const contract_value = Math.max(0, Number(formData.get("contract_value") ?? 0));
  const reverse_charge = String(formData.get("reverse_charge") ?? "") === "on";
  const workersRaw = String(formData.get("worker_ids") ?? "");
  const workerIds = workersRaw
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

  if (!name || !start_date) return;

  const { data: project, error } = await supabase
    .from("projects")
    .insert({ name, client, start_date, status, contract_value })
    .select("id")
    .single();

  if (error || !project) return;

  await setProjectReverseCharge(project.id, reverse_charge);

  if (workerIds.length > 0) {
    await supabase.from("project_workers").insert(
      workerIds.map((worker_id) => ({
        project_id: project.id,
        worker_id
      }))
    );
  }

  await writeAuditLog({
    userId: user.id,
    entity: "project",
    entityId: project.id,
    action: "create",
    payload: { name, contract_value, reverse_charge }
  });

  await setSuccessToast("The project is saved.");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
}

export async function updateProject(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const client = String(formData.get("client") ?? "").trim();
  const start_date = String(formData.get("start_date") ?? "");
  const status = String(formData.get("status") ?? "aktivan");
  const contract_value = Math.max(0, Number(formData.get("contract_value") ?? 0));
  const reverse_charge = String(formData.get("reverse_charge") ?? "") === "on";
  const shouldUpdateWorkers = String(formData.get("update_workers") ?? "") === "1";
  const workerIds = formData
    .getAll("worker_ids")
    .map((item) => String(item))
    .filter(Boolean);

  if (!id || !name || !start_date) return;

  await supabase
    .from("projects")
    .update({
      name,
      client,
      start_date,
      status,
      contract_value
    })
    .eq("id", id);

  await setProjectReverseCharge(id, reverse_charge);

  if (shouldUpdateWorkers) {
    await supabase.from("project_workers").delete().eq("project_id", id);
    if (workerIds.length > 0) {
      await supabase.from("project_workers").insert(
        workerIds.map((worker_id) => ({
          project_id: id,
          worker_id
        }))
      );
    }
  }

  await writeAuditLog({
    userId: user.id,
    entity: "project",
    entityId: id,
    action: "update",
    payload: { name, contract_value, status, reverse_charge }
  });

  await setSuccessToast("The project is saved.");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
}

export async function deleteProject(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await supabase.from("projects").delete().eq("id", id);
  await writeAuditLog({
    userId: user.id,
    entity: "project",
    entityId: id,
    action: "delete"
  });

  await setSuccessToast("The project has been deleted.");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
  revalidatePath("/expenses");
  revalidatePath("/income");
  revalidatePath("/work-logs");
}

export async function setProjectArchived(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "").trim();
  const archived = String(formData.get("archived") ?? "").trim() === "1";
  if (!id) return;

  await supabase
    .from("projects")
    .update({
      status: archived ? "arhiviran" : "aktivan",
      archived_at: archived ? new Date().toISOString() : null
    })
    .eq("id", id);

  await writeAuditLog({
    userId: user.id,
    entity: "project",
    entityId: id,
    action: archived ? "archive" : "unarchive"
  });

  await setSuccessToast(archived ? "The project is archived." : "The project has been returned from the archive.");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
}

export async function toggleProjectReverseCharge(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const projectId = String(formData.get("project_id") ?? "").trim();
  const enabled = String(formData.get("enabled") ?? "") === "true";
  if (!projectId) return;

  const supabase = await createClient();
  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("id, name")
    .eq("id", projectId)
    .maybeSingle();

  if (projectError || !project) return;

  await setProjectReverseCharge(projectId, enabled);
  await writeAuditLog({
    userId: user.id,
    entity: "project",
    entityId: projectId,
    action: "reverse_charge_toggle",
    payload: { enabled }
  });

  await setSuccessToast(
    enabled
      ? `Transfer of tax liability is included for project ${project.name}.`
      : `The ${project.name} project reuses VAT 25%.`
  );
  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}/overview`);
  revalidatePath("/situations");
  revalidatePath("/dashboard");
  revalidatePath("/income");
}

export async function createOneOffJob(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const title = String(formData.get("title") ?? "").trim();
  const client = String(formData.get("client") ?? "").trim();
  const date = String(formData.get("date") ?? "").trim();
  const revenue = Math.max(0, Number(formData.get("revenue") ?? 0));
  const laborCost = Math.max(0, Number(formData.get("labor_cost") ?? 0));
  const materialCost = Math.max(0, Number(formData.get("material_cost") ?? 0));
  const note = String(formData.get("note") ?? "").trim();

  if (!title || !date || revenue <= 0) return;

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .insert({
      name: `One time job - ${title}`,
      client,
      start_date: date,
      status: "zavrsen",
      contract_value: revenue
    })
    .select("id")
    .single();

  if (projectError || !project) return;

  await supabase.from("income").insert({
    project_id: project.id,
    amount: revenue,
    date,
    note: note || `One time job: ${title}`
  });

  const expenses: Array<{
    project_id: string;
    scope: "project";
    amount: number;
    category: string;
    description: string;
    date: string;
    created_by: string;
  }> = [];

  if (laborCost > 0) {
    expenses.push({
      project_id: project.id,
      scope: "project",
      amount: laborCost,
      category: "rad",
      description: `Labor cost - ${title}`,
      date,
      created_by: user.id
    });
  }

  if (materialCost > 0) {
    expenses.push({
      project_id: project.id,
      scope: "project",
      amount: materialCost,
      category: "materijal",
      description: `Material/Machine - ${title}`,
      date,
      created_by: user.id
    });
  }

  if (expenses.length > 0) {
    await supabase.from("expenses").insert(expenses);
  }

  await writeAuditLog({
    userId: user.id,
    entity: "project",
    entityId: project.id,
    action: "create_one_off_job",
    payload: {
      title,
      revenue,
      labor_cost: laborCost,
      material_cost: materialCost
    }
  });

  await setSuccessToast("The one-time job has been saved.");
  revalidatePath("/quick-entry");
  revalidatePath("/projects");
  revalidatePath("/income");
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
}

export async function createExpense(formData: FormData) {
  const user = await requireUser();
  const supabase = await createClient();

  const scope = resolveExpenseScope(formData);
  const projectIdRaw = String(formData.get("project_id") ?? "").trim();
  const project_id = scope === "project" ? projectIdRaw : null;
  const rawAmount = Number(formData.get("amount") ?? 0);
  const category = resolveExpenseCategory(formData);
  const description = String(formData.get("description") ?? "");
  const date = String(formData.get("date") ?? "");
  const file = formData.get("receipt") as File | null;
  const material = await resolveExpenseMaterial(supabase, formData, rawAmount, category, description);
  const amount = material.amount;

  if (!amount || !date) return;
  if (scope === "project" && !project_id) return;

  let image_url: string | null = null;
  if (file && file.size > 0) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${user.id}/${Date.now()}-${safeName}`;
    const { error: uploadError } = await supabase.storage
      .from("receipts")
      .upload(path, file, { cacheControl: "3600", upsert: false });

    if (!uploadError) {
      const { data } = supabase.storage.from("receipts").getPublicUrl(path);
      image_url = data.publicUrl;
    }
  }

  const insertPayload: {
    project_id: string | null;
    scope: "project" | "overhead";
    amount: number;
    category: string;
    description: string;
    image_url: string | null;
    date: string;
    created_by: string;
    material_catalog_id?: string | null;
    material_quantity?: number | null;
  } = {
    project_id,
    scope,
    amount,
    category: material.category,
    description: material.description,
    image_url,
    date,
    created_by: user.id
  };

  if (material.material_catalog_id) {
    insertPayload.material_catalog_id = material.material_catalog_id;
  }
  if (material.material_quantity) {
    insertPayload.material_quantity = material.material_quantity;
  }

  const { error } = await supabase.from("expenses").insert(insertPayload);

  if (error) {
    throw new Error(error.message);
  }

  await setSuccessToast(` ${term("expenseSingular")} has been saved.`);
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
}

export async function createExpenseCategory(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;

  const { data: existing } = await supabase
    .from("expense_categories")
    .select("id")
    .ilike("name", name)
    .maybeSingle();
  if (existing) {
    await setSuccessToast("Category already exists.");
    revalidatePath("/expenses");
    return;
  }

  const { error } = await supabase.from("expense_categories").insert({
    name,
    created_by: user.id
  });
  if (error) {
    throw new Error(error.message);
  }

  await setSuccessToast("An expense category has been added.");
  revalidatePath("/expenses");
}

export async function updateExpenseCategory(formData: FormData) {
  await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "").trim();
  const previousName = String(formData.get("previous_name") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  if (!id || !name) return;

  const { error } = await supabase
    .from("expense_categories")
    .update({
      name,
      updated_at: new Date().toISOString()
    })
    .eq("id", id);
  if (error) {
    throw new Error(error.message);
  }

  if (previousName && previousName !== name) {
    await supabase.from("expenses").update({ category: name }).eq("category", previousName);
  }

  await setSuccessToast("The expense category has been saved.");
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
}

export async function deleteExpenseCategory(formData: FormData) {
  await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;

  const { error } = await supabase.from("expense_categories").delete().eq("id", id);
  if (error) {
    throw new Error(error.message);
  }

  await setSuccessToast("The expense category has been deleted.");
  revalidatePath("/expenses");
}

export async function updateExpense(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  const scope = resolveExpenseScope(formData);
  const projectIdRaw = String(formData.get("project_id") ?? "").trim();
  const project_id = scope === "project" ? projectIdRaw : null;
  const rawAmount = Number(formData.get("amount") ?? 0);
  const category = resolveExpenseCategory(formData);
  const description = String(formData.get("description") ?? "");
  const date = String(formData.get("date") ?? "");
  const clearReceipt = String(formData.get("clear_receipt") ?? "") === "on";
  const existingImageUrl = String(formData.get("existing_image_url") ?? "");
  const file = formData.get("receipt") as File | null;

  const material = await resolveExpenseMaterial(supabase, formData, rawAmount, category, description);
  const amount = material.amount;

  if (!id || !amount || !date) return;
  if (scope === "project" && !project_id) return;

  let image_url: string | null | undefined = undefined;

  if (file && file.size > 0) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${user.id}/${Date.now()}-${safeName}`;
    const { error: uploadError } = await supabase.storage
      .from("receipts")
      .upload(path, file, { cacheControl: "3600", upsert: false });

    if (!uploadError) {
      const { data } = supabase.storage.from("receipts").getPublicUrl(path);
      image_url = data.publicUrl;

      const previousPath = getReceiptStoragePathFromPublicUrl(existingImageUrl);
      if (previousPath) {
        await supabase.storage.from("receipts").remove([previousPath]);
      }
    }
  } else if (clearReceipt) {
    image_url = null;
    const previousPath = getReceiptStoragePathFromPublicUrl(existingImageUrl);
    if (previousPath) {
      await supabase.storage.from("receipts").remove([previousPath]);
    }
  }

  const updatePayload: {
    project_id: string | null;
    scope: "project" | "overhead";
    amount: number;
    category: string;
    description: string;
    date: string;
    material_catalog_id: string | null;
    material_quantity: number | null;
    image_url?: string | null;
  } = {
    project_id,
    scope,
    amount,
    category: material.category,
    description: material.description,
    date,
    material_catalog_id: material.material_catalog_id,
    material_quantity: material.material_quantity
  };

  if (image_url !== undefined) {
    updatePayload.image_url = image_url;
  }

  await supabase
    .from("expenses")
    .update(updatePayload)
    .eq("id", id);

  await setSuccessToast(` ${term("expenseSingular")} has been saved.`);
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
  revalidatePath("/projects");
}

export async function deleteExpense(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await supabase
    .from("expenses")
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: user.id
    })
    .eq("id", id)
    .is("deleted_at", null);

  await setSuccessToast(` ${term("expenseSingular")} has been deleted. You can return within 10 seconds.`);
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
  revalidatePath("/projects");
  revalidatePath("/receipts");
}

export async function restoreExpense(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const threshold = new Date(Date.now() - SOFT_DELETE_RESTORE_WINDOW_MS).toISOString();
  const { error } = await supabase
    .from("expenses")
    .update({
      deleted_at: null,
      deleted_by: null
    })
    .eq("id", id)
    .gte("deleted_at", threshold);

  if (!error) {
    await writeAuditLog({
      userId: user.id,
      entity: "expense",
      entityId: id,
      action: "restore"
    });
  }

  await setSuccessToast(` ${term("expenseSingular")} has been returned.`);
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
  revalidatePath("/projects");
  revalidatePath("/receipts");
}

export async function createIncome(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const project_id = String(formData.get("project_id") ?? "");
  const amount = Number(formData.get("amount") ?? 0);
  const date = String(formData.get("date") ?? "");
  const note = String(formData.get("note") ?? "");

  if (!project_id || !amount || !date) return;

  await supabase.from("income").insert({
    project_id,
    amount,
    date,
    note
  });

  await writeAuditLog({
    userId: user.id,
    entity: "income",
    action: "create",
    payload: { project_id, amount, date }
  });

  await setSuccessToast("The income is saved.");
  revalidatePath("/income");
  revalidatePath("/dashboard");
}

export async function updateIncome(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  const project_id = String(formData.get("project_id") ?? "");
  const amount = Number(formData.get("amount") ?? 0);
  const date = String(formData.get("date") ?? "");
  const note = String(formData.get("note") ?? "");

  if (!id || !project_id || !amount || !date) return;

  await supabase
    .from("income")
    .update({
      project_id,
      amount,
      date,
      note
    })
    .eq("id", id);

  await writeAuditLog({
    userId: user.id,
    entity: "income",
    entityId: id,
    action: "update",
    payload: { project_id, amount, date }
  });

  await setSuccessToast("The income is saved.");
  revalidatePath("/income");
  revalidatePath("/dashboard");
  revalidatePath("/projects");
}

export async function deleteIncome(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await supabase
    .from("income")
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: user.id
    })
    .eq("id", id)
    .is("deleted_at", null);
  await writeAuditLog({
    userId: user.id,
    entity: "income",
    entityId: id,
    action: "delete"
  });

  await setSuccessToast("The income has been deleted. You can return within 10 seconds.");
  revalidatePath("/income");
  revalidatePath("/dashboard");
  revalidatePath("/projects");
}

export async function restoreIncome(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const threshold = new Date(Date.now() - SOFT_DELETE_RESTORE_WINDOW_MS).toISOString();
  const { error } = await supabase
    .from("income")
    .update({
      deleted_at: null,
      deleted_by: null
    })
    .eq("id", id)
    .gte("deleted_at", threshold);

  if (!error) {
    await writeAuditLog({
      userId: user.id,
      entity: "income",
      entityId: id,
      action: "restore"
    });
  }

  await setSuccessToast("The income was returned.");
  revalidatePath("/income");
  revalidatePath("/dashboard");
  revalidatePath("/projects");
}

export async function createWorker(formData: FormData) {
  await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const name = String(formData.get("name") ?? "").trim();
  const terms = payTerms({ ...Object.fromEntries(formData), pay_basis: formData.get('pay_basis') ?? 'hourly' });
  const is_active = String(formData.get("is_active") ?? "on") === "on";

  if (!name) throw new Error("Enter the name of the worker.");

  const { error } = await supabase.from("workers").insert({
    name,
    ...terms,
    is_active
  });
  if (error) throw new Error(error.message);

  await setSuccessToast("The worker is saved.");
  revalidatePath("/workers");
}

export async function updateWorker(formData: FormData) {
  await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const terms = payTerms({ ...Object.fromEntries(formData), pay_basis: formData.get('pay_basis') ?? 'hourly' });
  const effectiveFrom = String(formData.get('effective_from') ?? localToday());
  if (!validDate(effectiveFrom) || effectiveFrom > localToday()) throw new Error("Check the application start date.");

  if (!id || !name) return;

  const { error } = await supabase
    .from("workers")
    .update({
      name,
      ...terms,
      pay_effective_from: effectiveFrom
    })
    .eq("id", id);
  if (error) throw new Error(error.message);

  await setSuccessToast("The worker is saved.");
  revalidatePath("/workers");
  revalidatePath("/projects");
}

export async function deactivateWorker(formData: FormData) {
  await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  const is_active = String(formData.get("is_active") ?? "") === "true";

  if (!id) return;

  await supabase
    .from("workers")
    .update({
      is_active
    })
    .eq("id", id);

  await setSuccessToast("The status of the worker has been saved.");
  revalidatePath("/workers");
  revalidatePath("/projects");
}

export async function saveWorkerMonthlyBonuses(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const month = String(formData.get("month") ?? "").trim();
  if (!/^\d{4}-\d{2}$/.test(month)) return;

  const workerIds = formData
    .getAll("worker_id")
    .map((item) => String(item).trim())
    .filter(Boolean);

  if (workerIds.length === 0) return;

  const bonusRows = workerIds.map((workerId) => {
      const amount = Math.max(0, Number(formData.get(`bonus_${workerId}`) ?? 0));
      return {
        user_id: user.id,
        entity: "worker_bonus",
        entity_id: workerId,
        action: "set_monthly_bonus",
        payload: {
          worker_id: workerId,
          month,
          amount
        }
      };
    });
  await supabase.from("audit_logs").insert(bonusRows);

  await setSuccessToast("Monthly bonuses have been saved.");
  revalidatePath("/workers");
  revalidatePath("/dashboard");
}

export async function createWorkLog(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const worker_id = String(formData.get("worker_id") ?? "");
  const project_id = String(formData.get("project_id") ?? "");
  const time = workTimeFromForm(formData);
  const { hours } = time;
  const date = String(formData.get("date") ?? "");
  const note = String(formData.get("note") ?? "").trim();

  if (!worker_id || !project_id || !hours || !date) return;

  const { data: selectedWorker } = await supabase
    .from("workers")
    .select("name, is_active")
    .eq("id", worker_id)
    .maybeSingle();
  if (!selectedWorker || !isWorkLogWorker(selectedWorker)) return;

  const { error } = await supabase.from("work_logs").insert({
    worker_id,
    project_id,
    ...time,
    date,
    note: note || null
  });
  if (error) throw new Error("Working hours are not saved. Try again.");

  await writeAuditLog({
    userId: user.id,
    entity: "work_log",
    action: "create",
    payload: { worker_id, project_id, hours, date }
  });

  await setSuccessToast("Working hours have been saved.");
  revalidatePath("/work-logs");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
}

export async function createBulkWorkLogs(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const project_id = String(formData.get("project_id") ?? "");
  const time = workTimeFromForm(formData);
  const { hours } = time;
  const date = String(formData.get("date") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  const workerIds = Array.from(
    new Set(
      formData
        .getAll("worker_ids")
        .map((item) => String(item))
        .filter(Boolean)
    )
  );

  if (!project_id || !hours || !date || workerIds.length === 0) return;

  const { data: selectedWorkers } = await supabase
    .from("workers")
    .select("id, name, is_active")
    .in("id", workerIds);
  if (!selectedWorkers || selectedWorkers.length !== workerIds.length ||
      selectedWorkers.some((worker) => !isWorkLogWorker(worker))) return;

  const { error } = await supabase.from("work_logs").insert(
    workerIds.map((worker_id) => ({
      worker_id,
      project_id,
      ...time,
      date,
      note: note || null
    }))
  );
  if (error) throw new Error("Working hours are not saved. Try again.");

  await writeAuditLog({
    userId: user.id,
    entity: "work_log",
    action: "bulk_create",
    payload: { project_id, worker_count: workerIds.length, hours, date }
  });

  await setSuccessToast("Working hours have been saved.");
  revalidatePath("/work-logs");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
}

export async function updateWorkLog(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  const worker_id = String(formData.get("worker_id") ?? "");
  const project_id = String(formData.get("project_id") ?? "");
  const time = workTimeFromForm(formData);
  const { hours } = time;
  const date = String(formData.get("date") ?? "");
  const note = String(formData.get("note") ?? "").trim();

  if (!id || !worker_id || !project_id || !hours || !date) return;

  const { error } = await supabase
    .from("work_logs")
    .update({
      worker_id,
      project_id,
      ...time,
      date,
      note: note || null
    })
    .eq("id", id);
  if (error) throw new Error("Working hours are not saved. Try again.");

  await writeAuditLog({
    userId: user.id,
    entity: "work_log",
    entityId: id,
    action: "update",
    payload: { worker_id, project_id, hours, date }
  });

  await setSuccessToast("Working hours have been saved.");
  revalidatePath("/work-logs");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
}

export async function deleteWorkLog(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await supabase
    .from("work_logs")
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: user.id
    })
    .eq("id", id)
    .is("deleted_at", null);
  await writeAuditLog({
    userId: user.id,
    entity: "work_log",
    entityId: id,
    action: "delete"
  });

  await setSuccessToast("The working hours entry has been deleted. You can return within 10 seconds.");
  revalidatePath("/work-logs");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
}

export async function restoreWorkLog(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const threshold = new Date(Date.now() - SOFT_DELETE_RESTORE_WINDOW_MS).toISOString();
  const { error } = await supabase
    .from("work_logs")
    .update({
      deleted_at: null,
      deleted_by: null
    })
    .eq("id", id)
    .gte("deleted_at", threshold);

  if (!error) {
    await writeAuditLog({
      userId: user.id,
      entity: "work_log",
      entityId: id,
      action: "restore"
    });
  }

  await setSuccessToast("The working hours input has been returned.");
  revalidatePath("/work-logs");
  revalidatePath("/projects");
  revalidatePath("/dashboard");
}

export async function toggleProjectFavorite(formData: FormData) {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const project_id = String(formData.get("project_id") ?? "");
  if (!project_id) return;

  const { data: existing } = await supabase
    .from("project_favorites")
    .select("project_id")
    .eq("user_id", user.id)
    .eq("project_id", project_id)
    .maybeSingle();

  if (existing) {
    await supabase
      .from("project_favorites")
      .delete()
      .eq("user_id", user.id)
      .eq("project_id", project_id);
    await setSuccessToast("The project has been removed from favorites.");
  } else {
    await supabase.from("project_favorites").insert({
      user_id: user.id,
      project_id
    });
    await setSuccessToast("The project has been added to favorites.");
  }

  revalidatePath("/projects");
}

export async function bulkEditExpenses(formData: FormData) {
  await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const scopeProject = String(formData.get("scope_project_id") ?? "").trim();
  const scopeType = String(formData.get("scope_type") ?? "").trim();
  const from = String(formData.get("from") ?? "").trim();
  const to = String(formData.get("to") ?? "").trim();
  const nextProject = String(formData.get("project_id") ?? "").trim();
  const nextCategory = String(formData.get("category") ?? "").trim();
  const nextDate = String(formData.get("date") ?? "").trim();
  const nextScopeRaw = String(formData.get("scope") ?? "").trim();
  const nextScope =
    nextScopeRaw === "project" || nextScopeRaw === "overhead" ? nextScopeRaw : "";

  const patch: Record<string, string | null> = {};
  if (nextProject) patch.project_id = nextProject;
  if (nextCategory) patch.category = nextCategory;
  if (nextDate) patch.date = nextDate;
  if (nextScope) {
    patch.scope = nextScope;
    if (nextScope === "overhead") {
      patch.project_id = null;
    }
    if (nextScope === "project" && !nextProject) {
      return;
    }
  }
  if (Object.keys(patch).length === 0) return;

  let query = supabase.from("expenses").update(patch).is("deleted_at", null);
  if (scopeProject) query = query.eq("project_id", scopeProject);
  if (scopeType === "project" || scopeType === "overhead") {
    query = query.eq("scope", scopeType);
  }
  if (from) query = query.gte("date", from);
  if (to) query = query.lte("date", to);
  await query;

  await setSuccessToast("Mass cost update saved.");
  revalidatePath("/expenses");
  revalidatePath("/dashboard");
  revalidatePath("/projects");
  revalidatePath("/receipts");
}

export async function bulkEditIncome(formData: FormData) {
  await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const scopeProject = String(formData.get("scope_project_id") ?? "").trim();
  const from = String(formData.get("from") ?? "").trim();
  const to = String(formData.get("to") ?? "").trim();
  const nextProject = String(formData.get("project_id") ?? "").trim();
  const nextDate = String(formData.get("date") ?? "").trim();
  const nextNote = String(formData.get("note") ?? "").trim();

  const patch: Record<string, string> = {};
  if (nextProject) patch.project_id = nextProject;
  if (nextDate) patch.date = nextDate;
  if (nextNote) patch.note = nextNote;
  if (Object.keys(patch).length === 0) return;

  let query = supabase.from("income").update(patch).is("deleted_at", null);
  if (scopeProject) query = query.eq("project_id", scopeProject);
  if (from) query = query.gte("date", from);
  if (to) query = query.lte("date", to);
  await query;

  await setSuccessToast("The bulk revenue update has been saved.");
  revalidatePath("/income");
  revalidatePath("/dashboard");
  revalidatePath("/projects");
}

export async function bulkEditWorkLogs(formData: FormData) {
  await requireUser();
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") return;

  const supabase = await createClient();
  const scopeProject = String(formData.get("scope_project_id") ?? "").trim();
  const scopeWorker = String(formData.get("scope_worker_id") ?? "").trim();
  const from = String(formData.get("from") ?? "").trim();
  const to = String(formData.get("to") ?? "").trim();
  const nextProject = String(formData.get("project_id") ?? "").trim();
  const nextDate = String(formData.get("date") ?? "").trim();
  const nextHours = String(formData.get("hours") ?? "").trim();
  const hasTimeChange = Boolean(nextHours || formData.get("start_time") || formData.get("end_time"));
  const nextNote = String(formData.get("note") ?? "").trim();

  const patch: Record<string, string | number | null> = {};
  if (nextProject) patch.project_id = nextProject;
  if (nextDate) patch.date = nextDate;
  if (hasTimeChange) Object.assign(patch, workTimeFromForm(formData));
  if (nextNote) patch.note = nextNote;
  if (Object.keys(patch).length === 0) return;

  let query = supabase.from("work_logs").update(patch).is("deleted_at", null);
  if (scopeProject) query = query.eq("project_id", scopeProject);
  if (scopeWorker) query = query.eq("worker_id", scopeWorker);
  if (from) query = query.gte("date", from);
  if (to) query = query.lte("date", to);
  const { error } = await query;
  if (error) throw new Error("Working hours are not saved. Try again.");

  await setSuccessToast("The mass update of timetables has been saved.");
  revalidatePath("/work-logs");
  revalidatePath("/dashboard");
  revalidatePath("/projects");
}
