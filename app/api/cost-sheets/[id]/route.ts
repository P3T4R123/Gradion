import { NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type IncomingItem = {
  id?: string;
  position?: number;
  item_type?: string;
  parent_item_id?: string | null;
  sub_label?: string | null;
  code?: string;
  description?: string;
  unit?: string;
  quantity?: number;
  unit_price?: number;
};

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function toNumber(value: unknown, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

async function assertAdmin() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) return false;

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  return profile?.role === "admin" || profile?.role === "voditelj";
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const isAdmin = await assertAdmin();
  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const id = (await context.params).id;
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  let body: {
    name?: string;
    notes?: string;
    status?: string;
    items?: IncomingItem[];
  } | null = null;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const name = String(body?.name ?? "").trim();
  const notes = String(body?.notes ?? "").trim();
  const status = body?.status === "final" ? "final" : "draft";
  const items = Array.isArray(body?.items) ? body.items : [];

  if (!name) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }

  const normalizedItems = items
    .map((item, idx) => ({
      id: String(item.id ?? "").trim(),
      position: Math.max(1, Math.floor(toNumber(item.position, idx + 1))),
      item_type:
        item.item_type === "category" || item.item_type === "section" || item.item_type === "subitem"
          ? item.item_type
          : "item",
      parent_item_id: String(item.parent_item_id ?? "").trim() || null,
      sub_label: String(item.sub_label ?? "").trim() || null,
      code: String(item.code ?? "").trim() || null,
      description: String(item.description ?? "").trim(),
      unit: String(item.unit ?? "").trim() || "-",
      quantity: Math.max(0, toNumber(item.quantity, 0)),
      unit_price: Math.max(0, toNumber(item.unit_price, 0))
    }))
    .filter((item) => item.description)
    .filter((item) => isUuid(item.id))
    .filter((item) => (item.parent_item_id ? isUuid(item.parent_item_id) : true))
    .sort((a, b) => a.position - b.position)
    .map((item, idx) => ({
      ...item,
      position: idx + 1
    }));

  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (user?.id) {
    const { data: lockRow, error: lockError } = await supabase
      .from("editor_locks")
      .select("locked_by, locked_until")
      .eq("resource_type", "cost_sheet")
      .eq("resource_id", id)
      .maybeSingle();

    if (lockError && !lockError.message.toLowerCase().includes("editor_locks")) {
      return NextResponse.json({ error: lockError.message }, { status: 500 });
    }

    if (
      lockRow?.locked_by &&
      lockRow.locked_by !== user.id &&
      lockRow.locked_until &&
      lockRow.locked_until > new Date().toISOString()
    ) {
      return NextResponse.json(
        { error: "The bill of quantities is currently being edited by another user. Try again soon." },
        { status: 409 }
      );
    }
  }

  // Snapshot current state before mutating so we can keep lightweight version history.
  const [{ data: currentSheet }, { data: currentItems }] = await Promise.all([
    supabase
      .from("cost_sheets")
      .select("id, name, notes, status, project_id")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("cost_sheet_items")
      .select("id, position, item_type, parent_item_id, sub_label, code, description, unit, quantity, unit_price")
      .eq("cost_sheet_id", id)
      .is("deleted_at", null)
      .order("position", { ascending: true })
  ]);

  const { error: headerError } = await supabase
    .from("cost_sheets")
    .update({
      name,
      notes: notes || null,
      status
    })
    .eq("id", id);

  if (headerError) {
    return NextResponse.json({ error: headerError.message }, { status: 500 });
  }

  const { data: existingRows } = await supabase
    .from("cost_sheet_items")
    .select("id")
    .eq("cost_sheet_id", id)
    .is("deleted_at", null);

  const existingIds = new Set((existingRows ?? []).map((row) => row.id));
  const incomingIds = new Set(normalizedItems.map((row) => row.id));
  const idsToSoftDelete = Array.from(existingIds).filter((rowId) => !incomingIds.has(rowId));

  if (idsToSoftDelete.length > 0) {
    const { error: softDeleteError } = await supabase
      .from("cost_sheet_items")
      .update({
        deleted_at: new Date().toISOString(),
        deleted_by: user?.id ?? null
      })
      .in("id", idsToSoftDelete);

    if (softDeleteError) {
      return NextResponse.json({ error: softDeleteError.message }, { status: 500 });
    }
  }

  if (normalizedItems.length > 0) {
    const parentRows = normalizedItems.filter((item) => item.item_type !== "subitem");
    const subRows = normalizedItems.filter((item) => item.item_type === "subitem");

    if (parentRows.length > 0) {
      const { error: upsertParentError } = await supabase
        .from("cost_sheet_items")
        .upsert(
          parentRows.map((item) => ({
            id: item.id,
            cost_sheet_id: id,
            position: item.position,
            item_type: item.item_type,
            parent_item_id: null,
            sub_label: null,
            code: item.code,
            description: item.description,
            unit: item.unit,
            quantity: item.quantity,
            unit_price: item.unit_price,
            deleted_at: null,
            deleted_by: null
          })),
          { onConflict: "id" }
        );

      if (upsertParentError) {
        return NextResponse.json({ error: upsertParentError.message }, { status: 500 });
      }
    }

    if (subRows.length > 0) {
      const { error: upsertSubError } = await supabase
        .from("cost_sheet_items")
        .upsert(
          subRows.map((item) => ({
            id: item.id,
            cost_sheet_id: id,
            position: item.position,
            item_type: "subitem",
            parent_item_id: item.parent_item_id,
            sub_label: item.sub_label,
            code: item.code,
            description: item.description,
            unit: item.unit,
            quantity: item.quantity,
            unit_price: item.unit_price,
            deleted_at: null,
            deleted_by: null
          })),
          { onConflict: "id" }
        );

      if (upsertSubError) {
        return NextResponse.json({ error: upsertSubError.message }, { status: 500 });
      }
    }
  }

  if (user?.id) {
    if (currentSheet) {
      const { data: latestVersion } = await supabase
        .from("cost_sheet_versions")
        .select("version_no")
        .eq("cost_sheet_id", id)
        .order("version_no", { ascending: false })
        .limit(1)
        .maybeSingle();
      const nextVersionNo = Number(latestVersion?.version_no ?? 0) + 1;

      // Version snapshot keeps compare-ready payload without full relational join in UI.
      await supabase.from("cost_sheet_versions").insert({
        cost_sheet_id: id,
        version_no: nextVersionNo,
        snapshot: {
          header: currentSheet,
          items: currentItems ?? []
        },
        created_by: user.id
      });
    }

    await writeAuditLog({
      userId: user.id,
      entity: "cost_sheet",
      entityId: id,
      action: "save",
      payload: { status, items: normalizedItems.length }
    });
  }

  return NextResponse.json({
    ok: true,
    itemsSaved: normalizedItems.length
  });
}
