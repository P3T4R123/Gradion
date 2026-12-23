import { createOneOffJob } from "@/app/actions";
import { getCurrentRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { QuickEntryOffline } from "@/components/quick-entry-offline";

function todayISO() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

export default async function QuickEntryPage() {
  const role = await getCurrentRole();
  const supabase = await createClient();
  const today = todayISO();

  const [{ data: projects }, { data: workers }, { data: materials }] = await Promise.all([
    supabase.from("projects").select("id, name").order("name", { ascending: true }),
    supabase.from("workers").select("id, name").eq("is_active", true).order("name", { ascending: true }),
    supabase
      .from("material_price_catalog")
      .select("id, name, icon_key, unit, unit_price, is_active")
      .eq("is_active", true)
      .order("name", { ascending: true })
  ]);

  return (
    <section className="space-y-5">
      <PageHeader
        eyebrow="Danas / Brzi unos"
        title="Brzi unos s terena"
        description=""
        tabs={[
          { href: "#one-off-job", label: "Jednokratni posao" },
          { href: "#expense-form", label: "Trošak" },
          { href: "#hours-form", label: "Satnice" },
          { href: "#offline-queue", label: "Offline queue" }
        ]}
      />
      <section className="guide-grid">
        <article className="guide-card">
          <p className="page-focus-title">Pametni defaulti</p>
          <p className="mt-1 text-sm text-slate-700">
            Zadnji projekt, kategorija i odabrani radnici ostaju zapamćeni za sljedeći unos.
          </p>
        </article>
        <article className="guide-card">
          <p className="page-focus-title">Inline pomoć</p>
          <p className="mt-1 text-sm text-slate-700">
            Forma odmah javlja što nedostaje, umjesto da to saznaš tek pri spremanju.
          </p>
        </article>
        <article className="guide-card">
          <p className="page-focus-title">Offline rad</p>
          <p className="mt-1 text-sm text-slate-700">
            Unos ide lokalno u queue i vraća se na server čim veza ponovno proradi.
          </p>
        </article>
      </section>

      {role === "admin" || role === "voditelj" ? (
        <form id="one-off-job" action={createOneOffJob} className="form-shell">
          <div>
            <h3 className="section-title">Jednokratni posao</h3>
            <p className="section-subtitle">
              Za najam radnika, stroja ili male poslove bez troškovnika. Jednim unosom se sprema prihod, trošak rada i materijal/stroj.
            </p>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Naziv posla</span>
              <input name="title" required placeholder="npr. Najam radnika i stroja za žbuku" />
            </label>
            <label className="field">
              <span>Klijent</span>
              <input name="client" placeholder="npr. Privatni investitor" />
            </label>
            <label className="field">
              <span>Datum</span>
              <input name="date" type="date" defaultValue={today} required />
            </label>
            <label className="field">
              <span>Prihod koji ćemo dobiti (EUR)</span>
              <input name="revenue" type="number" step="0.01" min="0" required />
            </label>
            <label className="field">
              <span>Trošak rada (EUR)</span>
              <input name="labor_cost" type="number" step="0.01" min="0" defaultValue="0" />
            </label>
            <label className="field">
              <span>Trošak materijala/stroja (EUR)</span>
              <input name="material_cost" type="number" step="0.01" min="0" defaultValue="0" />
            </label>
          </div>
          <label className="field">
            <span>Napomena</span>
            <textarea name="note" placeholder="npr. 2 radnika + stroj za žbuku, dogovoreno paušalno" />
          </label>
          <div className="pt-1">
            <button type="submit">Spremi jednokratni posao</button>
          </div>
        </form>
      ) : null}

      <QuickEntryOffline
        role={role}
        today={today}
        projects={projects ?? []}
        workers={workers ?? []}
        materials={materials ?? []}
      />
    </section>
  );
}
