"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireUser } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { getPublicAppSettings } from "@/lib/app-settings";
import { getCollectedCentsFromComments } from "@/lib/situations-collected";
import { sumSituationLineTotalsCents } from "@/lib/situation-money";
import { createClient } from "@/lib/supabase/server";
import { vatLabelForProjectId, vatRateForProjectId } from "@/lib/tax";
import { setSuccessToast } from "@/lib/toast";

function nextInvoiceNo(now: Date, lastNo?: string | null) {
  const year = now.getFullYear();
  const prefix = `INV-${year}-`;
  let seq = 1;
  if (lastNo?.startsWith(prefix)) {
    const parsed = Number(lastNo.slice(prefix.length));
    if (Number.isFinite(parsed)) seq = parsed + 1;
  }
  return `${prefix}${String(seq).padStart(4, "0")}`;
}

export async function createInvoiceFromCertificate(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();
  const settings = await getPublicAppSettings();
  const certificateId = String(formData.get("certificate_id") ?? "").trim();
  const issueDate = String(formData.get("issue_date") ?? "").trim() || new Date().toISOString().slice(0, 10);
  const dueDate = String(formData.get("due_date") ?? "").trim() || null;

  if (!certificateId) return;

  const { data: existing } = await supabase
    .from("invoices")
    .select("id")
    .eq("progress_certificate_id", certificateId)
    .maybeSingle();

  if (existing?.id) {
    redirect(`/situations?error=${encodeURIComponent("The progress certificate already has an account.")}`);
  }

  let { data: certificate, error: certError } = await supabase
    .from("progress_certificates")
    .select("id, project_id, name, status, collected_to_date_cents")
    .eq("id", certificateId)
    .single();
  let collectedFallbackMode = false;

  if (certError && certError.message.toLowerCase().includes("collected_to_date_cents")) {
    collectedFallbackMode = true;
    const fallback = await supabase
      .from("progress_certificates")
      .select("id, project_id, name, status")
      .eq("id", certificateId)
      .single();
    certificate = fallback.data as typeof certificate;
    certError = fallback.error;
  }

  if (certError || !certificate) {
    redirect(`/situations?error=${encodeURIComponent(certError?.message ?? "No progress certificate found.")}`);
  }

  if (certificate.status !== "final") {
    redirect(
      `/situations/${certificate.id}?error=${encodeURIComponent(
        "First, conclude the progress certificate. The invoice is created only from the final progress certificate."
      )}`
    );
  }

  const { data: totalRows } = await supabase
    .from("progress_certificate_items")
    .select("line_total")
    .eq("certificate_id", certificateId);

  const situationNetAmount =
    sumSituationLineTotalsCents(totalRows ?? []) / 100;
  const collectedToDateCents = collectedFallbackMode
    ? await getCollectedCentsFromComments(supabase, certificate.id)
    : Number((certificate as { collected_to_date_cents?: number } | null)?.collected_to_date_cents ?? 0);
  const collectedToDate = Math.max(
    0,
    collectedToDateCents / 100
  );
  const netForInvoice = Math.max(0, situationNetAmount - collectedToDate);
  const vatRate = vatRateForProjectId(certificate.project_id, settings);
  const vatLabel = vatLabelForProjectId(certificate.project_id, settings);
  const vatAmount = Number((netForInvoice * vatRate).toFixed(2));
  const amount = Number((netForInvoice + vatAmount).toFixed(2));

  const yearStart = `${new Date(issueDate).getFullYear()}-01-01`;
  const yearEnd = `${new Date(issueDate).getFullYear()}-12-31`;
  const { data: latestInvoice } = await supabase
    .from("invoices")
    .select("invoice_no")
    .gte("issue_date", yearStart)
    .lte("issue_date", yearEnd)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const invoice_no = nextInvoiceNo(new Date(issueDate), latestInvoice?.invoice_no ?? null);

  const { data: created, error: createError } = await supabase
    .from("invoices")
    .insert({
      project_id: certificate.project_id,
      progress_certificate_id: certificate.id,
      invoice_no,
      issue_date: issueDate,
      due_date: dueDate,
      amount,
      status: "issued",
      note: `Automatically generated from progress certificate: ${certificate.name} (net ${netForInvoice.toFixed(2)} , ${vatLabel} ${vatAmount.toFixed(2)} , total ${amount.toFixed(2)} )`,
      created_by: user.id
    })
    .select("id")
    .single();

  if (createError || !created) {
    redirect(`/situations?error=${encodeURIComponent(createError?.message ?? "Account creation failed.")}`);
  }

  await writeAuditLog({
    userId: user.id,
    entity: "invoice",
    entityId: created.id,
    action: "create_from_certificate",
    payload: {
      certificate_id: certificate.id,
      situation_net_amount: situationNetAmount,
      collected_to_date: collectedToDate,
      net_amount: netForInvoice,
      vat_rate: vatRate,
      vat_amount: vatAmount,
      total_amount: amount
    }
  });

  await setSuccessToast("The account has been saved.");
  revalidatePath("/receipts");
  revalidatePath("/situations");
  revalidatePath("/dashboard");
}

export async function updateInvoiceFromCertificate(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();
  const settings = await getPublicAppSettings();
  const certificateId = String(formData.get("certificate_id") ?? "").trim();
  if (!certificateId) return;

  const { data: existingInvoice } = await supabase
    .from("invoices")
    .select("id, invoice_no, status")
    .eq("progress_certificate_id", certificateId)
    .maybeSingle();

  if (!existingInvoice?.id) {
    redirect(`/situations/${certificateId}?error=${encodeURIComponent("The progress certificate does not have a linked account.")}`);
  }

  let { data: certificate, error: certError } = await supabase
    .from("progress_certificates")
    .select("id, project_id, name, collected_to_date_cents")
    .eq("id", certificateId)
    .single();
  let collectedFallbackMode = false;

  if (certError && certError.message.toLowerCase().includes("collected_to_date_cents")) {
    collectedFallbackMode = true;
    const fallback = await supabase
      .from("progress_certificates")
      .select("id, project_id, name")
      .eq("id", certificateId)
      .single();
    certificate = fallback.data as typeof certificate;
    certError = fallback.error;
  }

  if (certError || !certificate) {
    redirect(`/situations/${certificateId}?error=${encodeURIComponent(certError?.message ?? "No progress certificate found.")}`);
  }

  const { data: totalRows } = await supabase
    .from("progress_certificate_items")
    .select("line_total")
    .eq("certificate_id", certificateId);

  const situationNetAmount =
    sumSituationLineTotalsCents(totalRows ?? []) / 100;
  const collectedToDateCents = collectedFallbackMode
    ? await getCollectedCentsFromComments(supabase, certificate.id)
    : Number((certificate as { collected_to_date_cents?: number } | null)?.collected_to_date_cents ?? 0);
  const collectedToDate = Math.max(
    0,
    collectedToDateCents / 100
  );
  const netForInvoice = Math.max(0, situationNetAmount - collectedToDate);
  const vatRate = vatRateForProjectId(certificate.project_id, settings);
  const vatLabel = vatLabelForProjectId(certificate.project_id, settings);
  const vatAmount = Number((netForInvoice * vatRate).toFixed(2));
  const amount = Number((netForInvoice + vatAmount).toFixed(2));

  await supabase
    .from("invoices")
    .update({
      amount,
      note: `Updated from progress certificate: ${certificate.name} (net ${netForInvoice.toFixed(2)} , ${vatLabel} ${vatAmount.toFixed(2)} , total ${amount.toFixed(2)} )`
    })
    .eq("id", existingInvoice.id);

  await writeAuditLog({
    userId: user.id,
    entity: "invoice",
    entityId: existingInvoice.id,
    action: "update_from_certificate",
    payload: {
      certificate_id: certificateId,
      invoice_no: existingInvoice.invoice_no,
      situation_net_amount: situationNetAmount,
      collected_to_date: collectedToDate,
      net_amount: netForInvoice,
      vat_rate: vatRate,
      vat_amount: vatAmount,
      total_amount: amount
    }
  });

  await setSuccessToast("The account has been updated according to the latest version of the progress certificate.");
  revalidatePath(`/situations/${certificateId}`);
  revalidatePath("/situations");
  revalidatePath("/receipts");
  revalidatePath("/dashboard");
}

export async function markInvoicePaid(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();
  const invoiceId = String(formData.get("id") ?? "").trim();
  const paymentDate = String(formData.get("payment_date") ?? "").trim() || new Date().toISOString().slice(0, 10);

  if (!invoiceId) return;

  const { data: invoice } = await supabase
    .from("invoices")
    .select("id, project_id, amount, invoice_no, status")
    .eq("id", invoiceId)
    .single();

  if (!invoice) return;
  if (invoice.status === "paid") return;

  const { data: markedPaid, error: paymentError } = await supabase.rpc(
    "mark_invoice_paid_atomic",
    {
      p_invoice_id: invoiceId,
      p_payment_date: paymentDate
    }
  );

  if (paymentError) {
    await setSuccessToast(`Billing not saved: ${paymentError.message}`);
    return;
  }

  if (!markedPaid) {
    await setSuccessToast("The account has already been marked as charged.");
    return;
  }

  await writeAuditLog({
    userId: user.id,
    entity: "invoice",
    entityId: invoice.id,
    action: "mark_paid",
    payload: { payment_date: paymentDate, amount: invoice.amount, invoice_no: invoice.invoice_no, project_id: invoice.project_id }
  });

  await setSuccessToast("The account is marked as charged.");
  revalidatePath("/receipts");
  revalidatePath(`/receipts/${invoiceId}`);
  revalidatePath("/income");
  revalidatePath("/dashboard");
}

export async function updateInvoiceStatus(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();
  const id = String(formData.get("id") ?? "").trim();
  const statusRaw = String(formData.get("status") ?? "").trim();
  if (statusRaw === "paid") return;
  const status = ["draft", "issued", "cancelled"].includes(statusRaw) ? statusRaw : "draft";
  if (!id) return;

  await supabase.from("invoices").update({ status }).eq("id", id);
  await writeAuditLog({
    userId: user.id,
    entity: "invoice",
    entityId: id,
    action: "status_update",
    payload: { status }
  });
  await setSuccessToast("Account status has been saved.");
  revalidatePath("/receipts");
  revalidatePath(`/receipts/${id}`);
  revalidatePath("/dashboard");
}

export async function deleteInvoice(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;

  const { data: invoice } = await supabase
    .from("invoices")
    .select("status")
    .eq("id", id)
    .maybeSingle();

  if (invoice?.status === "paid") {
    await setSuccessToast("The billed invoice cannot be deleted because it is related to income.");
    return;
  }

  const { data: deleted, error: deleteError } = await supabase
    .from("invoices")
    .delete()
    .eq("id", id)
    .neq("status", "paid")
    .select("id")
    .maybeSingle();

  if (deleteError || !deleted) {
    await setSuccessToast(
      deleteError
        ? `Delete failed: ${deleteError.message}`
        : "The invoice can no longer be deleted."
    );
    return;
  }
  await writeAuditLog({
    userId: user.id,
    entity: "invoice",
    entityId: id,
    action: "delete"
  });
  await setSuccessToast("The account has been deleted.");
  revalidatePath("/receipts");
  revalidatePath("/dashboard");
  redirect("/receipts#outgoing");
}

export async function addInvoiceComment(formData: FormData) {
  const user = await requireUser();
  await requireAdmin();
  const supabase = await createClient();
  const invoiceId = String(formData.get("invoice_id") ?? "").trim();
  const comment = String(formData.get("comment") ?? "").trim();
  const attachmentUrl = String(formData.get("attachment_url") ?? "").trim() || null;
  if (!invoiceId || !comment) return;

  await supabase.from("invoice_comments").insert({
    invoice_id: invoiceId,
    author_id: user.id,
    comment,
    attachment_url: attachmentUrl
  });

  await writeAuditLog({
    userId: user.id,
    entity: "invoice_comment",
    entityId: invoiceId,
    action: "create",
    payload: { has_attachment: !!attachmentUrl }
  });

  await setSuccessToast("The comment on the account has been saved.");
  revalidatePath("/receipts");
  revalidatePath(`/receipts/${invoiceId}`);
}
