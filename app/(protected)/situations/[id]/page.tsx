import Link from "next/link";
import { notFound } from "next/navigation";
import { addSituationComment } from "@/app/(protected)/situations/actions";
import { updateInvoiceFromCertificate } from "@/app/(protected)/receipts/invoice-actions";
import { ActionMenu } from "@/components/action-menu";
import { PageHeader } from "@/components/page-header";
import { SituationEditor } from "@/components/situation-editor";
import { getCurrentRole, requireAdmin } from "@/lib/auth";
import { formatDateHR } from "@/lib/date-format";
import {
  getCollectedCentsFromComments,
  isCollectedSystemComment
} from "@/lib/situations-collected";
import { createClient } from "@/lib/supabase/server";

type ItemType = "category" | "section" | "item" | "subitem";

function normalizeItemType(value: string | null): ItemType {
  if (value === "category" || value === "section" || value === "subitem") {
    return value;
  }
  return "item";
}

export default async function SituationEditorPage(
  props: {
    params: Promise<{ id: string }>;
  }
) {
  const params = await props.params;
  await requireAdmin();
  const role = await getCurrentRole();
  const supabase = await createClient();

  let {
    data: certificate,
    error: certificateError
  } = await supabase
    .from("progress_certificates")
    .select(
      "id, name, status, created_at, period_from, period_to, project_id, cost_sheet_id, collected_to_date_cents, projects(name), cost_sheets(name)"
    )
    .eq("id", params.id)
    .single();
  let collectedFallbackMode = false;

  if (
    certificateError &&
    certificateError.message.toLowerCase().includes("collected_to_date_cents")
  ) {
    collectedFallbackMode = true;
    const fallback = await supabase
      .from("progress_certificates")
      .select(
        "id, name, status, created_at, period_from, period_to, project_id, cost_sheet_id, projects(name), cost_sheets(name)"
      )
      .eq("id", params.id)
      .single();
    certificate = (fallback.data as typeof certificate) ?? null;
    certificateError = fallback.error;
  }

  if (!certificate) {
    notFound();
  }

  const [{ data: boqItems }, { data: currentItems }, { data: previousCertificate }, { data: comments }, { data: invoice }] =
    await Promise.all([
      supabase
        .from("cost_sheet_items")
        .select(
          "id, position, item_type, parent_item_id, code, sub_label, description, unit, quantity, unit_price"
        )
        .eq("cost_sheet_id", certificate.cost_sheet_id)
        .is("deleted_at", null)
        .order("position", { ascending: true }),
      supabase
        .from("progress_certificate_items")
        .select("cost_sheet_item_id, executed_quantity, unit_price")
        .eq("certificate_id", certificate.id),
      supabase
        .from("progress_certificates")
        .select("id, created_at")
        .eq("cost_sheet_id", certificate.cost_sheet_id)
        .lt("created_at", certificate.created_at)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("situation_comments")
        .select("id, comment, attachment_url, created_at")
        .eq("certificate_id", certificate.id)
        .order("created_at", { ascending: false })
        .limit(30),
      supabase
        .from("invoices")
        .select("id, invoice_no, status")
        .eq("progress_certificate_id", certificate.id)
        .maybeSingle()
    ]);

  let otherItems: Array<{ cost_sheet_item_id: string; executed_quantity: number | string | null }> = [];
  if (previousCertificate?.id) {
    const { data } = await supabase
      .from("progress_certificate_items")
      .select("cost_sheet_item_id, executed_quantity")
      .eq("certificate_id", previousCertificate.id);
    otherItems = data ?? [];
  }

  const currentByItem = new Map<
    string,
    { executed_quantity: number; unit_price: number }
  >();
  for (const item of currentItems ?? []) {
    currentByItem.set(item.cost_sheet_item_id, {
      executed_quantity: Number(item.executed_quantity ?? 0),
      unit_price: Number(item.unit_price ?? 0)
    });
  }

  const alreadyExecutedByItem = new Map<string, number>();
  for (const item of otherItems) {
    alreadyExecutedByItem.set(
      item.cost_sheet_item_id,
      Number(item.executed_quantity ?? 0)
    );
  }

  const rows = (boqItems ?? []).map((item) => {
    const current = currentByItem.get(item.id);
    return {
      cost_sheet_item_id: item.id,
      position: Number(item.position ?? 0),
      item_type: normalizeItemType(item.item_type),
      parent_item_id: item.parent_item_id ?? null,
      code: item.code ?? "",
      sub_label: item.sub_label ?? null,
      description: item.description ?? "",
      unit: item.unit ?? "-",
      total_quantity: Number(item.quantity ?? 0),
      boq_unit_price: Number(item.unit_price ?? 0),
      already_executed: alreadyExecutedByItem.get(item.id) ?? 0,
      executed_quantity: current?.executed_quantity ?? 0,
      unit_price: current?.unit_price ?? Number(item.unit_price ?? 0)
    };
  });

  const collectedToDateCents = collectedFallbackMode
    ? await getCollectedCentsFromComments(supabase, certificate.id)
    : Number((certificate as { collected_to_date_cents?: number } | null)?.collected_to_date_cents ?? 0);

  const visibleComments = (comments ?? []).filter(
    (row) => !isCollectedSystemComment(row.comment)
  );

  return (
    <section className="space-y-4">
      <PageHeader
        eyebrow="Documents / progress certificate editor"
        title={certificate.name}
        description={`Project: ${(certificate.projects as { name?: string } | null)?.name ?? "-"} . Here, the summary, table, and comments are deliberately separated to keep the calculation clear.`}
        focusText="First check the summary and deviations, then enter the derivative. Only after that, lock the progress certificate or update the account."
        meta={[
          `Status: ${certificate.status}`,
          `Bill of quantities: ${(certificate.cost_sheets as { name?: string } | null)?.name ?? "-"}`,
          `Redova: ${rows.length}`
        ]}
        tabs={[
          { href: "#editor-summary", label: "Summary" },
          { href: "#editor-table", label: "Table" },
          { href: "#construction-book", label: "Construction log" },
          { href: "#comments", label: "Comments" }
        ]}
        actions={
          <>
            <ActionMenu
              label="Documents and export"
              items={[
                {
                  label: "PDF progress certificates",
                  description: "Cumulative state, includes derived from earlier progress certificates.",
                  href: `/api/situations/${certificate.id}/pdf`,
                  newTab: true
                },
                {
                  label: "List of items of this progress certificate",
                  description: "Only items that have been added or changed now.",
                  href: `/api/situations/${certificate.id}/items-pdf`,
                  newTab: true
                },
                {
                  label: "Summary (Excel)",
                  description: "Tabular export of recap.",
                  href: `/api/situations/${certificate.id}/recap-export`
                },
                {
                  label: "Construction log",
                  description: "Export of construction log records.",
                  href: `/api/situations/${certificate.id}/construction-book/export`
                }
              ]}
            />
            <Link href="/situations" className="button secondary">Back to progress certificates
            </Link>
          </>
        }
      />

      <div className="row">
        {invoice?.id ? (
          <form action={updateInvoiceFromCertificate}>
            <input type="hidden" name="certificate_id" value={certificate.id} />
            <button type="submit" className="secondary">Update account
            </button>
          </form>
        ) : null}
        <Link href={`/cost-sheets/${certificate.cost_sheet_id}`} className="button secondary">Open the bill of quantities
        </Link>
      </div>

      <SituationEditor
        certificateId={certificate.id}
        canEditLayout={role === "admin"}
        initialName={certificate.name}
        initialStatus={certificate.status === "final" ? "final" : "draft"}
        initialPeriodFrom={certificate.period_from}
        initialPeriodTo={certificate.period_to}
        initialCollectedToDateCents={Math.max(0, collectedToDateCents)}
        projectName={(certificate.projects as { name?: string } | null)?.name ?? "-"}
        costSheetName={(certificate.cost_sheets as { name?: string } | null)?.name ?? "-"}
        rows={rows}
      />

      <article id="comments" className="card space-y-3">
        <div>
          <h3 className="section-title">Comments and attachments</h3>
          <p className="section-subtitle">Operational notes on this progress certificate.</p>
        </div>
        <form action={addSituationComment} className="form-grid">
          <input type="hidden" name="certificate_id" value={certificate.id} />
          <label className="field">
            <span>Comment</span>
            <input name="comment" required />
          </label>
          <label className="field">
            <span>Attachment URL (optional)</span>
            <input name="attachment_url" placeholder="https://..." />
          </label>
          <div className="md:col-span-2">
            <button type="submit">Save comment</button>
          </div>
        </form>

        <div className="space-y-2">
          {visibleComments.map((row) => (
            <article key={row.id} className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-sm text-slate-800">{row.comment}</p>
              <div className="mt-1 row-between">
                <span className="small">{formatDateHR(row.created_at)}</span>
                {row.attachment_url ? (
                  <a href={row.attachment_url} target="_blank" rel="noreferrer" className="text-sm font-semibold">
                    Attachment
                  </a>
                ) : null}
              </div>
            </article>
          ))}
          {visibleComments.length === 0 ? <p className="small">No comments.</p> : null}
        </div>
      </article>
    </section>
  );
}
