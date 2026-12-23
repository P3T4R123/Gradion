import { NextResponse } from "next/server";
import {
  normalizeConstructionBookEntries,
  type ConstructionBookEntryPayload
} from "@/lib/construction-book";
import { writeAuditLog } from "@/lib/audit";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type ConstructionBookDbRow = {
  cost_sheet_item_id: string;
  lines: unknown;
};

async function authAdmin() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) return { supabase, userId: null as string | null, allowed: false };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  return {
    supabase,
    userId: user.id,
    allowed: profile?.role === "admin" || profile?.role === "voditelj"
  };
}

function tableMissing(errorMessage: string) {
  return errorMessage.toLowerCase().includes("construction_book_entries");
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, allowed } = await authAdmin();
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const certificateId = (await context.params).id;
  if (!certificateId) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("construction_book_entries")
    .select("cost_sheet_item_id, lines")
    .eq("certificate_id", certificateId);

  if (error) {
    if (tableMissing(error.message)) {
      return NextResponse.json({
        entries: [],
        setupRequired: true,
        message: "Missing construction_book_entries migration."
      });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const entries = ((data ?? []) as ConstructionBookDbRow[]).map((row) => ({
    cost_sheet_item_id: row.cost_sheet_item_id,
    lines: normalizeConstructionBookEntries([
      {
        cost_sheet_item_id: row.cost_sheet_item_id,
        lines: row.lines
      }
    ])[0]?.lines ?? []
  }));

  return NextResponse.json({ entries });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, userId, allowed } = await authAdmin();
  if (!allowed || !userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const certificateId = (await context.params).id;
  if (!certificateId) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  let body: { entries?: unknown } | null = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const entries = normalizeConstructionBookEntries(body?.entries);

  const { data: certificate, error: certificateError } = await supabase
    .from("progress_certificates")
    .select("id, cost_sheet_id")
    .eq("id", certificateId)
    .single();

  if (certificateError || !certificate) {
    return NextResponse.json(
      { error: certificateError?.message ?? "No progress certificate found." },
      { status: 404 }
    );
  }

  const itemIds = entries.map((entry) => entry.cost_sheet_item_id);
  if (itemIds.length > 0) {
    const { data: validItems, error: validItemsError } = await supabase
      .from("cost_sheet_items")
      .select("id")
      .eq("cost_sheet_id", certificate.cost_sheet_id)
      .in("id", itemIds);

    if (validItemsError) {
      return NextResponse.json({ error: validItemsError.message }, { status: 500 });
    }

    const validIds = new Set((validItems ?? []).map((row) => row.id));
    const invalid = itemIds.find((itemId) => !validIds.has(itemId));
    if (invalid) {
      return NextResponse.json(
        { error: `The item does not belong to the selected bill of quantities: ${invalid}` },
        { status: 400 }
      );
    }
  }

  const rowsToUpsert = entries
    .filter((entry) => entry.lines.length > 0)
    .map((entry) => ({
      certificate_id: certificateId,
      cost_sheet_item_id: entry.cost_sheet_item_id,
      lines: entry.lines,
      updated_by: userId,
      updated_at: new Date().toISOString()
    }));
  const idsToKeep = new Set(rowsToUpsert.map((row) => row.cost_sheet_item_id));

  const { data: existingRows, error: existingError } = await supabase
    .from("construction_book_entries")
    .select("cost_sheet_item_id")
    .eq("certificate_id", certificateId);

  if (existingError) {
    return NextResponse.json({ error: existingError.message }, { status: 500 });
  }

  const idsToDelete = ((existingRows ?? []) as Array<{ cost_sheet_item_id: string }>)
    .map((row) => row.cost_sheet_item_id)
    .filter((itemId) => !idsToKeep.has(itemId));

  if (idsToDelete.length > 0) {
    const { error: deleteError } = await supabase
      .from("construction_book_entries")
      .delete()
      .eq("certificate_id", certificateId)
      .in("cost_sheet_item_id", idsToDelete);

    if (deleteError) {
      return NextResponse.json({ error: deleteError.message }, { status: 500 });
    }
  }

  if (rowsToUpsert.length > 0) {
    const { error: upsertError } = await supabase
      .from("construction_book_entries")
      .upsert(rowsToUpsert, { onConflict: "certificate_id,cost_sheet_item_id" });

    if (upsertError) {
      return NextResponse.json({ error: upsertError.message }, { status: 500 });
    }
  }

  await writeAuditLog({
    userId,
    entity: "progress_certificate",
    entityId: certificateId,
    action: "construction_book_save",
    payload: {
      entries: rowsToUpsert.length,
      lines: rowsToUpsert.reduce(
        (acc, entry: { lines: ConstructionBookEntryPayload["lines"] }) => acc + entry.lines.length,
        0
      )
    }
  });

  return NextResponse.json({
    ok: true,
    savedEntries: rowsToUpsert.length
  });
}
