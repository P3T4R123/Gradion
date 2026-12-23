import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getBusinessActivity } from "@/lib/business-activity";
import { getCurrentRole } from "@/lib/auth";

export const runtime = "nodejs";

async function requireSession() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  return { supabase, user };
}

export async function GET() {
  const { supabase, user } = await requireSession();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const role = await getCurrentRole();
  const [{ data: rows }, { count }, activity] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, title, message, level, link, is_read, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(40),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_read", false),
    role === "admin" || role === "voditelj" ? getBusinessActivity(12) : Promise.resolve([])
  ]);

  const combined = [
    ...(rows ?? []),
    ...activity.map((row) => ({ ...row, level: "info", is_read: true }))
  ].sort((a, b) => b.created_at.localeCompare(a.created_at));

  return NextResponse.json({
    notifications: combined.slice(0, 40),
    unread: count ?? 0
  });
}

export async function PATCH(request: Request) {
  const { supabase, user } = await requireSession();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { id?: string; markAll?: boolean } | null = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (body?.markAll) {
    await supabase
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("is_read", false);
    return NextResponse.json({ ok: true });
  }

  const id = String(body?.id ?? "").trim();
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  await supabase
    .from("notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id);

  return NextResponse.json({ ok: true });
}
