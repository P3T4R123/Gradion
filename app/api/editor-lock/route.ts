import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type LockBody = {
  resourceType?: string;
  resourceId?: string;
};

async function auth() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, role: null };

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  return { supabase, user, role: profile?.role ?? null };
}

function parseBody(body: LockBody | null | undefined) {
  const resourceType = String(body?.resourceType ?? "").trim();
  const resourceId = String(body?.resourceId ?? "").trim();
  if (!resourceType || !resourceId) return null;
  return { resourceType, resourceId };
}

export async function POST(request: Request) {
  const { supabase, user, role } = await auth();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (role !== "admin" && role !== "voditelj") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: LockBody | null = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = parseBody(body);
  if (!parsed) return NextResponse.json({ error: "Missing resource" }, { status: 400 });

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 90_000).toISOString();

  const { data: existing } = await supabase
    .from("editor_locks")
    .select("locked_by, locked_until")
    .eq("resource_type", parsed.resourceType)
    .eq("resource_id", parsed.resourceId)
    .maybeSingle();

  if (
    existing?.locked_by &&
    existing.locked_by !== user.id &&
    existing.locked_until &&
    existing.locked_until > now.toISOString()
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: "Resource locked",
        locked_until: existing.locked_until
      },
      { status: 409 }
    );
  }

  const { error } = await supabase.from("editor_locks").upsert(
    {
      resource_type: parsed.resourceType,
      resource_id: parsed.resourceId,
      locked_by: user.id,
      locked_until: expiresAt,
      updated_at: now.toISOString()
    },
    { onConflict: "resource_type,resource_id" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, locked_until: expiresAt });
}

export async function DELETE(request: Request) {
  const { supabase, user, role } = await auth();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (role !== "admin" && role !== "voditelj") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: LockBody | null = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = parseBody(body);
  if (!parsed) return NextResponse.json({ error: "Missing resource" }, { status: 400 });

  const { error } = await supabase
    .from("editor_locks")
    .delete()
    .eq("resource_type", parsed.resourceType)
    .eq("resource_id", parsed.resourceId)
    .eq("locked_by", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
