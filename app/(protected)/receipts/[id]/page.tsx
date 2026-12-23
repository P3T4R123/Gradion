import Link from "next/link";
import { notFound } from "next/navigation";
import { addInvoiceComment, deleteInvoice, markInvoicePaid, updateInvoiceStatus } from "@/app/(protected)/receipts/invoice-actions";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getPublicAppSettings } from "@/lib/app-settings";
import { formatDateHR } from "@/lib/date-format";
import { formatMoney } from "@/lib/utils/money";
import { StatusBadge } from "@/components/status-badge";

export default async function InvoiceDetailPage(props: { params: Promise<{ id: string } | Promise<{ id: string }>> }) {
  const params = await props.params;
  await requireAdmin();
  const { id } = await Promise.resolve(params);
  const supabase = await createClient();
  const [{ data: invoice }, { data: comments }, settings] = await Promise.all([
    supabase.from("invoices")
      .select("id, invoice_no, issue_date, due_date, amount, status, note, projects(name, client)")
      .eq("id", id).maybeSingle(),
    supabase.from("invoice_comments")
      .select("id, comment, attachment_url, created_at")
      .eq("invoice_id", id).order("created_at", { ascending: false }),
    getPublicAppSettings()
  ]);
  if (!invoice) notFound();
  const project = Array.isArray(invoice.projects) ? invoice.projects[0] : invoice.projects;
  const amount = formatMoney(Number(invoice.amount ?? 0), {
    format: settings.amount_format,
    currency: settings.default_currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/receipts#outgoing" className="text-sm text-slate-500 hover:text-slate-900">← Sve fakture</Link>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900">Faktura {invoice.invoice_no}</h1>
          <p className="mt-1 text-sm text-slate-500">{project?.name ?? "Projekt"} · {project?.client ?? "Kupac nije naveden"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/receipts/${id}/preview`} className="button secondary">Pregled računa</Link>
          <a href={`/api/invoices/${id}/pdf`} target="_blank" rel="noreferrer" className="button">Otvori PDF</a>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(300px,1fr)]">
        <div className="space-y-5">
          <article className="card">
            <h2 className="section-title">Podaci računa</h2>
            <dl className="mt-5 grid gap-5 sm:grid-cols-2">
              <div><dt className="text-sm text-slate-500">Iznos</dt><dd className="mt-1 text-xl font-semibold text-slate-900">{amount}</dd></div>
              <div><dt className="text-sm text-slate-500">Status</dt><dd className="mt-2"><StatusBadge status={invoice.status} /></dd></div>
              <div><dt className="text-sm text-slate-500">Datum izdavanja</dt><dd className="mt-1 font-medium">{formatDateHR(invoice.issue_date)}</dd></div>
              <div><dt className="text-sm text-slate-500">Datum dospijeća</dt><dd className="mt-1 font-medium">{formatDateHR(invoice.due_date)}</dd></div>
            </dl>
          </article>
          <article className="card">
            <h2 className="section-title">Komentari</h2>
            <form action={addInvoiceComment} className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <input type="hidden" name="invoice_id" value={id} />
              <label className="field sm:col-span-2"><span>Komentar</span><input name="comment" required /></label>
              <label className="field"><span>Poveznica na prilog (opcionalno)</span><input name="attachment_url" type="url" placeholder="https://..." /></label>
              <button type="submit" className="self-end secondary">Dodaj komentar</button>
            </form>
            <div className="mt-5 space-y-3">
              {(comments ?? []).map((comment) => (
                <div key={comment.id} className="rounded-xl border border-slate-200 p-4">
                  <p className="text-sm text-slate-500">{formatDateHR(comment.created_at)}</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm">{comment.comment}</p>
                  {comment.attachment_url ? <a href={comment.attachment_url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm underline">Otvori prilog</a> : null}
                </div>
              ))}
              {!comments?.length ? <p className="text-sm text-slate-500">Još nema komentara.</p> : null}
            </div>
          </article>
        </div>

        <aside className="space-y-5">
          <article className="card">
            <h2 className="section-title">Upravljanje</h2>
            {invoice.status !== "paid" ? <>
              <form action={updateInvoiceStatus} className="mt-4 grid gap-3">
                <input type="hidden" name="id" value={id} />
                <label className="field"><span>Status</span><select name="status" defaultValue={invoice.status}>
                  <option value="draft">Nacrt</option><option value="issued">Poslano</option><option value="cancelled">Otkazano</option>
                </select></label>
                <button type="submit" className="secondary">Spremi status</button>
              </form>
              <form action={markInvoicePaid} className="mt-5 grid gap-3 border-t border-slate-200 pt-5">
                <input type="hidden" name="id" value={id} />
                <label className="field"><span>Datum naplate</span><input name="payment_date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></label>
                <button type="submit">Označi naplaćeno</button>
              </form>
            </> : <p className="mt-4 text-sm text-slate-600">Račun je naplaćen.</p>}
          </article>
          {invoice.status !== "paid" ? <article className="card border-red-200">
            <h2 className="section-title">Brisanje fakture</h2>
            <p className="mt-2 text-sm text-slate-500">Ova radnja trajno uklanja fakturu.</p>
            <form action={deleteInvoice} className="mt-4">
              <input type="hidden" name="id" value={id} />
              <button type="submit" className="danger">Obriši račun</button>
            </form>
          </article> : null}
        </aside>
      </div>
    </section>
  );
}
