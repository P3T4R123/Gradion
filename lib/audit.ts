import { createClient } from "@/lib/supabase/server";

type AuditInput = {
  userId: string;
  entity: string;
  entityId?: string | null;
  action: string;
  payload?: Record<string, unknown>;
};

// Keep audit writes best-effort so business flows are never blocked by logging.
export async function writeAuditLog(input: AuditInput) {
  try {
    const supabase = await createClient();
    await supabase.from("audit_logs").insert({
      user_id: input.userId,
      entity: input.entity,
      entity_id: input.entityId ?? null,
      action: input.action,
      payload: input.payload ?? {}
    });
  } catch {
    // Intentionally ignored
  }
}
