import { getCurrentRole, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateHR } from "@/lib/date-format";
import { getBusinessActivity } from "@/lib/business-activity";

function formatActivityTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Zagreb" }).format(new Date(value));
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
        <h2 className="section-title">Notifications</h2>
        <p className="section-subtitle">Overview of created progress certificates, issued and collected invoices and important reminders.</p>
      </div>

      {role === "admin" || role === "voditelj" ? <article className="card space-y-3">
        <div>
          <h3 className="section-title">Activity</h3>
          <p className="section-subtitle">Important steps in progress certificates and accounts.</p>
        </div>
        {activity.map((row) => <article key={row.id} className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-900">{row.title}</h4>
            <time dateTime={row.created_at} className="text-xs text-slate-500">{formatActivityTime(row.created_at)}</time>
          </div>
          <p className="mt-1 text-sm text-slate-600">{row.message}</p>
          {row.link ? <a className="mt-2 inline-flex text-sm font-semibold" href={row.link}>Open the document</a> : null}
        </article>)}
        {activity.length === 0 ? <p className="small">There are no recorded activities yet.</p> : null}
      </article> : null}

      <article className="card space-y-2">
        <h3 className="section-title">Reminders and messages</h3>
        {(notifications ?? []).map((row) => (
          <article key={row.id} className={`rounded-xl border p-3 ${row.is_read ? "border-slate-200 bg-white" : "border-accent-200 bg-accent-50/40"}`}>
            <div className="row-between">
              <h3 className="text-sm font-semibold text-slate-900">{row.title}</h3>
              <span className="small">{formatDateHR(row.created_at)}</span>
            </div>
            <p className="mt-1 text-sm text-slate-700">{row.message}</p>
            {row.link ? (
              <a className="mt-2 inline-flex text-sm font-semibold" href={row.link}>Open it
              </a>
            ) : null}
          </article>
        ))}
        {(notifications ?? []).length === 0 ? <p className="small">There are no new reminders.</p> : null}
      </article>
    </section>
  );
}
