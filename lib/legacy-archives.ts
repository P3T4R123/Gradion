export type LegacyArchiveSource = "table" | "audit";

export type LegacyArchiveEntry = {
  id: string;
  source: LegacyArchiveSource;
  source_id: string;
  project_id: string;
  project_name: string;
  title: string;
  total_net_cents: number;
  paid_to_date_net_cents: number;
  pdf_url: string;
  created_at: string;
  is_paid: boolean;
  paid_at: string | null;
};

function toNumber(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function isLegacyTableMissing(message: string | null | undefined) {
  const raw = String(message ?? "").toLowerCase();
  return raw.includes("legacy_situation_archives");
}

function isPaidColumnMissing(message: string | null | undefined) {
  const raw = String(message ?? "").toLowerCase();
  return raw.includes("is_paid") || raw.includes("paid_at");
}

function keyFor(source: LegacyArchiveSource, sourceId: string) {
  return `${source}:${sourceId}`;
}

function parsePaidOverride(payload: Record<string, unknown> | null | undefined) {
  const sourceRaw = String(payload?.legacy_source ?? "").trim().toLowerCase();
  const paid = payload?.paid === true;
  const paidAtRaw = payload?.paid_at;
  const paidAt = typeof paidAtRaw === "string" ? paidAtRaw : null;

  if (sourceRaw === "audit") {
    const id = String(payload?.legacy_audit_id ?? "").trim();
    if (!id) return null;
    return { key: keyFor("audit", id), paid, paidAt };
  }

  if (sourceRaw === "table" || sourceRaw === "") {
    const id = String(payload?.legacy_id ?? "").trim();
    if (!id) return null;
    return { key: keyFor("table", id), paid, paidAt };
  }

  return null;
}

function mergePaidOverride(
  source: LegacyArchiveSource,
  sourceId: string,
  basePaid: boolean,
  basePaidAt: string | null,
  paidMap: Map<string, { paid: boolean; paidAt: string | null }>
) {
  const override = paidMap.get(keyFor(source, sourceId));
  if (!override) {
    return { is_paid: basePaid, paid_at: basePaidAt };
  }
  return {
    is_paid: override.paid,
    paid_at: override.paidAt
  };
}

export async function getLegacyArchivesWithFallback(
  supabase: any,
  options?: {
    projectIds?: string[];
    projectNameById?: Map<string, string>;
    limit?: number;
  }
): Promise<LegacyArchiveEntry[]> {
  const limit = Math.max(1, Number(options?.limit ?? 500));
  const projectIds = Array.from(
    new Set(
      (options?.projectIds ?? [])
        .map((value) => String(value ?? "").trim())
        .filter(Boolean)
    )
  );
  const projectFilter = new Set(projectIds);

  const { data: paidLogs } = await supabase
    .from("audit_logs")
    .select("created_at, payload")
    .eq("entity", "legacy_situation_archive")
    .eq("action", "set_paid")
    .order("created_at", { ascending: false })
    .limit(limit * 3);

  const paidOverrides = new Map<string, { paid: boolean; paidAt: string | null }>();
  for (const row of paidLogs ?? []) {
    const parsed = parsePaidOverride(
      (row.payload as Record<string, unknown> | null | undefined) ?? null
    );
    if (!parsed) continue;
    if (paidOverrides.has(parsed.key)) continue;
    paidOverrides.set(parsed.key, { paid: parsed.paid, paidAt: parsed.paidAt });
  }

  const queryWithPaidCols = supabase
    .from("legacy_situation_archives")
    .select("id, project_id, title, total_net_cents, paid_to_date_net_cents, pdf_url, created_at, is_paid, paid_at, projects(name)")
    .order("created_at", { ascending: false })
    .limit(limit);
  const queryWithProjectFilter = projectIds.length > 0 ? queryWithPaidCols.in("project_id", projectIds) : queryWithPaidCols;
  let { data: tableRows, error: tableError } = await queryWithProjectFilter;

  let missingPaidCols = false;
  if (tableError && isPaidColumnMissing(tableError.message)) {
    missingPaidCols = true;
    const fallbackQuery = supabase
      .from("legacy_situation_archives")
      .select("id, project_id, title, total_net_cents, paid_to_date_net_cents, pdf_url, created_at, projects(name)")
      .order("created_at", { ascending: false })
      .limit(limit);
    const filteredFallback = projectIds.length > 0 ? fallbackQuery.in("project_id", projectIds) : fallbackQuery;
    const fallback = await filteredFallback;
    tableRows = fallback.data;
    tableError = fallback.error;
  }

  if (!tableError && tableRows) {
    return (tableRows as Array<Record<string, unknown>>).map((row) => {
      const sourceId = String(row.id ?? "").trim();
      const projectId = String(row.project_id ?? "").trim();
      const basePaid = missingPaidCols ? false : Boolean(row.is_paid === true);
      const basePaidAt = missingPaidCols ? null : (typeof row.paid_at === "string" ? row.paid_at : null);
      const paidState = mergePaidOverride("table", sourceId, basePaid, basePaidAt, paidOverrides);
      const nestedProject = row.projects as { name?: string } | null | undefined;
      return {
        id: sourceId,
        source: "table",
        source_id: sourceId,
        project_id: projectId,
        project_name: nestedProject?.name ?? options?.projectNameById?.get(projectId) ?? "-",
        title: String(row.title ?? "").trim() || "Old progress certificate",
        total_net_cents: toNumber(row.total_net_cents, 0),
        paid_to_date_net_cents: toNumber(row.paid_to_date_net_cents, 0),
        pdf_url: String(row.pdf_url ?? "").trim(),
        created_at: String(row.created_at ?? ""),
        is_paid: paidState.is_paid,
        paid_at: paidState.paid_at
      };
    });
  }

  if (!tableError || !isLegacyTableMissing(tableError.message)) {
    return [];
  }

  const { data: uploadLogs } = await supabase
    .from("audit_logs")
    .select("id, created_at, payload")
    .eq("entity", "legacy_situation_archive")
    .eq("action", "upload_pdf")
    .order("created_at", { ascending: false })
    .limit(limit * 2);

  const rows: LegacyArchiveEntry[] = [];
  for (const row of uploadLogs ?? []) {
    const payload = row.payload as Record<string, unknown> | null;
    const projectId = String(payload?.project_id ?? "").trim();
    if (!projectId) continue;
    if (projectFilter.size > 0 && !projectFilter.has(projectId)) continue;
    const pdfUrl = String(payload?.pdf_url ?? "").trim();
    if (!pdfUrl) continue;
    const sourceId = String(row.id ?? "").trim();
    const paidState = mergePaidOverride("audit", sourceId, false, null, paidOverrides);
    rows.push({
      id: sourceId,
      source: "audit",
      source_id: sourceId,
      project_id: projectId,
      project_name: options?.projectNameById?.get(projectId) ?? "-",
      title: String(payload?.title ?? "").trim() || "Old progress certificate",
      total_net_cents: toNumber(payload?.total_net_cents, 0),
      paid_to_date_net_cents: toNumber(payload?.paid_to_date_net_cents, 0),
      pdf_url: pdfUrl,
      created_at: String(row.created_at ?? ""),
      is_paid: paidState.is_paid,
      paid_at: paidState.paid_at
    });
  }

  return rows;
}

export function isLegacySchemaError(message: string | null | undefined) {
  return isLegacyTableMissing(message) || isPaidColumnMissing(message);
}
