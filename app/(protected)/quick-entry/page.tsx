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
        eyebrow="Today / Quick entry"
        title="Quick entry"
        description=""
        tabs={[
          { href: "#one-off-job", label: "One-off job" },
          { href: "#expense-form", label: "Expense" },
          { href: "#hours-form", label: "Time logs" },
          { href: "#offline-queue", label: "Offline queue" }
        ]}
      />
      <section className="guide-grid">
        <article className="guide-card">
          <p className="page-focus-title">Saved defaults</p>
          <p className="mt-1 text-sm text-slate-700">The last project, category and selected workers are remembered for the next entry.
          </p>
        </article>
        <article className="guide-card">
          <p className="page-focus-title">Inline help</p>
          <p className="mt-1 text-sm text-slate-700">The form immediately reports what is missing, instead of finding out when saving.
          </p>
        </article>
        <article className="guide-card">
          <p className="page-focus-title">Offline entry</p>
          <p className="mt-1 text-sm text-slate-700">The input goes locally to the queue and returns to the server as soon as the connection is restored.
          </p>
        </article>
      </section>

      {role === "admin" || role === "voditelj" ? (
        <form id="one-off-job" action={createOneOffJob} className="form-shell">
          <div>
            <h3 className="section-title">One-off job</h3>
            <p className="section-subtitle">For hire of workers, machines or small jobs without a bill of quantities. Income, labor cost and material/machine are saved with one entry.
            </p>
          </div>
          <div className="form-grid">
            <label className="field">
              <span>Job title</span>
              <input name="title" required placeholder="e.g. East Wing Plaster Repair" />
            </label>
            <label className="field">
              <span>Client</span>
              <input name="client" placeholder="e.g. Riverside Estates" />
            </label>
            <label className="field">
              <span>Date</span>
              <input name="date" type="date" defaultValue={today} required />
            </label>
            <label className="field">
              <span>Expected income (EUR)</span>
              <input name="revenue" type="number" step="0.01" min="0" required />
            </label>
            <label className="field">
              <span>Labor cost (EUR)</span>
              <input name="labor_cost" type="number" step="0.01" min="0" defaultValue="0" />
            </label>
            <label className="field">
              <span>Materials and equipment cost (EUR)</span>
              <input name="material_cost" type="number" step="0.01" min="0" defaultValue="0" />
            </label>
          </div>
          <label className="field">
            <span>Remark</span>
            <textarea name="note" placeholder="e.g. 2 workers + mortar machine, agreed flat rate" />
          </label>
          <div className="pt-1">
            <button type="submit">Save one-off job</button>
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
