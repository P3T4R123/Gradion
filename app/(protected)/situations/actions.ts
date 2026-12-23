"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireUser } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { isLegacySchemaError } from "@/lib/legacy-archives";
import { sumSituationLineTotalsCents } from "@/lib/situation-money";
import { setCollectedCentsInComments } from "@/lib/situations-collected";
import { createClient } from "@/lib/supabase/server";
import { setSuccessToast } from "@/lib/toast";

function parseAmountToCents(value: FormDataEntryValue | null) {
  const raw = String(value ?? "").trim();
  if (!raw) return 0;
  const normalized = raw.replace(/\s+/g, "").replace(",", ".");
  const numeric = Number(normalized);
  if (!Number.isFinite(numeric) || numeric < 0) return 0;
  return Math.round((numeric + Number.EPSILON) * 100);
}

function sanitizeFileName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function nextSituationName(existingNames: string[]) {
  let maxOrder = 0;
  for (const rawName of existingNames) {
    const match = /^(\d+)\.PS$/i.exec(String(rawName ?? "").trim());
    if (!match) continue;
    maxOrder = Math.max(maxOrder, Number(match[1] ?? 0));
  }
  return `${maxOrder + 1}.PS`;
}

export async function createProgressCertificate(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();

  const supabase = await createClient();
  const project_id = String(formData.get("project_id") ?? "").trim();
  const cost_sheet_id = String(formData.get("cost_sheet_id") ?? "").trim();
  const situation_kind = String(formData.get("situation_kind") ?? "temporary").trim();
  const period_from = String(formData.get("period_from") ?? "").trim() || null;
  const period_to = String(formData.get("period_to") ?? "").trim() || null;
  const collected_to_date_cents_input = parseAmountToCents(formData.get("collected_to_date"));

  if (!project_id || !cost_sheet_id) {
    redirect("/situations?error=Nedostaje+projekt+ili+tro%C5%A1kovnik.");
  }

  const { data: costSheet, error: costSheetError } = await supabase
    .from("cost_sheets")
    .select("id, project_id")
    .eq("id", cost_sheet_id)
    .single();

  if (costSheetError || !costSheet) {
    redirect(
      `/situations?error=${encodeURIComponent(
        `Odabrani troškovnik nije pronađen: ${costSheetError?.message ?? "Unknown error"}`
      )}`
    );
  }

  if (costSheet.project_id !== project_id) {
    redirect(
      "/situations?error=Odabrani+tro%C5%A1kovnik+ne+pripada+odabranom+projektu."
    );
  }

  const [{ data: previous }, { data: existingCertificates }] = await Promise.all([
    supabase
    .from("progress_certificates")
    .select("id, created_at")
    .eq("project_id", project_id)
    .eq("cost_sheet_id", cost_sheet_id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle(),
    supabase
      .from("progress_certificates")
      .select("id, name")
      .eq("project_id", project_id)
      .eq("cost_sheet_id", cost_sheet_id)
  ]);

  const existingNames = (existingCertificates ?? []).map((row) => String(row.name ?? "").trim());
  const hasFinalSituation = existingNames.some(
    (existingName) => existingName.toLowerCase() === "okončana situacija"
  );
  const name =
    situation_kind === "final"
      ? "Okončana situacija"
      : nextSituationName(existingNames);

  if (situation_kind === "final" && hasFinalSituation) {
    redirect("/situations?error=Okon%C4%8Dana+situacija+ve%C4%87+postoji+za+ovaj+projekt+i+tro%C5%A1kovnik.");
  }

  let previousItems: Array<{
    cost_sheet_item_id: string;
    executed_quantity: number | string | null;
    unit_price: number | string | null;
    line_total: number | string | null;
  }> = [];
  let collected_to_date_cents_effective = collected_to_date_cents_input;

  if (previous?.id) {
    const { data: prevItems } = await supabase
      .from("progress_certificate_items")
      .select("cost_sheet_item_id, executed_quantity, unit_price, line_total")
      .eq("certificate_id", previous.id);

    previousItems = prevItems ?? [];

    collected_to_date_cents_effective = Math.max(
      0,
      sumSituationLineTotalsCents(previousItems)
    );
  }

  let { data: created, error: createError } = await supabase
    .from("progress_certificates")
    .insert({
      project_id,
      cost_sheet_id,
      name,
      period_from,
      period_to,
      collected_to_date_cents: collected_to_date_cents_effective,
      created_by: user.id,
      status: "draft"
    })
    .select("id")
    .single();
  let collectedFallbackMode = false;

  if (createError && createError.message.toLowerCase().includes("collected_to_date_cents")) {
    collectedFallbackMode = true;
    const fallback = await supabase
      .from("progress_certificates")
      .insert({
        project_id,
        cost_sheet_id,
        name,
        period_from,
        period_to,
        created_by: user.id,
        status: "draft"
      })
      .select("id")
      .single();
    created = fallback.data;
    createError = fallback.error;
  }

  if (createError || !created) {
    redirect(
      `/situations?error=${encodeURIComponent(
        `Neuspjelo kreiranje situacije: ${createError?.message ?? "Unknown error"}`
      )}`
    );
  }

  if (collectedFallbackMode) {
    try {
      await setCollectedCentsInComments(
        supabase,
        created.id,
        user.id,
        collected_to_date_cents_effective
      );
    } catch (error) {
      redirect(
        `/situations?error=${encodeURIComponent(
          `Situacija je kreirana, ali Naplaceno do sada nije spremljeno: ${
            error instanceof Error ? error.message : "Unknown error"
          }`
        )}`
      );
    }
  }

  if (previousItems.length > 0) {
    const rowsToInsert = previousItems.map((item) => ({
      certificate_id: created.id,
      cost_sheet_item_id: item.cost_sheet_item_id,
      executed_quantity: Math.max(0, Number(item.executed_quantity ?? 0)),
      unit_price: Math.max(0, Number(item.unit_price ?? 0))
    }));

    if (rowsToInsert.length > 0) {
      await supabase.from("progress_certificate_items").insert(rowsToInsert);
    }
  }

  revalidatePath("/situations");
  revalidatePath("/projects");
  await writeAuditLog({
    userId: user.id,
    entity: "progress_certificate",
    entityId: created.id,
    action: "create",
    payload: {
      project_id,
      cost_sheet_id,
      name,
      collected_to_date_cents: collected_to_date_cents_effective,
      copied_from_previous: previous?.id ?? null
    }
  });
  await setSuccessToast("Situacija je spremljena.");
  redirect(`/situations/${created.id}`);
}

export async function deleteProgressCertificate(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;

  const { data: certificate } = await supabase
    .from("progress_certificates")
    .select("name, project_id")
    .eq("id", id)
    .maybeSingle();
  await supabase.from("progress_certificates").delete().eq("id", id);
  await writeAuditLog({
    userId: user.id,
    entity: "progress_certificate",
    entityId: id,
    action: "delete",
    payload: { name: certificate?.name ?? null, project_id: certificate?.project_id ?? null }
  });
  await setSuccessToast("Situacija je obrisana.");
  revalidatePath("/situations");
  revalidatePath("/projects");
}

export async function addSituationComment(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();
  const certificateId = String(formData.get("certificate_id") ?? "").trim();
  const comment = String(formData.get("comment") ?? "").trim();
  const attachmentUrl = String(formData.get("attachment_url") ?? "").trim() || null;
  if (!certificateId || !comment) return;

  await supabase.from("situation_comments").insert({
    certificate_id: certificateId,
    author_id: user.id,
    comment,
    attachment_url: attachmentUrl
  });

  await writeAuditLog({
    userId: user.id,
    entity: "situation_comment",
    entityId: certificateId,
    action: "create",
    payload: { has_attachment: !!attachmentUrl }
  });

  await setSuccessToast("Komentar na situaciji je spremljen.");
  revalidatePath(`/situations/${certificateId}`);
}

export async function createLegacySituationArchive(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();
  const projectId = String(formData.get("project_id") ?? "").trim();
  const archiveTitleRaw = String(formData.get("archive_title") ?? "").trim();
  const totalNetCents = parseAmountToCents(formData.get("total_net_amount"));
  const paidToDateNetCents = parseAmountToCents(formData.get("paid_to_date_net"));
  const file = formData.get("archive_pdf") as File | null;
  const redirectWith = (kind: "error" | "success", message: string): never => {
    const params = new URLSearchParams();
    if (projectId) {
      params.set("projectId", projectId);
    }
    params.set(kind, message);
    redirect(`/situations?${params.toString()}`);
  };

  if (!projectId || !archiveTitleRaw) {
    redirectWith("error", "Nedostaje projekt ili naziv stare situacije.");
  }
  if (!(file instanceof File) || file.size <= 0) {
    redirectWith("error", "Odaberi PDF dokument za upload.");
  }
  const pdfFile = file as File;
  if (paidToDateNetCents > totalNetCents) {
    redirectWith("error", "Do sada placeno ne moze biti vece od ukupne neto vrijednosti.");
  }

  const lowerName = pdfFile.name.toLowerCase();
  const isPdf = lowerName.endsWith(".pdf") || String(pdfFile.type ?? "").toLowerCase().includes("pdf");
  if (!isPdf) {
    redirectWith("error", "Dozvoljen je samo PDF format.");
  }
  if (pdfFile.size > 20 * 1024 * 1024) {
    redirectWith("error", "PDF je prevelik. Maksimalno 20MB.");
  }

  const safeName = sanitizeFileName(pdfFile.name);
  const path = `${user.id}/legacy-situations/${projectId}/${Date.now()}-${safeName}`;
  const { error: uploadError } = await supabase.storage
    .from("receipts")
    .upload(path, pdfFile, { cacheControl: "3600", upsert: false });

  if (uploadError) {
    redirectWith("error", `Upload nije uspio: ${uploadError.message}`);
  }

  const { data } = supabase.storage.from("receipts").getPublicUrl(path);
  const fallbackTitle = safeName.replace(/\.pdf$/i, "").trim();
  const archiveTitle = archiveTitleRaw || fallbackTitle || "Stara situacija";

  const { error: archiveInsertError } = await supabase.from("legacy_situation_archives").insert({
    project_id: projectId,
    title: archiveTitle,
    total_net_cents: totalNetCents,
    paid_to_date_net_cents: paidToDateNetCents,
    pdf_url: data.publicUrl,
    created_by: user.id
  });
  if (archiveInsertError) {
    redirectWith(
      "error",
      `Spremanje stare situacije nije uspjelo: ${archiveInsertError.message}. Ako spominje tablicu, pokreni DB migracije.`
    );
  }

  await writeAuditLog({
    userId: user.id,
    entity: "legacy_situation_archive",
    entityId: null,
    action: "upload_pdf",
    payload: {
      project_id: projectId,
      title: archiveTitle,
      total_net_cents: totalNetCents,
      paid_to_date_net_cents: paidToDateNetCents,
      size: pdfFile.size
    }
  });

  await setSuccessToast("Stara situacija je dodana u arhivu.");
  revalidatePath("/situations");
  redirectWith("success", `Stara situacija "${archiveTitle}" je dodana u arhivu.`);
}

export async function toggleLegacySituationPaid(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();
  const sourceRaw = String(formData.get("legacy_source") ?? "").trim().toLowerCase();
  const source = sourceRaw === "audit" ? "audit" : "table";
  const sourceId = String(formData.get("legacy_id") ?? "").trim();
  const projectId = String(formData.get("project_id") ?? "").trim();
  const nextPaid = String(formData.get("paid") ?? "0") === "1";

  if (!sourceId) {
    redirect(`/situations?error=${encodeURIComponent("Nedostaje identifikator stare situacije.")}`);
  }

  if (source === "table") {
    const paidAt = nextPaid ? new Date().toISOString() : null;
    const { error: updateError } = await supabase
      .from("legacy_situation_archives")
      .update({ is_paid: nextPaid, paid_at: paidAt })
      .eq("id", sourceId);

    if (updateError && !isLegacySchemaError(updateError.message)) {
      redirect(
        `/situations?error=${encodeURIComponent(
          `Neuspjelo spremanje statusa plaćanja: ${updateError.message}`
        )}${projectId ? `&projectId=${projectId}` : ""}`
      );
    }
  }

  await writeAuditLog({
    userId: user.id,
    entity: "legacy_situation_archive",
    entityId: null,
    action: "set_paid",
    payload: {
      project_id: projectId || null,
      legacy_source: source,
      legacy_id: source === "table" ? sourceId : null,
      legacy_audit_id: source === "audit" ? sourceId : null,
      paid: nextPaid,
      paid_at: nextPaid ? new Date().toISOString() : null
    }
  });

  await setSuccessToast(nextPaid ? "Stara situacija označena je kao plaćena." : "Stara situacija vraćena je na neplaćeno.");
  revalidatePath("/situations");
  revalidatePath("/dashboard");
  if (projectId) {
    revalidatePath(`/projects/${projectId}/overview`);
  }
  redirect(`/situations?${new URLSearchParams({
    ...(projectId ? { projectId } : {}),
    success: nextPaid ? "Stara situacija je označena kao plaćena." : "Status plaćanja je uklonjen."
  }).toString()}`);
}
