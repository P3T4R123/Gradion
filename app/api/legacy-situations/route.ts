import { NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type UploadInput = {
  projectId: string;
  archiveTitleRaw: string;
  totalNetCents: number;
  paidToDateNetCents: number;
  pdfUrl: string;
  pdfSizeBytes: number;
};

function parseAmountToCents(value: FormDataEntryValue | null) {
  const raw = String(value ?? "").trim();
  if (!raw) return 0;
  const normalized = raw.replace(/\s+/g, "").replace(",", ".");
  const numeric = Number(normalized);
  if (!Number.isFinite(numeric) || numeric < 0) return 0;
  return Math.round((numeric + Number.EPSILON) * 100);
}

function sanitizeFileName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function parseMaybeNumber(value: FormDataEntryValue | null) {
  const parsed = Number(String(value ?? "").trim());
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function buildSituationsUrl(request: Request, kind: "error" | "success", message: string, projectId?: string) {
  const url = new URL("/situations", request.url);
  if (projectId) url.searchParams.set("projectId", projectId);
  url.searchParams.set(kind, message);
  return url;
}

function wantsJson(request: Request) {
  const header = request.headers.get("accept") ?? "";
  const requestedWith = request.headers.get("x-requested-with") ?? "";
  return header.includes("application/json") || requestedWith === "fetch";
}

function respond(request: Request, kind: "error" | "success", message: string, projectId?: string, status = 200) {
  const url = buildSituationsUrl(request, kind, message, projectId);
  if (wantsJson(request)) {
    return NextResponse.json(
      {
        ok: kind === "success",
        message,
        redirect: `${url.pathname}${url.search}`
      },
      { status: kind === "success" ? 200 : status }
    );
  }
  return NextResponse.redirect(url, { status: 303 });
}

async function parseInput(request: Request, userId: string): Promise<UploadInput | { error: string; projectId?: string }> {
  const contentType = request.headers.get("content-type") ?? "";

  // JSON/urlencoded flow: client uploads PDF directly to Storage and sends metadata here.
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const params = new URLSearchParams(await request.text());
    const projectId = String(params.get("project_id") ?? "").trim();
    const archiveTitleRaw = String(params.get("archive_title") ?? "").trim();
    const totalNetCents = parseAmountToCents(params.get("total_net_amount"));
    const paidToDateNetCents = parseAmountToCents(params.get("paid_to_date_net"));
    const pdfUrl = String(params.get("pdf_url") ?? "").trim();
    const pdfSizeBytes = parseMaybeNumber(params.get("pdf_size_bytes"));

    if (!projectId || !archiveTitleRaw) {
      return { error: "Missing project or old progress certificate name.", projectId };
    }
    if (paidToDateNetCents > totalNetCents) {
      return { error: "The amount paid so far cannot be greater than the total net value.", projectId };
    }
    if (!pdfUrl) {
      return { error: "The PDF document link is missing after upload.", projectId };
    }
    return {
      projectId,
      archiveTitleRaw,
      totalNetCents,
      paidToDateNetCents,
      pdfUrl,
      pdfSizeBytes
    };
  }

  // Multipart fallback flow for smaller files.
  const formData = (await request.formData()) as unknown as globalThis.FormData;
  const projectId = String(formData.get("project_id") ?? "").trim();
  const archiveTitleRaw = String(formData.get("archive_title") ?? "").trim();
  const totalNetCents = parseAmountToCents(formData.get("total_net_amount"));
  const paidToDateNetCents = parseAmountToCents(formData.get("paid_to_date_net"));
  const file = formData.get("archive_pdf");

  if (!projectId || !archiveTitleRaw) {
    return { error: "Missing project or old progress certificate name.", projectId };
  }
  if (!(file instanceof File) || file.size <= 0) {
    return { error: "Select a PDF document to upload.", projectId };
  }
  if (paidToDateNetCents > totalNetCents) {
    return { error: "The amount paid so far cannot be greater than the total net value.", projectId };
  }

  const lowerName = file.name.toLowerCase();
  const isPdf = lowerName.endsWith(".pdf") || String(file.type ?? "").toLowerCase().includes("pdf");
  if (!isPdf) {
    return { error: "Only PDF format is allowed.", projectId };
  }
  if (file.size > 20 * 1024 * 1024) {
    return { error: "The PDF exceeds the 20 MB limit.", projectId };
  }

  const safeName = sanitizeFileName(file.name);
  const path = `${userId}/legacy-situations/${projectId}/${Date.now()}-${safeName}`;
  const supabase = await createClient();
  const { error: uploadError } = await supabase.storage
    .from("receipts")
    .upload(path, file, { cacheControl: "3600", upsert: false });

  if (uploadError) {
    return { error: `Upload failed: ${uploadError.message}`, projectId };
  }

  const { data: publicData } = supabase.storage.from("receipts").getPublicUrl(path);
  if (!publicData?.publicUrl) {
    return { error: "The upload went through, but the public link of the document is not available.", projectId };
  }

  return {
    projectId,
    archiveTitleRaw,
    totalNetCents,
    paidToDateNetCents,
    pdfUrl: publicData.publicUrl,
    pdfSizeBytes: file.size
  };
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    if (wantsJson(request)) {
      return NextResponse.json({ ok: false, message: "Unauthorized", redirect: "/login" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  const isAdmin = profile?.role === "admin" || profile?.role === "voditelj";
  if (!isAdmin) {
    if (wantsJson(request)) {
      return NextResponse.json({ ok: false, message: "Forbidden", redirect: "/dashboard" }, { status: 403 });
    }
    return NextResponse.redirect(new URL("/dashboard", request.url), { status: 303 });
  }

  try {
    const parsed = await parseInput(request, user.id);
    if ("error" in parsed) {
      return respond(request, "error", parsed.error, parsed.projectId, 400);
    }

    const {
      projectId,
      archiveTitleRaw,
      totalNetCents,
      paidToDateNetCents,
      pdfUrl,
      pdfSizeBytes
    } = parsed;
    const archiveTitle = archiveTitleRaw || "Old progress certificate";

    const { error: archiveInsertError } = await supabase
      .from("legacy_situation_archives")
      .insert({
        project_id: projectId,
        title: archiveTitle,
        total_net_cents: totalNetCents,
        paid_to_date_net_cents: paidToDateNetCents,
        pdf_url: pdfUrl,
        created_by: user.id
      });

    const tableMissing =
      !!archiveInsertError &&
      archiveInsertError.message.toLowerCase().includes("legacy_situation_archives");

    if (archiveInsertError && !tableMissing) {
      return respond(
        request,
        "error",
        `Failed to save old progress certificate: ${archiveInsertError.message} .`,
        projectId,
        500
      );
    }

    await writeAuditLog({
      userId: user.id,
      entity: "legacy_situation_archive",
      entityId: null,
      action: "upload_pdf",
      payload: {
        project_id: projectId,
        title: archiveTitle,
        total_net_cents: totalNetCents,
        paid_to_date_net_cents: paidToDateNetCents,
        pdf_url: pdfUrl,
        storage_source: tableMissing ? "audit_log_fallback" : "legacy_situation_archives",
        size: pdfSizeBytes
      }
    });

    return respond(
      request,
      "success",
      `The old progress certificate " ${archiveTitle} " has been added to the archive.`,
      projectId
    );
  } catch (error) {
    return respond(
      request,
      "error",
      error instanceof Error
        ? `Failed to save old progress certificate: ${error.message}`
        : "Failed to save old progress certificate.",
      "",
      500
    );
  }
}
