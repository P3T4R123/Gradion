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
        <p className="small">Projekt nije pronađen.</p>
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
      label: "1. Postavljanje projekta",
      done: Boolean(project.client) && (projectWorkers ?? []).length > 0,
      href: `/projects?q=${encodeURIComponent(project.name)}#list`,
      action: "Dovrši podatke projekta"
    },
    {
      label: "2. Plan i troškovnik",
      done: (costSheets ?? []).length > 0,
      href: `/cost-sheets?projectId=${project.id}`,
      action: "Dodaj prvi troškovnik"
    },
    {
      label: "3. Izvođenje",
      done: hasFieldActivity,
      href: "/quick-entry",
      action: "Unesi prvi trošak ili radne sate"
    },
    {
      label: "4. Situacija",
      done: (situations ?? []).length > 0,
      href: `/situations?projectId=${project.id}`,
      action: "Kreiraj prvu situaciju"
    },
    {
      label: "5. Faktura",
      done: (invoices ?? []).length > 0,
      href:
        (situations ?? []).length > 0
          ? `/situations?projectId=${project.id}`
          : `/cost-sheets?projectId=${project.id}`,
      action: "Izradi fakturu iz situacije"
    },
    {
      label: "6. Naplata",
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
        eyebrow="Gradilište / Projektni cockpit"
        title={project.name}
        description={`Klijent: ${project.client ?? "-"}. Status: ${project.status}. Ovo je centralni ekran za financije, dokumente i operativni kontekst projekta.`}
        focusText="Ne otvaraj module naslijepo. Prvo ovdje provjeri plan, izvedeno, račune i dokumente, pa tek onda idi dublje."
        meta={[
          `Status: ${project.status}`,
          vatRate === 0 ? "Prijenos porezne obveze" : "PDV 25%",
          `Situacija: ${(situations ?? []).length}`,
          `Faktura: ${(invoices ?? []).length}`
        ]}
        tabs={[
          { href: "#workflow", label: "Tijek rada" },
          { href: "#finance", label: "Financije" },
          { href: "#documents", label: "Dokumenti" },
          { href: "#collections", label: "Naplata" }
        ]}
        actions={
          <>
            {nextChecklistStep ? (
              <Link href={nextChecklistStep.href} className="button">
                {nextChecklistStep.action}
              </Link>
            ) : null}
            <Link href="/projects" className="button secondary">
              Svi projekti
            </Link>
          </>
        }
      />

      <section id="workflow" className="guide-grid lg:grid-cols-[1.3fr,1fr]">
        <article className="card">
          <div className="row-between">
            <div>
              <h3 className="section-title">Tijek projekta</h3>
              <p className="section-subtitle">
                Poslovni redoslijed od postavljanja projekta do naplate.
              </p>
            </div>
            <span className="helper-chip">
              {onboardingDone}/{onboardingSteps.length} gotovo
            </span>
          </div>
          <div className="mt-4 grid gap-3">
            {onboardingSteps.map((step) => (
              <div key={step.label} className="checklist-row">
                <div>
                  <p className="font-semibold text-slate-900">{step.label}</p>
                  <p className="small">{step.done ? "Postavljeno" : step.action}</p>
                </div>
                <div className="row">
                  <span className={`checklist-badge ${step.done ? "is-done" : "is-pending"}`}>
                    {step.done ? "Gotovo" : "Ceka"}
                  </span>
                  {!step.done ? (
                    <Link href={step.href} className="button secondary">
                      Otvori
                    </Link>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="guide-card">
          <p className="page-focus-title">Sljedeći korak</p>
          <p className="mt-1 text-sm text-slate-700">
            {nextChecklistStep
              ? `Najveći dobitak sad je: ${nextChecklistStep.action.toLowerCase()}.`
              : "Osnovni onboarding je zatvoren. Sada idi na financije, naplatu i maržu."}
          </p>
          {nextChecklistStep ? (
            <Link href={nextChecklistStep.href} className="button secondary mt-4">
              {nextChecklistStep.action}
            </Link>
          ) : (
            <Link href="/dashboard" className="button secondary mt-4">
              Na dashboard
            </Link>
          )}
        </article>
      </section>

      <div id="finance" className="kpi-grid sm:grid-cols-2 xl:grid-cols-4">
        <article className="kpi-card bg-white">
          <p className="kpi-label">Plan (ugovor + aneksi)</p>
          <h3 className="kpi-value">{money(planTotal)}</h3>
          <p className="kpi-meta">Aneksi odobreni: {money(approvedChangeTotal)}</p>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Izvedeno (neto)</p>
          <h3 className="kpi-value">{money(executedNet)}</h3>
          <p className="kpi-meta">Zadnja PS: {latestSituation?.name ?? "-"}</p>
          <p className="kpi-meta">
            Plan/Izvedeno: {planTotal > 0 ? `${executedPlanRatioPct.toFixed(1)}%` : "-"}
          </p>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Fakturirano</p>
          <h3 className="kpi-value">{money(invoicedTotal)}</h3>
          <p className="kpi-meta">Plaćeni računi: {money(invoicePaidTotal)}</p>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Naplaćeno ukupno</p>
          <h3 className="kpi-value">{money(collectedTotal)}</h3>
          <p className="kpi-meta">Stare PS plaćeno: {money(paidLegacyGross)}</p>
        </article>
      </div>

      <div id="collections" className="kpi-grid sm:grid-cols-2 xl:grid-cols-4">
        <article className="kpi-card bg-white">
          <p className="kpi-label">Trošak (materijal + usluge)</p>
          <h3 className="kpi-value">{money(expenseTotal)}</h3>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Trošak rada</p>
          <h3 className="kpi-value">{money(laborCost)}</h3>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Ukupni trošak</p>
          <h3 className="kpi-value">{money(totalCost)}</h3>
        </article>
        <article className="kpi-card bg-white">
          <p className="kpi-label">Marža</p>
          <h3 className="kpi-value">{money(marginTotal)}</h3>
        </article>
      </div>

      <article id="documents" className="card">
        <div className="mb-4">
          <h3 className="section-title">Pregled dokumenata</h3>
          <p className="section-subtitle">Sve vezano uz ovaj projekt na jednom mjestu.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Troškovnici</p>
            <p className="text-xl font-semibold text-slate-900">{(costSheets ?? []).length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Privremene situacije</p>
            <p className="text-xl font-semibold text-slate-900">{(situations ?? []).length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Stare situacije (PDF)</p>
            <p className="text-xl font-semibold text-slate-900">{legacyArchives.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Računi</p>
            <p className="text-xl font-semibold text-slate-900">{(invoices ?? []).length}</p>
          </div>
        </div>
      </article>

      <article className="card">
        <div className="mb-4 row-between">
          <div>
            <h3 className="section-title">Privremene situacije</h3>
            <p className="section-subtitle">Dokumenti i iznosi po situaciji.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Naziv</th>
                <th>Status</th>
                <th className="text-right">Ukupno neto</th>
                <th>Datum</th>
                <th>Akcija</th>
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
                      <Link href={`/situations/${row.id}`} className="button secondary">Otvori</Link>
                      <a href={`/api/situations/${row.id}/items-pdf`} target="_blank" rel="noreferrer" className="button secondary">Popis stavki</a>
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
            <h3 className="section-title">Stare situacije (PDF)</h3>
            <p className="section-subtitle">Arhiva starih situacija i status naplate.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Naziv</th>
                <th className="text-right">Za isplatu neto</th>
                <th className="text-right">Sveukupno</th>
                <th>Plaćeno</th>
                <th>Datum</th>
                <th>Akcija</th>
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
                        <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-700">
                          ☑ Plaćeno
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">
                          ☐ Nije plaćeno
                        </span>
                      )}
                    </td>
                    <td>{formatDateHR(row.created_at)}</td>
                    <td>
                      <a href={receiptDownloadUrl(row.pdf_url)} target="_blank" rel="noreferrer" className="button secondary">
                        Otvori PDF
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
            <h3 className="section-title">Računi</h3>
            <p className="section-subtitle">Pregled svih računa na projektu.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Broj računa</th>
                <th>Datum</th>
                <th>Dospijeće</th>
                <th className="text-right">Iznos</th>
                <th>Status</th>
                <th>Akcija</th>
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
                    <Link href={`/receipts/${row.id}/preview`} className="button secondary">
                      Otvori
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
