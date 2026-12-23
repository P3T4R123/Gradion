import { getCurrentRole, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateHR } from "@/lib/date-format";
import { getBusinessActivity } from "@/lib/business-activity";

function formatActivityTime(value: string) {
  return new Intl.DateTimeFormat("hr-HR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zagreb" }).format(new Date(value));
}

export default async function NotificationsPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const role = await getCurrentRole();

  const [{ data: notifications }, activity] = await Promise.all([
    supabase.from("notifications")
      .select("id, title, message, level, link, is_read, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(120),
    role === "admin" || role === "voditelj" ? getBusinessActivity(80) : Promise.resolve([])
  ]);

  return (
    <section className="space-y-5">
      <div>
        <h2 className="section-title">Notifikacije</h2>
        <p className="section-subtitle">Pregled izrađenih situacija, izdanih i naplaćenih računa te važnih podsjetnika.</p>
      </div>

      {role === "admin" || role === "voditelj" ? <article className="card space-y-3">
        <div>
          <h3 className="section-title">Aktivnosti</h3>
          <p className="section-subtitle">Važni koraci u situacijama i računima.</p>
        </div>
        {activity.map((row) => <article key={row.id} className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-900">{row.title}</h4>
            <time dateTime={row.created_at} className="text-xs text-slate-500">{formatActivityTime(row.created_at)}</time>
          </div>
          <p className="mt-1 text-sm text-slate-600">{row.message}</p>
          {row.link ? <a className="mt-2 inline-flex text-sm font-semibold" href={row.link}>Otvori dokument</a> : null}
        </article>)}
        {activity.length === 0 ? <p className="small">Još nema zabilježenih aktivnosti.</p> : null}
      </article> : null}

      <article className="card space-y-2">
        <h3 className="section-title">Podsjetnici i poruke</h3>
        {(notifications ?? []).map((row) => (
          <article key={row.id} className={`rounded-xl border p-3 ${row.is_read ? "border-slate-200 bg-white" : "border-accent-200 bg-accent-50/40"}`}>
            <div className="row-between">
              <h3 className="text-sm font-semibold text-slate-900">{row.title}</h3>
              <span className="small">{formatDateHR(row.created_at)}</span>
            </div>
            <p className="mt-1 text-sm text-slate-700">{row.message}</p>
            {row.link ? (
              <a className="mt-2 inline-flex text-sm font-semibold" href={row.link}>
                Otvori
              </a>
            ) : null}
          </article>
        ))}
        {(notifications ?? []).length === 0 ? <p className="small">Nema novih podsjetnika.</p> : null}
      </article>
    </section>
  );
}
