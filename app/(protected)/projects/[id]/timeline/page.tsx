import Link from "next/link";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { getPublicAppSettings } from "@/lib/app-settings";
import { requireUser } from "@/lib/auth";
import { formatDateHR } from "@/lib/date-format";
import { createClient } from "@/lib/supabase/server";
import { formatAmount, formatMoney } from "@/lib/utils/money";

type TimelineEvent = {
  id: string;
  type: string;
  date: string;
  title: string;
  amount?: number;
  meta?: string;
};

export default async function ProjectTimelinePage(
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
    { data: expenses },
    { data: income },
    { data: workLogs },
    { data: situations },
    { data: invoices },
    { data: changeOrders },
    { data: comments }
  ] = await Promise.all([
    supabase.from("projects").select("id, name, status, client").eq("id", params.id).maybeSingle(),
    supabase
      .from("expenses")
      .select("id, date, amount, category, description")
      .eq("project_id", params.id)
      .is("deleted_at", null),
    supabase
      .from("income")
      .select("id, date, amount, note")
      .eq("project_id", params.id)
      .is("deleted_at", null),
    supabase
      .from("work_logs")
      .select("id, date, hours, workers(name)")
      .eq("project_id", params.id)
      .is("deleted_at", null),
    supabase
      .from("progress_certificates")
      .select("id, created_at, name, status")
      .eq("project_id", params.id),
    supabase
      .from("invoices")
      .select("id, issue_date, invoice_no, amount, status")
      .eq("project_id", params.id),
    supabase
      .from("project_change_orders")
      .select("id, created_at, title, amount, status")
      .eq("project_id", params.id),
    supabase
      .from("project_comments")
      .select("id, created_at, comment")
      .eq("project_id", params.id)
      .order("created_at", { ascending: false })
      .limit(30)
  ]);

  if (!project) {
    return (
      <section className="card">
        <p className="small">Projekt nije pronađen.</p>
      </section>
    );
  }

  const events: TimelineEvent[] = [
    ...(expenses ?? []).map((row) => ({
      id: `expense-${row.id}`,
      type: "trošak",
      date: row.date,
      title: row.description || row.category || "Trošak",
      amount: Number(row.amount ?? 0),
      meta: row.category ?? "-"
    })),
    ...(income ?? []).map((row) => ({
      id: `income-${row.id}`,
      type: "prihod",
      date: row.date,
      title: row.note || "Prihod",
      amount: Number(row.amount ?? 0)
    })),
    ...(workLogs ?? []).map((row) => ({
      id: `work-log-${row.id}`,
      type: "sati",
      date: row.date,
      title: `Satnica | ${(row.workers as { name?: string } | null)?.name ?? "-"}`,
      amount: Number(row.hours ?? 0),
      meta: "h"
    })),
    ...(situations ?? []).map((row) => ({
      id: `situacija-${row.id}`,
      type: "situacija",
      date: row.created_at,
      title: row.name,
      meta: row.status
    })),
    ...(invoices ?? []).map((row) => ({
      id: `invoice-${row.id}`,
      type: "račun",
      date: row.issue_date,
      title: row.invoice_no,
      amount: Number(row.amount ?? 0),
      meta: row.status
    })),
    ...(changeOrders ?? []).map((row) => ({
      id: `aneks-${row.id}`,
      type: "aneks",
      date: row.created_at,
      title: row.title,
      amount: Number(row.amount ?? 0),
      meta: row.status
    })),
    ...(comments ?? []).map((row) => ({
      id: `comment-${row.id}`,
      type: "komentar",
      date: row.created_at,
      title: row.comment
    }))
  ].sort((a, b) => b.date.localeCompare(a.date));
  const money = (value: number) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  const quantity = (value: number) =>
    formatAmount(value, {
      format: settings.amount_format,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  return (
    <section className="space-y-4">
      <div className="row-between">
        <div>
          <h2 className="section-title">Project timeline</h2>
          <p className="section-subtitle">
            {project.name} | {project.client ?? "-"} | status: {project.status}
          </p>
        </div>
        <Link href="/projects" className="button secondary">
          Natrag na projekte
        </Link>
      </div>

      <article className="card">
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Datum</th>
                <th>Tip</th>
                <th>Opis</th>
                <th className="text-right">Vrijednost</th>
                <th>Meta</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td>{formatDateHR(event.date)}</td>
                  <td className="font-medium text-slate-900">{event.type}</td>
                  <td>{event.title}</td>
                  <td className="num">
                    {event.amount !== undefined
                      ? event.type === "sati"
                        ? `${quantity(event.amount)} h`
                        : money(event.amount)
                      : "-"}
                  </td>
                  <td>{event.meta ?? "-"}</td>
                </tr>
              ))}
              {events.length === 0 ? <EmptyTableStateRow colSpan={5} /> : null}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
