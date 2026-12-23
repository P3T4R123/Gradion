export const COLLECTED_COMMENT_PREFIX = "[SYSTEM_COLLECTED]";

function normalizeCents(value: number) {
  return Math.max(0, Math.round(Number(value) || 0));
}

export function encodeCollectedComment(cents: number) {
  return `${COLLECTED_COMMENT_PREFIX} ${normalizeCents(cents)}`;
}

export function parseCollectedComment(comment: string | null | undefined) {
  const raw = String(comment ?? "").trim();
  if (!raw.startsWith(COLLECTED_COMMENT_PREFIX)) return null;
  const valuePart = raw.slice(COLLECTED_COMMENT_PREFIX.length).trim();
  const parsed = Number(valuePart);
  if (!Number.isFinite(parsed)) return null;
  return normalizeCents(parsed);
}

export function isCollectedSystemComment(comment: string | null | undefined) {
  return String(comment ?? "").trim().startsWith(COLLECTED_COMMENT_PREFIX);
}

export async function getCollectedCentsFromComments(
  supabase: any,
  certificateId: string
) {
  const { data, error } = await supabase
    .from("situation_comments")
    .select("comment")
    .eq("certificate_id", certificateId)
    .like("comment", `${COLLECTED_COMMENT_PREFIX}%`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  return parseCollectedComment(data?.comment) ?? 0;
}

export async function getCollectedCentsMapFromComments(
  supabase: any,
  certificateIds: string[]
) {
  const ids = Array.from(
    new Set(
      (certificateIds ?? [])
        .map((id) => String(id ?? "").trim())
        .filter(Boolean)
    )
  );
  const map = new Map<string, number>();
  if (ids.length === 0) return map;

  const { data, error } = await supabase
    .from("situation_comments")
    .select("certificate_id, comment, created_at")
    .in("certificate_id", ids)
    .like("comment", `${COLLECTED_COMMENT_PREFIX}%`)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  for (const row of data ?? []) {
    const certificateId = String(row.certificate_id ?? "").trim();
    if (!certificateId || map.has(certificateId)) continue;
    map.set(certificateId, parseCollectedComment(row.comment) ?? 0);
  }

  for (const id of ids) {
    if (!map.has(id)) map.set(id, 0);
  }

  return map;
}

export async function setCollectedCentsInComments(
  supabase: any,
  certificateId: string,
  authorId: string,
  cents: number
) {
  const comment = encodeCollectedComment(cents);
  const { data: existing, error: existingError } = await supabase
    .from("situation_comments")
    .select("id")
    .eq("certificate_id", certificateId)
    .like("comment", `${COLLECTED_COMMENT_PREFIX}%`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingError) {
    throw new Error(existingError.message);
  }

  if (existing?.id) {
    const { error: updateError } = await supabase
      .from("situation_comments")
      .update({ comment, attachment_url: null })
      .eq("id", existing.id);
    if (updateError) {
      throw new Error(updateError.message);
    }
    return;
  }

  const { error: insertError } = await supabase.from("situation_comments").insert({
    certificate_id: certificateId,
    author_id: authorId,
    comment,
    attachment_url: null
  });
  if (insertError) {
    throw new Error(insertError.message);
  }
}
