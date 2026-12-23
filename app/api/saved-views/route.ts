import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

async function requireSession() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  return { supabase, user };
}

export async function GET(request: Request) {
  const { supabase, user } = await requireSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const moduleName = String(url.searchParams.get("module") ?? "").trim();

  let query = supabase
    .from("saved_views")
    .select("id, name, module, filters, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(30);

  if (moduleName) query = query.eq("module", moduleName);

  const { data } = await query;
  return NextResponse.json({ views: data ?? [] });
}

export async function POST(request: Request) {
  const { supabase, user } = await requireSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { module?: string; name?: string; filters?: Record<string, string> } | null = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const moduleName = String(body?.module ?? "").trim();
  const name = String(body?.name ?? "").trim();
  const filters = body?.filters ?? {};
  if (!moduleName || !name) {
    return NextResponse.json({ error: "Missing module/name" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("saved_views")
    .upsert(
      {
        user_id: user.id,
        module: moduleName,
        name,
        filters
      },
      { onConflict: "user_id,module,name" }
    )
    .select("id, name, module, filters, created_at")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ view: data });
}

export async function DELETE(request: Request) {
  const { supabase, user } = await requireSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { id?: string } | null = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const id = String(body?.id ?? "").trim();
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  await supabase.from("saved_views").delete().eq("id", id).eq("user_id", user.id);
  return NextResponse.json({ ok: true });
}
