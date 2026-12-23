import Link from "next/link";
import { requireStrictAdmin } from "@/lib/auth";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { createClient } from "@/lib/supabase/server";

type AuditRow = {
  id: string;
  entity: string;
  entity_id: string | null;
  action: string;
  payload: Record<string, unknown> | null;
  created_at: string;
  user_id: string;
};

const PAGE_SIZE = 100;

function value(input: unknown) {
  return typeof input === "string" ? input.trim() : "";
}

function userName(email: string | undefined, id: string) {
  if (!email) return `User ${id.slice(0, 8)}`;
  return email.split("@")[0].replace(/[._-]+/g, " ").trim() || email;
}

function actionText(entity: string, action: string) {
  const actions: Record<string, string> = {
    create: "izradio/la", save: "uredio/la", update: "uredio/la", delete: "obrisao/la",
    finalize: "concluded", construction_book_save: "edited the construction log for",
    upload_pdf: "uploaded PDF for", set_paid: "marked as paid",
    create_from_certificate: "created an account for", mark_paid: "marked as paid",
    status_update: "changed status for", export_pdf: "exported PDF for"
  };
  const entities: Record<string, string> = {
    progress_certificate: "situaciju", situation_comment: "komentar na situaciji",
    legacy_situation_archive: "old progress certificate", project: "projekt", invoice: "account",
    expense: "charge", income: "prihod", worker: "radnika", work_log: "working hours",
    cost_sheet: "bill of quantities", asset: "opremu", change_order: "aneks",
    material_price: "the price of the material"
  };
  return `${actions[action] ?? `napravio/la radnju „${action}” na`} ${entities[entity] ?? entity.replaceAll("_", " ")}`;
}

export default async function AuditPage(props: { searchParams?: Promise<{ page?: string }> }) {
  const searchParams = await props.searchParams;
  await requireStrictAdmin();
  const supabase = await createClient();
  const requestedPage = Number(searchParams?.page ?? 1);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const from = (page - 1) * PAGE_SIZE;

  const { data, count, error } = await supabase
    .from("audit_logs")
    .select("id, entity, entity_id, action, payload, created_at, user_id", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  const rows = (data ?? []) as AuditRow[];
  const userIds = [...new Set(rows.map((row) => row.user_id))];
  const situationIds = [...new Set(rows
    .filter((row) => row.entity === "progress_certificate" || row.entity === "situation_comment")
    .map((row) => row.entity_id).filter((id): id is string => Boolean(id)))];
  const projectIds = [...new Set(rows.filter((row) => row.entity === "project")
    .map((row) => row.entity_id).filter((id): id is string => Boolean(id)))];
  const [profilesResult, situationsResult, projectsResult] = await Promise.all([
    userIds.length ? supabase.from("profiles").select("id, email").in("id", userIds) : Promise.resolve({ data: [] }),
    situationIds.length ? supabase.from("progress_certificates").select("id, name, projects(name)").in("id", situationIds) : Promise.resolve({ data: [] }),
    projectIds.length ? supabase.from("projects").select("id, name").in("id", projectIds) : Promise.resolve({ data: [] })
  ]);
  const profiles = new Map((profilesResult.data ?? []).map((row) => [row.id, row.email as string | undefined]));
  const situations = new Map((situationsResult.data ?? []).map((row) => [row.id, row]));
  const projects = new Map((projectsResult.data ?? []).map((row) => [row.id, row.name as string]));
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));

  return (
    <section className="space-y-5">
      <div>
        <h2 className="section-title">Activities of members</h2>
        <p className="section-subtitle">Who did what and when. View is available only to the administrator.</p>
      </div>
      <article className="card"><div className="table-wrap"><table className="app-table">
        <thead><tr><th>Time</th><th>Member</th><th>Activity</th><th>Details</th></tr></thead>
        <tbody>
          {rows.map((row) => {
            const payload = row.payload ?? {};
            const situation = row.entity_id ? situations.get(row.entity_id) : null;
            const relatedProject = situation?.projects;
            const project = Array.isArray(relatedProject) ? relatedProject[0] : relatedProject;
            const projectName = project && typeof project === "object" && "name" in project ? value(project.name) : "";
            const subject = situation
              ? `${value(situation.name)}${projectName ? ` · ${projectName}` : ""}`
              : row.entity === "progress_certificate" || row.entity === "situation_comment"
                ? value(payload.name) || "deleted progress certificate"
                : row.entity === "project" ? projects.get(row.entity_id ?? "") || value(payload.name)
                : value(payload.title) || value(payload.invoice_no) || "";
            const href = situation ? `/situations/${situation.id}` : row.entity === "project" && projects.has(row.entity_id ?? "")
              ? `/projects/${row.entity_id}/overview` : null;
            return <tr key={row.id}>
              <td className="whitespace-nowrap">{new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "medium", timeZone: "Europe/Zagreb" }).format(new Date(row.created_at))}</td>
              <td className="font-medium text-slate-900">{userName(profiles.get(row.user_id), row.user_id)}</td>
              <td>{actionText(row.entity, row.action)}{subject ? ` „${subject}”` : ""}</td>
              <td>{href ? <Link className="text-blue-700 underline" href={href}>Open it</Link> : subject || "—"}</td>
            </tr>;
          })}
          {!error && rows.length === 0 ? <EmptyTableStateRow colSpan={4} /> : null}
          {error ? <tr><td colSpan={4}>Activities cannot be loaded at this time: {error.message}</td></tr> : null}
        </tbody>
      </table></div></article>
      <div className="flex items-center justify-between gap-4 text-sm">
        <span>Page {page}of {totalPages}· in total {count ?? 0} records</span>
        <div className="flex gap-3">
          {page > 1 ? <Link href={`/audit?page=${page - 1}`}>Newest first</Link> : null}
          {page < totalPages ? <Link href={`/audit?page=${page + 1}`}>Oldest first</Link> : null}
        </div>
      </div>
    </section>
  );
}
