import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { writeAuditLog } from "@/lib/audit";

export const runtime = "nodejs";

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const costSheetId = (await context.params).id;
  if (!isUuid(costSheetId)) {
    return NextResponse.json({ error: "Invalid cost sheet id" }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (profile?.role !== "admin" && profile?.role !== "voditelj") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: { version_id?: string } | null = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const versionId = String(body?.version_id ?? "").trim();
  if (!isUuid(versionId)) {
    return NextResponse.json({ error: "Version id is required" }, { status: 400 });
  }

  const { data: versionRow, error: versionError } = await supabase
    .from("cost_sheet_versions")
    .select("id, version_no, snapshot")
    .eq("id", versionId)
    .eq("cost_sheet_id", costSheetId)
    .single();

  if (versionError || !versionRow) {
    return NextResponse.json(
      { error: versionError?.message ?? "Version not found" },
      { status: 404 }
    );
  }

  const snapshot = versionRow.snapshot as
    | {
        header?: { name?: string; notes?: string | null; status?: string };
        items?: Array<{
          id?: string;
          position?: number;
          item_type?: string;
          parent_item_id?: string | null;
          sub_label?: string | null;
          code?: string | null;
          description?: string;
          unit?: string;
          quantity?: number;
          unit_price?: number;
        }>;
      }
    | null;

  const header = snapshot?.header ?? {};
  const items = Array.isArray(snapshot?.items) ? snapshot.items : [];

  if (items.length === 0) {
    return NextResponse.json(
      { error: "Version snapshot nema stavke za rollback." },
      { status: 400 }
    );
  }

  const { data: activeItems } = await supabase
    .from("cost_sheet_items")
    .select("id")
    .eq("cost_sheet_id", costSheetId)
    .is("deleted_at", null);

  const activeIds = (activeItems ?? []).map((row) => row.id);
  if (activeIds.length > 0) {
    await supabase
      .from("cost_sheet_items")
      .update({
        deleted_at: new Date().toISOString(),
        deleted_by: user.id
      })
      .in("id", activeIds);
  }

  const normalizedItems = items
    .filter((item) => isUuid(String(item.id ?? "")))
    .map((item, index) => ({
      id: String(item.id),
      cost_sheet_id: costSheetId,
      position: Math.max(1, Number(item.position ?? index + 1)),
      item_type:
        item.item_type === "category" ||
        item.item_type === "section" ||
        item.item_type === "subitem"
          ? item.item_type
          : "item",
      parent_item_id:
        item.parent_item_id && isUuid(String(item.parent_item_id))
          ? String(item.parent_item_id)
          : null,
      sub_label: item.sub_label ? String(item.sub_label) : null,
      code: item.code ? String(item.code) : null,
      description: String(item.description ?? "").trim() || "Stavka",
      unit: String(item.unit ?? "-").trim() || "-",
      quantity: Math.max(0, Number(item.quantity ?? 0)),
      unit_price: Math.max(0, Number(item.unit_price ?? 0)),
      deleted_at: null,
      deleted_by: null
    }))
    .sort((a, b) => a.position - b.position)
    .map((item, index) => ({ ...item, position: index + 1 }));

  if (normalizedItems.length === 0) {
    return NextResponse.json(
      { error: "Version snapshot nema valjane stavke za rollback." },
      { status: 400 }
    );
  }

  const { error: upsertError } = await supabase
    .from("cost_sheet_items")
    .upsert(normalizedItems, { onConflict: "id" });
  if (upsertError) {
    return NextResponse.json({ error: upsertError.message }, { status: 500 });
  }

  const nextStatus = header.status === "final" ? "final" : "draft";
  const { error: updateError } = await supabase
    .from("cost_sheets")
    .update({
      name: String(header.name ?? "").trim() || `Rollback v${versionRow.version_no}`,
      notes: header.notes ? String(header.notes) : null,
      status: nextStatus
    })
    .eq("id", costSheetId);
  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  await writeAuditLog({
    userId: user.id,
    entity: "cost_sheet",
    entityId: costSheetId,
    action: "rollback",
    payload: {
      version_id: versionId,
      version_no: versionRow.version_no,
      restored_items: normalizedItems.length
    }
  });

  return NextResponse.json({
    ok: true,
    restoredItems: normalizedItems.length,
    versionNo: versionRow.version_no
  });
}
