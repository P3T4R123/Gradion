import { receiptDownloadUrl } from "@/lib/receipt-download";
import ReceiptsList from "@/app/(protected)/receipts/ReceiptsList";
import Link from "next/link";
import { FilterBar } from "@/components/filter-bar";
import { PageHeader } from "@/components/page-header";
import { getPublicAppSettings } from "@/lib/app-settings";
import { formatDateHR } from "@/lib/date-format";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils/money";
import { StatusBadge } from "@/components/status-badge";

type SearchParams = {
  project?: string;
  scope?: string;
  category?: string;
  from?: string;
  to?: string;
};

export default async function ReceiptsPage({
  searchParams
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireAdmin();
  const settings = await getPublicAppSettings();

  const params = await searchParams;
  const project = params.project ?? "";
  const scopeRaw = params.scope ?? "";
  const scope = scopeRaw === "project" || scopeRaw === "overhead" ? scopeRaw : "";
  const category = params.category ?? "";
  const from = params.from ?? "";
  const to = params.to ?? "";

  const supabase = await createClient();

  const projectsQuery = supabase
    .from("projects")
    .select("id, name")
    .order("name", { ascending: true });

  let receiptsQuery = supabase
    .from("expenses")
    .select("id, amount, category, date, image_url, scope, project_id, projects(name)")
    .not("image_url", "is", null)
    .is("deleted_at", null)
    .order("date", { ascending: false })
    .limit(100);

  if (project) {
    receiptsQuery = receiptsQuery.eq("project_id", project);
  }

  if (category) {
    receiptsQuery = receiptsQuery.eq("category", category);
  }

  if (scope) {
    receiptsQuery = receiptsQuery.eq("scope", scope);
  }

  if (from) {
    receiptsQuery = receiptsQuery.gte("date", from);
  }

  if (to) {
    receiptsQuery = receiptsQuery.lte("date", to);
  }

  let invoicesQuery = supabase
    .from("invoices")
    .select("id, invoice_no, issue_date, due_date, amount, status, project_id, projects(name)")
    .order("issue_date", { ascending: false })
    .limit(80);

  if (project) {
    invoicesQuery = invoicesQuery.eq("project_id", project);
  }

  const [{ data: projects }, { data: receipts }, { data: invoices }, { data: invoiceComments }] = await Promise.all([
    projectsQuery,
    receiptsQuery,
    invoicesQuery,
    supabase
      .from("invoice_comments")
      .select("id, invoice_id")
  ]);

  const availableCategories = Array.from(
    new Set((receipts ?? []).map((item) => item.category).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const normalizedReceipts = (receipts ?? [])
    .filter((item) => !!item.image_url)
    .map((item) => ({
      id: item.id,
      date: formatDateHR(item.date),
      amount: Number(item.amount),
      category: item.category,
      projectName:
        item.scope === "overhead"
          ? "Overhead"
          : (item.projects as { name?: string } | null)?.name ?? "-",
      imageUrl: receiptDownloadUrl(item.image_url ?? "")
    }));
  const totalReceipts = normalizedReceipts.length;
  const totalAmount = normalizedReceipts.reduce((acc, item) => acc + Number(item.amount ?? 0), 0);
  const avgAmount = totalReceipts > 0 ? totalAmount / totalReceipts : 0;
  const money = (value: number, fractionDigits = 2) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits
    });
  const commentsByInvoice = new Map<string, number>();
  for (const row of invoiceComments ?? []) {
    commentsByInvoice.set(row.invoice_id, (commentsByInvoice.get(row.invoice_id) ?? 0) + 1);
  }

  return (
    <section className="space-y-5">
      <PageHeader
        eyebrow="Finance / Accounts"
        title="Invoices"
        description="Outbound invoices from progress certificates and inbound expense accounts are separated into two clear views."
        focusTitle="Order"
        focusText="The invoice is created from the completed progress certificate. The incoming invoice belongs to the cost and does not enter into the same flow."
        tabs={[
          { href: "#outgoing", label: "Outgoing invoices" },
          { href: "#incoming", label: "Input accounts" }
        ]}
        actions={
          <>
            <Link href="/situations" className="button">Create from the progress certificate
            </Link>
            <Link href="/expenses" className="button secondary">New cost
            </Link>
          </>
        }
      />

      <nav className="queue-choice-grid" aria-label="Select the type of document">
        <a href="#outgoing" className="queue-choice">
          <span className="queue-choice-title">Outgoing invoices</span>
          <span className="queue-choice-copy">Invoices to customers arising from progress certificates, with the status of sending and collection.
          </span>
          <span className="queue-choice-cta">Open invoices →</span>
        </a>
        <a href="#incoming" className="queue-choice">
          <span className="queue-choice-title">Receipts and slips</span>
          <span className="queue-choice-copy">Scanned proofs of project and overhead costs of suppliers.
          </span>
          <span className="queue-choice-cta">Open incoming accounts →</span>
        </a>
      </nav>

      <div className="stat-grid">
        <article className="stat-card">
          <p className="stat-label">Entry documents</p>
          <p className="stat-value">{totalReceipts}</p>
          <p className="stat-meta">Based on the current filter</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Total value</p>
          <p className="stat-value">{money(totalAmount, 0)}</p>
          <p className="stat-meta">Sum of displayed items</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Average input invoice</p>
          <p className="stat-value">{money(avgAmount, 0)}</p>
          <p className="stat-meta">Per item</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Categories</p>
          <p className="stat-value">{availableCategories.length}</p>
          <p className="stat-meta">Within the selected range</p>
        </article>
      </div>
      <div id="incoming" className="space-y-4 scroll-mt-28">
      <FilterBar title="Receipts and slips" subtitle="Filter cost evidence by project, category and date.">
        <form className="form-grid" method="GET">
          <label className="field">
            <span>Expense type</span>
            <select name="scope" defaultValue={scope}>
              <option value="">All types</option>
              <option value="project">Project</option>
              <option value="overhead">General</option>
            </select>
          </label>
          <label className="field">
            <span>Project</span>
            <select name="project" defaultValue={project}>
              <option value="">All projects</option>
              {(projects ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Category</span>
            <select name="category" defaultValue={category}>
              <option value="">All categories</option>
              {availableCategories.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Date of</span>
            <input name="from" type="date" defaultValue={from} />
          </label>

          <label className="field">
            <span>Date to</span>
            <input name="to" type="date" defaultValue={to} />
          </label>

          <div className="flex items-end gap-2">
            <button type="submit">Apply filters</button>
            <Link href="/receipts" className="button secondary">
              Reset
            </Link>
          </div>
        </form>
      </FilterBar>

      <ReceiptsList
        receipts={normalizedReceipts}
        amountFormat={settings.amount_format}
        currency={settings.default_currency}
      />
      </div>

      <article id="outgoing" className="card scroll-mt-28">
        <div className="mb-4">
          <h3 className="section-title">Outgoing invoices</h3>
          <p className="section-subtitle">Invoices to customers: PDF overview, due date, status and billing record.
          </p>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Number</th>
                <th>Project</th>
                <th>Issued</th>
                <th>It will be due</th>
                <th className="text-right">Amount</th>
                <th>Status</th>
                <th>Comments</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {(invoices ?? []).map((invoice) => (
                <tr key={invoice.id}>
                  <td className="font-medium text-slate-900">{invoice.invoice_no}</td>
                  <td>{(invoice.projects as { name?: string } | null)?.name ?? "-"}</td>
                  <td>{formatDateHR(invoice.issue_date)}</td>
                  <td>{formatDateHR(invoice.due_date)}</td>
                  <td className="num">{money(Number(invoice.amount ?? 0), 2)}</td>
                  <td>
                    <StatusBadge status={invoice.status} />
                  </td>
                  <td>{commentsByInvoice.get(invoice.id) ?? 0}</td>
                  <td>
                    <div className="flex flex-wrap gap-2 whitespace-nowrap">
                      <Link href={`/receipts/${invoice.id}`} className="button secondary">Open it</Link>
                      <Link href={`/receipts/${invoice.id}/preview`} className="button secondary">Overview</Link>
                      <a href={`/api/invoices/${invoice.id}/pdf`} className="button secondary" target="_blank" rel="noreferrer">PDF</a>
                    </div>
                  </td>
                </tr>
              ))}
              {(invoices ?? []).length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">No account.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
