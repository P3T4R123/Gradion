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
  if (!email) return `Korisnik ${id.slice(0, 8)}`;
  return email.split("@")[0].replace(/[._-]+/g, " ").trim() || email;
}

function actionText(entity: string, action: string) {
  const actions: Record<string, string> = {
    create: "izradio/la", save: "uredio/la", update: "uredio/la", delete: "obrisao/la",
    finalize: "zaključio/la", construction_book_save: "uredio/la građevinsku knjigu za",
    upload_pdf: "učitao/la PDF za", set_paid: "označio/la plaćenim",
    create_from_certificate: "izradio/la račun za", mark_paid: "označio/la plaćenim",
    status_update: "promijenio/la status za", export_pdf: "izvezao/la PDF za"
  };
  const entities: Record<string, string> = {
    progress_certificate: "situaciju", situation_comment: "komentar na situaciji",
    legacy_situation_archive: "staru situaciju", project: "projekt", invoice: "račun",
    expense: "trošak", income: "prihod", worker: "radnika", work_log: "radne sate",
    cost_sheet: "troškovnik", asset: "opremu", change_order: "aneks",
    material_price: "cijenu materijala"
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
        <h2 className="section-title">Aktivnosti članova</h2>
        <p className="section-subtitle">Tko je što napravio i kada. Prikaz je dostupan samo administratoru.</p>
      </div>
      <article className="card"><div className="table-wrap"><table className="app-table">
        <thead><tr><th>Vrijeme</th><th>Član</th><th>Aktivnost</th><th>Detalji</th></tr></thead>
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
                ? value(payload.name) || "obrisanu situaciju"
                : row.entity === "project" ? projects.get(row.entity_id ?? "") || value(payload.name)
                : value(payload.title) || value(payload.invoice_no) || "";
            const href = situation ? `/situations/${situation.id}` : row.entity === "project" && projects.has(row.entity_id ?? "")
              ? `/projects/${row.entity_id}/overview` : null;
            return <tr key={row.id}>
              <td className="whitespace-nowrap">{new Intl.DateTimeFormat("hr-HR", { dateStyle: "short", timeStyle: "medium", timeZone: "Europe/Zagreb" }).format(new Date(row.created_at))}</td>
              <td className="font-medium text-slate-900">{userName(profiles.get(row.user_id), row.user_id)}</td>
              <td>{actionText(row.entity, row.action)}{subject ? ` „${subject}”` : ""}</td>
              <td>{href ? <Link className="text-blue-700 underline" href={href}>Otvori</Link> : subject || "—"}</td>
            </tr>;
          })}
          {!error && rows.length === 0 ? <EmptyTableStateRow colSpan={4} /> : null}
          {error ? <tr><td colSpan={4}>Aktivnosti se trenutno ne mogu učitati: {error.message}</td></tr> : null}
        </tbody>
      </table></div></article>
      <div className="flex items-center justify-between gap-4 text-sm">
        <span>Stranica {page} od {totalPages} · ukupno {count ?? 0} zapisa</span>
        <div className="flex gap-3">
          {page > 1 ? <Link href={`/audit?page=${page - 1}`}>Noviji zapisi</Link> : null}
          {page < totalPages ? <Link href={`/audit?page=${page + 1}`}>Stariji zapisi</Link> : null}
        </div>
      </div>
    </section>
  );
}
