/* eslint-disable @next/next/no-html-link-for-pages -- Download links request files from route handlers. */
import { requireAdmin } from "@/lib/auth";
import { ExportJobCenter } from "@/components/export-job-center";

export default async function ExportPage() {
  await requireAdmin();
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  return (
    <section className="space-y-5">
      <div>
        <h2 className="section-title">Export</h2>
        <p className="section-subtitle">Downloading business data in Excel format for analysis and archiving.</p>
      </div>
      <div className="stat-grid">
        <article className="stat-card">
          <p className="stat-label">Format</p>
          <p className="stat-value">.xlsx</p>
          <p className="stat-meta">Compatible with Excel and Google Sheets</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Data sets</p>
          <p className="stat-value">3</p>
          <p className="stat-meta">Projects, expenses and income</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Access</p>
          <p className="stat-value">Admin</p>
          <p className="stat-meta">Controlled export of sensitive data</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Purpose</p>
          <p className="stat-value">Analysis</p>
          <p className="stat-meta">Monthly review and planning</p>
        </article>
      </div>
      <article className="form-shell max-w-3xl">
        <div>
          <h3 className="section-title">Excel Export</h3>
          <p className="section-subtitle">By clicking the button, you download the file immediately.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="button" href="/api/export/projects">Export projects
          </a>
          <a className="button" href="/api/export/expenses">Export costs
          </a>
          <a className="button" href="/api/export/income">Export income
          </a>
        </div>
      </article>

      <article id="accounting" className="form-shell scroll-mt-28">
        <div>
          <h3 className="section-title">Accounting package</h3>
          <p className="section-subtitle">Monthly ZIP with expenses, income, working hours and summary.
          </p>
        </div>
        <form method="get" action="/api/accounting/export" className="form-grid">
          <label className="field">
            <span>Month</span>
            <input name="month" type="month" defaultValue={month} required />
          </label>
          <div className="flex items-end">
            <button type="submit">Download the ZIP package</button>
          </div>
        </form>
      </article>

      <ExportJobCenter />
    </section>
  );
}
