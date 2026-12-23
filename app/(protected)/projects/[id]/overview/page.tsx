import { receiptDownloadUrl } from "@/lib/receipt-download";
import { loadCostedWorkLogs } from "@/lib/worker-settlement-server";
import Link from "next/link";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { getPublicAppSettings } from "@/lib/app-settings";
import { requireUser } from "@/lib/auth";
import { formatDateHR } from "@/lib/date-format";
import { getLegacyArchivesWithFallback } from "@/lib/legacy-archives";
import { createClient } from "@/lib/supabase/server";
import { vatRateForProjectId } from "@/lib/tax";
import { formatMoney } from "@/lib/utils/money";

function sumAmount(items: Array<{ amount: number | null }>) {
  return items.reduce((acc, item) => acc + Number(item.amount ?? 0), 0);
}

export default async function ProjectOverviewPage(
  props: {
    params: Promise<{ id: string }>;
  }
) {
  const params = await props.params;
  await requireUser();
  const settings = await getPublicAppSettings();
  const supabase = await createClient();

  const [
    { data: project },
    { data: costSheets },
    { data: situations },
    { data: invoices },
    { data: expenses },
    { data: income },
    { data: workLogs },
    { data: changeOrders },
    { data: projectWorkers }
  ] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, status, client, contract_value")
      .eq("id", params.id)
      .maybeSingle(),
    supabase
      .from("cost_sheets")
      .select("id, name, status, created_at")
      .eq("project_id", params.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("progress_certificates")
      .select("id, name, status, created_at, period_from, period_to")
      .eq("project_id", params.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("invoices")
      .select("id, invoice_no, issue_date, due_date, amount, status")
      .eq("project_id", params.id)
      .order("issue_date", { ascending: false }),
    supabase
      .from("expenses")
      .select("id, amount")
      .eq("project_id", params.id)
      .eq("scope", "project")
      .is("deleted_at", null),
    supabase
      .from("income")
      .select("id, amount, date, note")
      .eq("project_id", params.id)
      .is("deleted_at", null)
      .order("date", { ascending: false }),
    loadCostedWorkLogs(supabase, {projectId:params.id}),
    supabase
      .from("project_change_orders")
      .select("id, amount, status")
      .eq("project_id", params.id),
    supabase.from("project_workers").select("id").eq("project_id", params.id)
  ]);

  if (!project) {
    return (
      <section className="card">
        <p className="small">Project not found.</p>
      </section>
    );
  }
  const vatRate = vatRateForProjectId(project.id, settings);

  const certificateIds = (situations ?? []).map((row) => row.id);
  let situationItems: Array<{ certificate_id: string; line_total: number | string | null }> = [];
  if (certificateIds.length > 0) {
    const { data } = await supabase
      .from("progress_certificate_items")
      .select("certificate_id, line_total")
      .in("certificate_id", certificateIds);
    situationItems = data ?? [];
  }
  const situationTotalById = new Map<string, number>();
  for (const item of situationItems) {
    situationTotalById.set(
      item.certificate_id,
      (situationTotalById.get(item.certificate_id) ?? 0) + Number(item.line_total ?? 0)
    );
  }

  const legacyArchives = await getLegacyArchivesWithFallback(supabase, {
    projectIds: [params.id],
    projectNameById: new Map([[project.id, project.name]]),
    limit: 500
  });

  const paidLegacyGross = legacyArchives.reduce((acc, row) => {
    if (!row.is_paid) return acc;
    const payoutNet =
      Math.max(0, Number(row.total_net_cents ?? 0) - Number(row.paid_to_date_net_cents ?? 0)) / 100;
    return acc + payoutNet * (1 + vatRate);
  }, 0);

  const approvedChangeTotal = (changeOrders ?? [])
    .filter((row) => row.status === "approved")
    .reduce((acc, row) => acc + Number(row.amount ?? 0), 0);
  const planTotal = Number(project.contract_value ?? 0) + approvedChangeTotal;
  const latestSituation = (situations ?? [])[0] ?? null;
  const executedNet = latestSituation ? Number(situationTotalById.get(latestSituation.id) ?? 0) : 0;
  const executedPlanRatioPct = planTotal > 0 ? (executedNet / planTotal) * 100 : 0;
  const invoicedTotal = (invoices ?? [])
    .filter((row) => row.status !== "draft" && row.status !== "cancelled")
    .reduce((acc, row) => acc + Number(row.amount ?? 0), 0);
  const invoicePaidTotal = (invoices ?? [])
    .filter((row) => row.status === "paid")
    .reduce((acc, row) => acc + Number(row.amount ?? 0), 0);
  const incomeTotal = sumAmount(income ?? []);
  const collectedTotal = incomeTotal + paidLegacyGross;
  const expenseTotal = sumAmount(expenses ?? []);
  const laborCost = (workLogs ?? []).reduce((acc, row) => {
    return acc + Number(row.earned_amount ?? 0);
  }, 0);
  const totalCost = expenseTotal + laborCost;
  const marginTotal = collectedTotal - totalCost;
  const hasFieldActivity = (expenses ?? []).length > 0 || (workLogs ?? []).length > 0;
  const hasPaidInvoice = (invoices ?? []).some((row) => row.status === "paid");

  const money = (value: number) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  const onboardingSteps = [
    {
      label: "1. Setting up the project",
      done: Boolean(project.client) && (projectWorkers ?? []).length > 0,
      href: `/projects?q=${encodeURIComponent(project.name)}#list`,
      action: "Complete the project data"
    },
    {
      label: "2. Plan and bill of quantities",
      done: (costSheets ?? []).length > 0,
      href: `/cost-sheets?projectId=${project.id}`,
      action: "Add the first invoice"
    },
    {
      label: "3. Performance",
      done: hasFieldActivity,
      href: "/quick-entry",
      action: "Enter the first cost or working hours"
    },
    {
      label: "4. The progress certificate",
      done: (situations ?? []).length > 0,
      href: `/situations?projectId=${project.id}`,
      action: "Create the first progress certificate"
    },
    {
      label: "5. Invoice",
      done: (invoices ?? []).length > 0,
      href:
        (situations ?? []).length > 0
          ? `/situations?projectId=${project.id}`
          : `/cost-sheets?projectId=${project.id}`,
      action: "Create an invoice from the progress certificate"
    },
    {
      label: "6. Billing",
      done: hasPaidInvoice,
      href: `/receipts?project=${project.id}#outgoing`,
      action: "Evidentiraj naplatu"
    }
  ];
  const onboardingDone = onboardingSteps.filter((step) => step.done).length;
  const nextChecklistStep = onboardingSteps.find((step) => !step.done) ?? null;

  return (
    <section className="space-y-5">
      <PageHeader
        eyebrow="Construction site / Project cockpit"
        title={project.name}
        description={`Client: ${project.client ?? "-"} . Status: ${project.status} . This is the central screen for the finances, documents and operational context of the project.`}
        focusText="Do not open modules blindly. First, check the plan here, executed, accounts and documents, and only then go deeper."
        meta={[
          `Status: ${project.status}`,
          vatRate === 0 ? "VAT reverse charge" : "VAT 25%",
          `Progress certificate: ${(situations ?? []).length}`,
          `Faktura: ${(invoices ?? []).length}`
        ]}
        tabs={[
          { href: "#workflow", label: "Work flow" },
          { href: "#finance", label: "Finance" },
          { href: "#documents", label: "Documents" },
          { href: "#collections", label: "Payments" }
        ]}
        actions={
          <>
            {nextChecklistStep ? (
              <Link href={nextChecklistStep.href} className="button">
                {nextChecklistStep.action}
              </Link>
            ) : null}
            <Link href="/projects" className="button secondary">All projects
            </Link>
          </>
        }
      />

      <section id="workflow" className="guide-grid lg:grid-cols-[1.3fr,1fr]">
        <article className="card">
          <div className="row-between">
            <div>
              <h3 className="section-title">Project workflow</h3>
              <p className="section-subtitle">Business order from project setup to billing.
              </p>
            </div>
            <span className="helper-chip">
              {onboardingDone}/{onboardingSteps.length} done
            </span>
          </div>
          <div className="mt-4 grid gap-3">
            {onboardingSteps.map((step) => (
              <div key={step.label} className="checklist-row">
                <div>
                  <p className="font-semibold text-slate-900">{step.label}</p>
                  <p className="small">{step.done ? "Set" : step.action}</p>
                </div>
                <div className="row">
                  <span className={`checklist-badge ${step.done ? "is-done" : "is-pending"}`}>
                    {step.done ? "Done" : "Pending"}
                  </span>
                  {!step.done ? (
                    <Link href={step.href} className="button secondary">Open it
                    </Link>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="guide-card">
          <p className="page-focus-title">The next step</p>
          <p className="mt-1 text-sm text-slate-700">
            {nextChecklistStep
              ? `The biggest gain now is: ${nextChecklistStep.action.toLowerCase()}.`
              : "Basic onboarding is closed. Now go to finance, billing and margin."}
          </p>
          {nextChecklistStep ? (
            <Link href={nextChecklistStep.href} className="button secondary mt-4">
              {nextChecklistStep.action}
            </Link>
          ) : (
            <Link href="/dashboard" className="button secondary mt-4">
              Back to dashboard
            </Link>
          )}
        </article>
      </section>

      <div id="finance" className="kpi-grid sm:grid-cols-2 xl:grid-cols-4">
        <article className="kpi-card bg-white">
          <p className="kpi-label">Plan (contract + change orders)</p>
          <h3 className="kpi-value">{money(planTotal)}</h3>
          <p className="kpi-meta">Change orders approved: {money(approvedChangeTotal)}</p>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Derived (net)</p>
          <h3 className="kpi-value">{money(executedNet)}</h3>
          <p className="kpi-meta">Latest certificate: {latestSituation?.name ?? "-"}</p>
          <p className="kpi-meta">Plan/Executed: {planTotal > 0 ? `${executedPlanRatioPct.toFixed(1)}%` : "-"}
          </p>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Invoiced</p>
          <h3 className="kpi-value">{money(invoicedTotal)}</h3>
          <p className="kpi-meta">Paid invoices: {money(invoicePaidTotal)}</p>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Charged in total</p>
          <h3 className="kpi-value">{money(collectedTotal)}</h3>
          <p className="kpi-meta">Old PS paid: {money(paidLegacyGross)}</p>
        </article>
      </div>

      <div id="collections" className="kpi-grid sm:grid-cols-2 xl:grid-cols-4">
        <article className="kpi-card bg-white">
          <p className="kpi-label">Cost (material + services)</p>
          <h3 className="kpi-value">{money(expenseTotal)}</h3>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Labor cost</p>
          <h3 className="kpi-value">{money(laborCost)}</h3>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Total cost</p>
          <h3 className="kpi-value">{money(totalCost)}</h3>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Margin</p>
          <h3 className="kpi-value">{money(marginTotal)}</h3>
        </article>
      </div>

      <article id="documents" className="card">
        <div className="mb-4">
          <h3 className="section-title">Review of documents</h3>
          <p className="section-subtitle">Everything related to this project in one place.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Bills of quantities</p>
            <p className="text-xl font-semibold text-slate-900">{(costSheets ?? []).length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Progress certificates</p>
            <p className="text-xl font-semibold text-slate-900">{(situations ?? []).length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Old progress certificates (PDF)</p>
            <p className="text-xl font-semibold text-slate-900">{legacyArchives.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Invoices</p>
            <p className="text-xl font-semibold text-slate-900">{(invoices ?? []).length}</p>
          </div>
        </div>
      </article>

      <article className="card">
        <div className="mb-4 row-between">
          <div>
            <h3 className="section-title">Progress certificates</h3>
            <p className="section-subtitle">Documents and amounts according to the progress certificate.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th className="text-right">Total net</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {(situations ?? []).map((row) => (
                <tr key={row.id}>
                  <td className="font-medium text-slate-900">{row.name}</td>
                  <td>
                    <StatusBadge status={row.status} />
                  </td>
                  <td className="num">{money(situationTotalById.get(row.id) ?? 0)}</td>
                  <td>{formatDateHR(row.created_at)}</td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      <Link href={`/situations/${row.id}`} className="button secondary">Open it</Link>
                      <a href={`/api/situations/${row.id}/items-pdf`} target="_blank" rel="noreferrer" className="button secondary">List of items</a>
                    </div>
                  </td>
                </tr>
              ))}
              {(situations ?? []).length === 0 ? <EmptyTableStateRow colSpan={5} /> : null}
            </tbody>
          </table>
        </div>
      </article>

      <article className="card">
        <div className="mb-4 row-between">
          <div>
            <h3 className="section-title">Old progress certificates (PDF)</h3>
            <p className="section-subtitle">Archive of old progress certificates and billing status.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Name</th>
                <th className="text-right">For payment net</th>
                <th className="text-right">Grand total</th>
                <th>Paid</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {legacyArchives.map((row) => {
                const payoutNet =
                  Math.max(0, Number(row.total_net_cents ?? 0) - Number(row.paid_to_date_net_cents ?? 0)) / 100;
                const payoutGross = payoutNet * (1 + vatRate);
                return (
                  <tr key={`${row.source}-${row.source_id}`}>
                    <td className="font-medium text-slate-900">{row.title}</td>
                    <td className="num">{money(payoutNet)}</td>
                    <td className="num">{money(payoutGross)}</td>
                    <td>
                      {row.is_paid ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-700">☑ Paid
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">☐ Not paid
                        </span>
                      )}
                    </td>
                    <td>{formatDateHR(row.created_at)}</td>
                    <td>
                      <a href={receiptDownloadUrl(row.pdf_url)} target="_blank" rel="noreferrer" className="button secondary">Open the PDF
                      </a>
                    </td>
                  </tr>
                );
              })}
              {legacyArchives.length === 0 ? <EmptyTableStateRow colSpan={6} /> : null}
            </tbody>
          </table>
        </div>
      </article>

      <article className="card">
        <div className="mb-4 row-between">
          <div>
            <h3 className="section-title">Invoices</h3>
            <p className="section-subtitle">Overview of all accounts on the project.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Account number</th>
                <th>Date</th>
                <th>It will be due</th>
                <th className="text-right">Amount</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {(invoices ?? []).map((row) => (
                <tr key={row.id}>
                  <td className="font-medium text-slate-900">{row.invoice_no}</td>
                  <td>{formatDateHR(row.issue_date)}</td>
                  <td>{formatDateHR(row.due_date)}</td>
                  <td className="num">{money(Number(row.amount ?? 0))}</td>
                  <td>
                    <StatusBadge status={row.status} />
                  </td>
                  <td>
                    <Link href={`/receipts/${row.id}/preview`} className="button secondary">Open it
                    </Link>
                  </td>
                </tr>
              ))}
              {(invoices ?? []).length === 0 ? <EmptyTableStateRow colSpan={6} /> : null}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
