import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export default async function InvoicePreviewPage(
  props: {
    params: Promise<{ id: string } | Promise<{ id: string }>>;
  }
) {
  const params = await props.params;
  await requireAdmin();
  const supabase = await createClient();
  const resolvedParams = await Promise.resolve(params);

  const { data: invoice } = await supabase
    .from("invoices")
    .select("id, invoice_no, projects(name)")
    .eq("id", resolvedParams.id)
    .single();

  if (!invoice) {
    notFound();
  }

  return (
    <section className="space-y-4">
      <div className="row-between">
        <div>
          <h2 className="section-title">PDF preview računa</h2>
          <p className="section-subtitle">
            {invoice.invoice_no} | {(invoice.projects as { name?: string } | null)?.name ?? "-"}
          </p>
        </div>
        <div className="row">
          <a className="button secondary" href={`/api/invoices/${invoice.id}/pdf`} target="_blank" rel="noreferrer">
            Otvori PDF u novom tabu
          </a>
          <Link href="/receipts" className="button secondary">
            Natrag
          </Link>
        </div>
      </div>

      <article className="card">
        <iframe
          title={`Preview ${invoice.invoice_no}`}
          src={`/api/invoices/${invoice.id}/pdf`}
          className="h-[78vh] w-full rounded-xl border border-slate-200"
        />
      </article>
    </section>
  );
}
