import { createClient } from "@/lib/supabase/server";

export type BusinessActivity = {
  id: string;
  title: string;
  message: string;
  link: string | null;
  created_at: string;
};

type AuditRow = {
  id: string;
  entity: string;
  entity_id: string | null;
  action: string;
  payload: Record<string, unknown> | null;
  created_at: string;
};

function label(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export async function getBusinessActivity(limit = 40): Promise<BusinessActivity[]> {
  const supabase = await createClient();
  const { data: auditRows } = await supabase
    .from("audit_logs")
    .select("id, entity, entity_id, action, payload, created_at")
    .in("entity", ["progress_certificate", "invoice"])
    .in("action", ["create", "finalize", "save", "create_from_certificate", "mark_paid", "status_update"])
    .order("created_at", { ascending: false })
    .limit(250);

  const relevant = ((auditRows ?? []) as AuditRow[]).filter((row) => {
    if (row.entity === "progress_certificate") {
      return row.action === "create" || row.action === "finalize" ||
        (row.action === "save" && row.payload?.status === "final" && row.payload?.previous_status === "draft");
    }
    return row.action === "create_from_certificate" || row.action === "mark_paid" ||
      (row.action === "status_update" && row.payload?.status === "issued");
  }).slice(0, limit);

  const situationIds = relevant.filter((row) => row.entity === "progress_certificate" && row.entity_id)
    .map((row) => row.entity_id as string);
  const invoiceIds = relevant.filter((row) => row.entity === "invoice" && row.entity_id)
    .map((row) => row.entity_id as string);

  const [{ data: situations }, { data: invoices }] = await Promise.all([
    situationIds.length
      ? supabase.from("progress_certificates").select("id, name, projects(name)").in("id", situationIds)
      : Promise.resolve({ data: [] }),
    invoiceIds.length
      ? supabase.from("invoices").select("id, invoice_no, projects(name)").in("id", invoiceIds)
      : Promise.resolve({ data: [] })
  ]);

  const situationById = new Map((situations ?? []).map((row) => [row.id, row]));
  const invoiceById = new Map((invoices ?? []).map((row) => [row.id, row]));
  const projectName = (relation: unknown) => {
    const project = Array.isArray(relation) ? relation[0] : relation;
    return project && typeof project === "object" && "name" in project
      ? label(project.name) : "";
  };

  return relevant.map((row) => {
    const payload = row.payload ?? {};
    if (row.entity === "progress_certificate") {
      const situation = row.entity_id ? situationById.get(row.entity_id) : null;
      const name = label(situation?.name) || label(payload.name) || "situacija";
      const project = projectName(situation?.projects);
      return {
        id: `activity-${row.id}`,
        title: row.action === "create" ? `The progress certificate ${name} has been created` : `Progress certificate ${name} is closed`,
        message: project ? `Project: ${project}` : "Progress certificate",
        link: situation ? `/situations/${situation.id}` : null,
        created_at: row.created_at
      };
    }

    const invoice = row.entity_id ? invoiceById.get(row.entity_id) : null;
    const number = label(invoice?.invoice_no) || label(payload.invoice_no) || "account";
    const project = projectName(invoice?.projects);
    return {
      id: `activity-${row.id}`,
      title: row.action === "mark_paid" ? `Account ${number} has been charged` : `Account ${number} has been issued`,
      message: project ? `Project: ${project}` : "Exit account",
      link: invoice ? `/receipts/${invoice.id}` : null,
      created_at: row.created_at
    };
  });
}
