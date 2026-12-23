import { receiptDownloadUrl } from "@/lib/receipt-download";
import Link from "next/link";
import {
  createProgressCertificate,
  deleteProgressCertificate,
  toggleLegacySituationPaid
} from "./actions";
import { ActionModalButton } from "@/components/action-modal-button";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { LegacySituationUploadForm } from "@/components/legacy-situation-upload-form";
import { PageHeader } from "@/components/page-header";
import { ProjectCostSheetSelector } from "@/components/project-cost-sheet-selector";
import { StatusBadge } from "@/components/status-badge";
import { createInvoiceFromCertificate } from "@/app/(protected)/receipts/invoice-actions";
import { getPublicAppSettings } from "@/lib/app-settings";
import { requireAdmin } from "@/lib/auth";
import { formatDateHR } from "@/lib/date-format";
import { type LegacyArchiveEntry, getLegacyArchivesWithFallback } from "@/lib/legacy-archives";
import { situationAmountToCents } from "@/lib/situation-money";
import { getCollectedCentsMapFromComments } from "@/lib/situations-collected";
import { createClient } from "@/lib/supabase/server";
import { vatRateForProjectId } from "@/lib/tax";
import { formatMoney } from "@/lib/utils/money";

type SituationsSearchParams = {
  projectId?: string;
  error?: string;
  success?: string;
  new?: string;
};

function formatDateRange(from: string | null, to: string | null) {
  if (!from && !to) return "-";
  if (from && to) return `${formatDateHR(from)} - ${formatDateHR(to)}`;
  return formatDateHR(from || to || null);
}

export default async function SituationsPage(
  props: {
    searchParams?: Promise<SituationsSearchParams>;
  }
) {
  const searchParams = await props.searchParams;
  await requireAdmin();
  const settings = await getPublicAppSettings();
  const supabase = await createClient();
  const selectedProjectId = searchParams?.projectId ?? "";
  const errorMessage = searchParams?.error
    ? decodeURIComponent(searchParams.error)
    : "";
  const successMessage = searchParams?.success
    ? decodeURIComponent(searchParams.success)
    : "";

  const [{ data: projects }, { data: costSheets }, { data: certItems }, { data: invoices }] =
    await Promise.all([
      supabase.from("projects").select("id, name").order("name", { ascending: true }),
      supabase
        .from("cost_sheets")
        .select("id, name, project_id, projects(name)")
        .order("created_at", { ascending: false }),
      supabase.from("progress_certificate_items").select("certificate_id, line_total"),
      supabase
        .from("invoices")
        .select("id, progress_certificate_id, invoice_no, status")
        .not("progress_certificate_id", "is", null)
    ]);

  let {
    data: certificates,
    error: certificatesError
  } = await supabase
    .from("progress_certificates")
    .select(
      "id, name, project_id, cost_sheet_id, period_from, period_to, status, created_at, collected_to_date_cents, projects(name), cost_sheets(name)"
    )
    .order("created_at", { ascending: false });
  let collectedFallbackMode = false;

  if (
    certificatesError &&
    certificatesError.message.toLowerCase().includes("collected_to_date_cents")
  ) {
    collectedFallbackMode = true;
    const fallback = await supabase
      .from("progress_certificates")
      .select(
        "id, name, project_id, cost_sheet_id, period_from, period_to, status, created_at, projects(name), cost_sheets(name)"
      )
      .order("created_at", { ascending: false });
    certificates = fallback.data as typeof certificates;
    certificatesError = fallback.error;
  }

  if (certificatesError) {
    certificates = [];
  }

  if (collectedFallbackMode && (certificates ?? []).length > 0) {
    const collectedMap = await getCollectedCentsMapFromComments(
      supabase,
      (certificates ?? []).map((row) => row.id)
    );
    certificates = (certificates ?? []).map((row) => ({
      ...row,
      collected_to_date_cents: collectedMap.get(row.id) ?? 0
    }));
  }

  let legacyArchives: LegacyArchiveEntry[] = [];
  const projectNameById = new Map((projects ?? []).map((project) => [project.id, project.name]));
  const projectById = new Map((projects ?? []).map((project) => [project.id, project]));
  legacyArchives = await getLegacyArchivesWithFallback(supabase, {
    projectNameById,
    limit: 500
  });

  const invoiceByCertificate = new Map<
    string,
    { id: string; invoice_no: string; status: string }
  >();
  for (const invoice of invoices ?? []) {
    if (invoice.progress_certificate_id) {
      invoiceByCertificate.set(invoice.progress_certificate_id, {
        id: invoice.id,
        invoice_no: invoice.invoice_no,
        status: invoice.status
      });
    }
  }

  const totalCentsByCertificate = new Map<string, number>();
  for (const item of certItems ?? []) {
    const prev = totalCentsByCertificate.get(item.certificate_id) ?? 0;
    totalCentsByCertificate.set(
      item.certificate_id,
      prev + situationAmountToCents(item.line_total)
    );
  }

  const rows = (certificates ?? []).filter((row) => {
    if (!selectedProjectId) return true;
    return row.project_id === selectedProjectId;
  });
  const legacyRows = legacyArchives.filter((row) => {
    if (!selectedProjectId) return true;
    return row.project_id === selectedProjectId;
  });

  const selectableCostSheets = (costSheets ?? []).filter((sheet) => {
    if (!selectedProjectId) return true;
    return sheet.project_id === selectedProjectId;
  });
  const money = (value: number) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  return (
    <section className="space-y-5">
      <PageHeader
        eyebrow="Projektni tijek / Situacije"
        title="Situacije"
        description="Tekući obračuni i arhiva starih PDF situacija odvojeni su u dva jasna pregleda."
        focusText="Prvo nastavi nacrt ili zaključi situaciju. Tek finalna situacija može prijeći u fakturu."
        meta={[
          `Tekuće: ${rows.length}`,
          `Nacrti: ${rows.filter((row) => row.status === "draft").length}`,
          `Stari PDF: ${legacyRows.length}`
        ]}
        tabs={[
          { href: "#list", label: "Tekuće situacije" },
          { href: "#legacy", label: "Arhiva starih PDF-ova" }
        ]}
        actions={
          <>
            <ActionModalButton
              label="Nova situacija"
              title="Nova situacija"
              subtitle="Otvori novu situaciju i nastavi unos direktno u editoru."
              eyebrow="Quick add"
              defaultOpen={searchParams?.new === "1"}
            >
              <form
                action={createProgressCertificate}
                className="form-shell quick-add-form-shell !border-0 !bg-transparent !p-0 !shadow-none"
              >
                <section className="quick-add-section">
                  <ProjectCostSheetSelector
                    projects={(projects ?? []).map((project) => ({ id: project.id, name: project.name }))}
                    costSheets={(costSheets ?? []).map((sheet) => ({
                      id: sheet.id,
                      name: sheet.name,
                      projectId: sheet.project_id,
                      projectName: (sheet.projects as { name?: string } | null)?.name ?? "-"
                    }))}
                    projectFieldName="project_id"
                    costSheetFieldName="cost_sheet_id"
                    defaultProjectId={selectedProjectId || ""}
                    defaultCostSheetId={selectedProjectId ? selectableCostSheets[0]?.id ?? "" : ""}
                    projectLabel="Projekt"
                    costSheetLabel="Troškovnik"
                    projectHint="Obavezno. Ako već filtriraš listu po projektu, ovdje ostaje isti izbor."
                    costSheetHint="Obavezno. Kad promijeniš projekt, troškovnik se odmah prebaci na prvi vezani troškovnik tog projekta."
                    projectPlaceholder="Odaberi projekt"
                    costSheetPlaceholder="Odaberi troškovnik"
                    projectRequired
                    costSheetRequired
                  />
                </section>

                <details className="details-shell quick-add-details">
                  <summary>Napredna polja obračuna</summary>
                  <div className="quick-add-advanced-grid">
                    <label className="field">
                      <span>Tip situacije</span>
                      <select name="situation_kind" defaultValue="temporary">
                        <option value="temporary">
                          Sljedeća privremena situacija (auto 1.PS, 2.PS, 3.PS...)
                        </option>
                        <option value="final">Okončana situacija</option>
                      </select>
                      <p className="field-hint">
                        Sustav automatski dodjeljuje naziv. Privremene situacije idu redom `1.PS`, `2.PS`, `3.PS`...
                      </p>
                    </label>

                    <label className="field">
                      <span>Period od</span>
                      <input name="period_from" type="date" />
                    </label>

                    <label className="field">
                      <span>Period do</span>
                      <input name="period_to" type="date" />
                    </label>

                    <label className="field">
                      <span>Naplaćeno do sada (EUR)</span>
                      <input
                        name="collected_to_date"
                        type="number"
                        min="0"
                        step="0.01"
                        defaultValue="0"
                        placeholder="0.00"
                      />
                      <p className="field-hint">
                        Ako postoji prethodna situacija, iznos se može automatski preuzeti kao baza.
                      </p>
                    </label>
                  </div>
                </details>

                <div className="quick-add-form-footer">
                  <button type="submit">Kreiraj situaciju</button>
                </div>
              </form>
            </ActionModalButton>
            <ActionModalButton
              label="Stara situacija"
              title="Stara situacija"
              subtitle="Dodaj staru situaciju u arhivu i veži je uz odgovarajući projekt."
              eyebrow="Arhiva"
              variant="secondary"
            >
              <LegacySituationUploadForm
                projects={(projects ?? []).map((project) => ({ id: project.id, name: project.name }))}
                selectedProjectId={selectedProjectId}
                embedded
              />
            </ActionModalButton>
          </>
        }
      />

      {errorMessage ? (
        <article className="card border border-red-200 bg-red-50">
          <p className="danger">{errorMessage}</p>
        </article>
      ) : null}
      {successMessage ? (
        <article className="card border border-emerald-200 bg-emerald-50">
          <p className="text-sm font-semibold text-emerald-700">{successMessage}</p>
        </article>
      ) : null}

      <div className="w-full max-w-xs">
        <AutoSubmitSelect
          label="Projekt"
          name="projectId"
          defaultValue={selectedProjectId}
          options={[
            { label: "Svi projekti", value: "" },
            ...((projects ?? []).map((project) => ({
              label: project.name,
              value: project.id
            })) ?? [])
          ]}
        />
      </div>

      <article id="list" className="card overflow-hidden !p-0">
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Projekt</th>
                <th>Situacija</th>
                <th>Troškovnik</th>
                <th>Period</th>
                <th className="text-right">Ukupno</th>
                <th className="text-right">Naplaćeno</th>
                <th className="text-right">Za naplatu</th>
                <th>Status</th>
                <th>Račun</th>
                <th>Akcije</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const total = (totalCentsByCertificate.get(row.id) ?? 0) / 100;
                const collected = Math.max(0, Number(row.collected_to_date_cents ?? 0) / 100);
                const toBill = Math.max(0, total - collected);
                const invoice = invoiceByCertificate.get(row.id);
                return (
                  <tr key={row.id}>
                    <td>{(row.projects as { name?: string } | null)?.name ?? "-"}</td>
                    <td className="font-medium text-slate-900">{row.name}</td>
                    <td>{(row.cost_sheets as { name?: string } | null)?.name ?? "-"}</td>
                    <td>{formatDateRange(row.period_from, row.period_to)}</td>
                    <td className="num">{money(total)}</td>
                    <td className="num">{money(collected)}</td>
                    <td className="num font-semibold text-slate-900">{money(toBill)}</td>
                    <td>
                      <StatusBadge status={row.status} />
                    </td>
                    <td>
                      {invoice ? (
                        <span className="inline-flex items-center gap-2 rounded-full bg-accent-50 px-2.5 py-1 text-xs font-semibold text-accent-700">
                          <span>{invoice.invoice_no}</span>
                          <StatusBadge status={invoice.status} />
                        </span>
                      ) : row.status === "final" ? (
                        <form action={createInvoiceFromCertificate}>
                          <input type="hidden" name="certificate_id" value={row.id} />
                          <input type="hidden" name="issue_date" value={new Date().toISOString().slice(0, 10)} />
                          <button type="submit">Generiraj fakturu</button>
                        </form>
                      ) : (
                        <Link href={`/situations/${row.id}`} className="button secondary">
                          Prvo zaključi situaciju
                        </Link>
                      )}
                    </td>
	                    <td>
	                      <div className="row">
                        <Link href={`/situations/${row.id}`} className="button secondary">
                          Otvori
                        </Link>
                        {row.status === "draft" ? (
                          <form action={deleteProgressCertificate}>
                            <input type="hidden" name="id" value={row.id} />
                            <button type="submit" className="secondary">
                              Obriši
                            </button>
                          </form>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 ? (
                <EmptyTableStateRow colSpan={10} />
              ) : null}
            </tbody>
          </table>
        </div>
      </article>

      <article id="legacy" className="card overflow-hidden !p-0">
        <div className="px-6 pt-6">
          <div>
            <h3 className="section-title">Arhiva starih situacija</h3>
            <p className="section-subtitle">
              Za svaku situaciju automatski izračun: neto za isplatu, PDV prema projektu i sveukupno.
            </p>
          </div>
        </div>

        <div className="table-wrap mt-4">
          <table className="app-table min-w-[1300px]">
            <thead>
              <tr>
                <th>Projekt</th>
                <th>Naziv</th>
                <th className="text-right">Ukupno neto</th>
                <th className="text-right">Do sada plaćeno neto</th>
                <th className="text-right">Za isplatu neto</th>
                <th className="text-right">PDV</th>
                <th className="text-right">Sveukupno za isplatu</th>
                <th>Plaćeno</th>
                <th>PDF</th>
                <th>Datum</th>
              </tr>
            </thead>
            <tbody>
              {legacyRows.map((row) => {
                const totalNet = Math.max(0, Number(row.total_net_cents ?? 0) / 100);
                const paidNet = Math.max(0, Number(row.paid_to_date_net_cents ?? 0) / 100);
                const payoutNet = Math.max(0, totalNet - paidNet);
                const payoutPdv = payoutNet * vatRateForProjectId(row.project_id, settings);
                const payoutGross = payoutNet + payoutPdv;
                return (
                  <tr key={`${row.source}-${row.source_id}`}>
                    <td>{row.project_name}</td>
                    <td className="font-medium text-slate-900">{row.title}</td>
                    <td className="num">{money(totalNet)}</td>
                    <td className="num">{money(paidNet)}</td>
                    <td className="num font-semibold text-slate-900">{money(payoutNet)}</td>
                    <td className="num">{money(payoutPdv)}</td>
                    <td className="num font-semibold text-emerald-700">{money(payoutGross)}</td>
                    <td>
                      <form action={toggleLegacySituationPaid}>
                        <input type="hidden" name="legacy_source" value={row.source} />
                        <input type="hidden" name="legacy_id" value={row.source_id} />
                        <input type="hidden" name="project_id" value={row.project_id} />
                        <input type="hidden" name="paid" value={row.is_paid ? "0" : "1"} />
                        <button type="submit" className="secondary !px-2.5 !py-1 text-xs">
                          {row.is_paid ? "☑ Plaćeno" : "☐ Plaćeno"}
                        </button>
                      </form>
                    </td>
                    <td>
                      <a href={receiptDownloadUrl(row.pdf_url)} target="_blank" rel="noreferrer" className="button secondary">
                        Otvori PDF
                      </a>
                    </td>
                    <td>{formatDateHR(row.created_at)}</td>
                  </tr>
                );
              })}
              {legacyRows.length === 0 ? <EmptyTableStateRow colSpan={10} /> : null}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
