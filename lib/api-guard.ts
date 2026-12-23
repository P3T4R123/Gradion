import { createClient } from "@/lib/supabase/server";
import { writeAuditLog } from "@/lib/audit";

function floorWindow(date: Date, seconds: number) {
  const ms = seconds * 1000;
  return new Date(Math.floor(date.getTime() / ms) * ms);
}

export async function checkApiRateLimit(input: {
  userId: string;
  endpoint: string;
  maxRequests: number;
  windowSeconds: number;
}) {
  const supabase = await createClient();
  const now = new Date();
  const windowStart = floorWindow(now, input.windowSeconds).toISOString();

  const { data: row } = await supabase
    .from("api_rate_limits")
    .select("id, request_count")
    .eq("user_id", input.userId)
    .eq("endpoint", input.endpoint)
    .eq("window_start", windowStart)
    .maybeSingle();

  const nextCount = Number(row?.request_count ?? 0) + 1;
  if (nextCount > input.maxRequests) {
    return {
      allowed: false,
      retryAfter: input.windowSeconds,
      remaining: 0
    };
  }

  if (row?.id) {
    await supabase
      .from("api_rate_limits")
      .update({ request_count: nextCount })
      .eq("id", row.id);
  } else {
    await supabase.from("api_rate_limits").insert({
      user_id: input.userId,
      endpoint: input.endpoint,
      window_start: windowStart,
      request_count: 1
    });
  }

  return {
    allowed: true,
    retryAfter: 0,
    remaining: Math.max(0, input.maxRequests - nextCount)
  };
}

export async function logDownload(input: {
  userId: string;
  endpoint: string;
  params?: Record<string, unknown>;
}) {
  try {
    const supabase = await createClient();
    await supabase.from("download_history").insert({
      user_id: input.userId,
      endpoint: input.endpoint,
      params: input.params ?? {}
    });
  } catch {
    // best-effort
  }
}

export async function pushNotification(input: {
  userId: string;
  title: string;
  message: string;
  level?: "info" | "warning" | "error" | "success";
  link?: string | null;
  actorId?: string;
}) {
  try {
    const supabase = await createClient();
    await supabase.from("notifications").insert({
      user_id: input.userId,
      title: input.title,
      message: input.message,
      level: input.level ?? "info",
      link: input.link ?? null
    });

    if (input.actorId) {
      await writeAuditLog({
        userId: input.actorId,
        entity: "notification",
        action: "create",
        payload: { title: input.title, level: input.level ?? "info" }
      });
    }
  } catch {
    // best-effort
  }
}
