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
        <p className="section-subtitle">Preuzimanje poslovnih podataka u Excel formatu za analizu i arhivu.</p>
      </div>
      <div className="stat-grid">
        <article className="stat-card">
          <p className="stat-label">Format</p>
          <p className="stat-value">.xlsx</p>
          <p className="stat-meta">Kompatibilno sa Excel / Google Sheets</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Skupovi podataka</p>
          <p className="stat-value">3</p>
          <p className="stat-meta">Projekti, troskovi i prihodi</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Pristup</p>
          <p className="stat-value">Admin</p>
          <p className="stat-meta">Kontrolisan izvoz osjetljivih podataka</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Svrha</p>
          <p className="stat-value">Analiza</p>
          <p className="stat-meta">Mjesečni pregled i planiranje</p>
        </article>
      </div>
      <article className="form-shell max-w-3xl">
        <div>
          <h3 className="section-title">Excel Export</h3>
          <p className="section-subtitle">Klikom na dugme odmah preuzimaš fajl.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="button" href="/api/export/projects">
            Export projekata
          </a>
          <a className="button" href="/api/export/expenses">
            Export troskova
          </a>
          <a className="button" href="/api/export/income">
            Export prihoda
          </a>
        </div>
      </article>

      <article id="accounting" className="form-shell scroll-mt-28">
        <div>
          <h3 className="section-title">Knjigovodstveni paket</h3>
          <p className="section-subtitle">
            Mjesečni ZIP s troškovima, prihodima, radnim satima i sažetkom.
          </p>
        </div>
        <form method="get" action="/api/accounting/export" className="form-grid">
          <label className="field">
            <span>Mjesec</span>
            <input name="month" type="month" defaultValue={month} required />
          </label>
          <div className="flex items-end">
            <button type="submit">Preuzmi ZIP paket</button>
          </div>
        </form>
      </article>

      <ExportJobCenter />
    </section>
  );
}
