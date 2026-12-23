import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkApiRateLimit, pushNotification } from "@/lib/api-guard";
import { writeAuditLog } from "@/lib/audit";

export const runtime = "nodejs";

type JobType = "accounting_zip" | "situation_pdf" | "invoice_pdf";

function resolveFileUrl(type: JobType, params: Record<string, unknown>) {
  if (type === "accounting_zip") {
    const month = String(params.month ?? "").trim();
    if (!/^\d{4}-\d{2}$/.test(month)) return null;
    return `/api/accounting/export?month=${month}`;
  }
  if (type === "situation_pdf") {
    const id = String(params.situation_id ?? "").trim();
    return id ? `/api/situations/${id}/pdf` : null;
  }
  const id = String(params.invoice_id ?? "").trim();
  return id ? `/api/invoices/${id}/pdf` : null;
}

async function requireManager() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, role: "radnik" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  return { supabase, user, role: profile?.role ?? "radnik" };
}

export async function GET() {
  const { supabase, user, role } = await requireManager();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (role !== "admin" && role !== "voditelj") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [{ data: jobs }, { data: history }] = await Promise.all([
    supabase
      .from("export_jobs")
      .select("id, type, params, status, file_url, error, created_at, finished_at")
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("download_history")
      .select("id, endpoint, params, created_at")
      .order("created_at", { ascending: false })
      .limit(40)
  ]);

  return NextResponse.json({ jobs: jobs ?? [], history: history ?? [] });
}

export async function POST(request: Request) {
  const { supabase, user, role } = await requireManager();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (role !== "admin" && role !== "voditelj") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rateLimit = await checkApiRateLimit({
    userId: user.id,
    endpoint: "/api/export-jobs",
    maxRequests: 30,
    windowSeconds: 60
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter) } }
    );
  }

  let body: { type?: string; params?: Record<string, unknown> } | null = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const type = String(body?.type ?? "").trim() as JobType;
  const params = body?.params ?? {};
  if (!["accounting_zip", "situation_pdf", "invoice_pdf"].includes(type)) {
    return NextResponse.json({ error: "Invalid job type" }, { status: 400 });
  }

  const { data: job, error: jobError } = await supabase
    .from("export_jobs")
    .insert({
      user_id: user.id,
      type,
      params,
      status: "queued"
    })
    .select("id")
    .single();

  if (jobError || !job) {
    return NextResponse.json({ error: jobError?.message ?? "Job create failed" }, { status: 500 });
  }

  await supabase
    .from("export_jobs")
    .update({ status: "processing" })
    .eq("id", job.id);

  const fileUrl = resolveFileUrl(type, params);
  if (!fileUrl) {
    await supabase
      .from("export_jobs")
      .update({
        status: "error",
        error: "Neispravni parametri za export job.",
        finished_at: new Date().toISOString()
      })
      .eq("id", job.id);
    return NextResponse.json({ error: "Invalid export job params" }, { status: 400 });
  }

  // In this environment we finish the queue job immediately and hand back a ready download URL.
  await supabase
    .from("export_jobs")
    .update({
      status: "done",
      file_url: fileUrl,
      finished_at: new Date().toISOString()
    })
    .eq("id", job.id);

  await writeAuditLog({
    userId: user.id,
    entity: "export_job",
    entityId: job.id,
    action: "create",
    payload: { type, params }
  });

  await pushNotification({
    userId: user.id,
    title: "Export job spreman",
    message: `Job ${type} je spreman za preuzimanje.`,
    level: "success",
    link: "/export",
    actorId: user.id
  });

  return NextResponse.json({
    ok: true,
    job: {
      id: job.id,
      type,
      status: "done",
      file_url: fileUrl
    }
  });
}
