import { NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { propagateProgressCertificateChain } from "@/lib/progress-certificate-chain";
import { setCollectedCentsInComments } from "@/lib/situations-collected";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type IncomingSituationItem = {
  cost_sheet_item_id?: string;
  executed_quantity?: number;
  unit_price?: number;
};

type IncomingSituationPayload = {
  name?: string;
  period_from?: string | null;
  period_to?: string | null;
  collected_to_date_cents?: number;
  status?: "draft" | "final";
  items?: IncomingSituationItem[];
};

function toNumber(value: unknown, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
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

  let body: IncomingSituationPayload | null = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const name = String(body?.name ?? "").trim();
  const period_from = String(body?.period_from ?? "").trim() || null;
  const period_to = String(body?.period_to ?? "").trim() || null;
  const collected_to_date_cents = Math.max(0, Math.round(toNumber(body?.collected_to_date_cents, 0)));
  const requestedStatus = body?.status === "final" ? "final" : "draft";
  const incomingItems = Array.isArray(body?.items) ? body.items : [];

  if (!name) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (user?.id) {
    const { data: lockRow, error: lockError } = await supabase
      .from("editor_locks")
      .select("locked_by, locked_until")
      .eq("resource_type", "situation")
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
        { error: "The progress certificate is currently being edited by another user. Try again soon." },
        { status: 409 }
      );
    }
  }

  const { data: certificate, error: certificateError } = await supabase
    .from("progress_certificates")
    .select("id, status, cost_sheet_id")
    .eq("id", id)
    .single();

  if (certificateError || !certificate) {
    return NextResponse.json(
      { error: certificateError?.message ?? "No progress certificate found." },
      { status: 404 }
    );
  }

  const { data: boqItems, error: boqItemsError } = await supabase
    .from("cost_sheet_items")
    .select("id, item_type, quantity, unit_price")
    .eq("cost_sheet_id", certificate.cost_sheet_id)
    .is("deleted_at", null);

  if (boqItemsError) {
    return NextResponse.json({ error: boqItemsError.message }, { status: 500 });
  }

  const boqMap = new Map<
    string,
    { item_type: string; quantity: number; unit_price: number }
  >();
  const editableItems: Array<{ id: string; unit_price: number }> = [];
  for (const item of boqItems ?? []) {
    boqMap.set(item.id, {
      item_type: String(item.item_type ?? "item"),
      quantity: Math.max(0, toNumber(item.quantity, 0)),
      unit_price: Math.max(0, toNumber(item.unit_price, 0))
    });

    if (item.item_type === "item" || item.item_type === "subitem") {
      editableItems.push({
        id: item.id,
        unit_price: Math.max(0, toNumber(item.unit_price, 0))
      });
    }
  }

  const duplicateGuard = new Set<string>();
  const normalizedIncoming = incomingItems
    .map((row) => {
      const costSheetItemId = String(row.cost_sheet_item_id ?? "").trim();
      const executedQty = Math.max(0, toNumber(row.executed_quantity, 0));
      return {
        cost_sheet_item_id: costSheetItemId,
        executed_quantity: executedQty
      };
    })
    .filter((row) => isUuid(row.cost_sheet_item_id));

  for (const row of normalizedIncoming) {
    if (duplicateGuard.has(row.cost_sheet_item_id)) {
      return NextResponse.json(
        { error: `Duplicate item in payload: ${row.cost_sheet_item_id}` },
        { status: 400 }
      );
    }
    duplicateGuard.add(row.cost_sheet_item_id);
  }

  const validatedRows: Array<{
    certificate_id: string;
    cost_sheet_item_id: string;
    executed_quantity: number;
    unit_price: number;
  }> = [];

  for (const row of normalizedIncoming) {
    const boqItem = boqMap.get(row.cost_sheet_item_id);
    if (!boqItem) {
      return NextResponse.json(
        { error: `The item does not belong to the selected bill of quantities: ${row.cost_sheet_item_id}` },
        { status: 400 }
      );
    }

    const isInputRow =
      boqItem.item_type === "item" || boqItem.item_type === "subitem";

    if (!isInputRow && row.executed_quantity > 0) {
      return NextResponse.json(
        { error: `Categories/subcategories cannot have a derived quantity ( ${row.cost_sheet_item_id} ).` },
        { status: 400 }
      );
    }

    validatedRows.push({
      certificate_id: id,
      cost_sheet_item_id: row.cost_sheet_item_id,
      executed_quantity: row.executed_quantity,
      unit_price: boqItem.unit_price
    });
  }

  const { data: currentRowsBeforeSave, error: currentRowsBeforeSaveError } = await supabase
    .from("progress_certificate_items")
    .select("cost_sheet_item_id, executed_quantity")
    .eq("certificate_id", id);

  if (currentRowsBeforeSaveError) {
    return NextResponse.json({ error: currentRowsBeforeSaveError.message }, { status: 500 });
  }

  let collectedFallbackMode = false;
  let { error: certUpdateError } = await supabase
    .from("progress_certificates")
    .update({
      name,
      period_from,
      period_to,
      collected_to_date_cents,
      status: requestedStatus
    })
    .eq("id", id);

  if (certUpdateError && certUpdateError.message.toLowerCase().includes("collected_to_date_cents")) {
    collectedFallbackMode = true;
    const fallback = await supabase
      .from("progress_certificates")
      .update({
        name,
        period_from,
        period_to,
        status: requestedStatus
      })
      .eq("id", id);
    certUpdateError = fallback.error;
  }

  if (certUpdateError) {
    return NextResponse.json({ error: certUpdateError.message }, { status: 500 });
  }

  if (collectedFallbackMode && user?.id) {
    try {
      await setCollectedCentsInComments(supabase, id, user.id, collected_to_date_cents);
    } catch (fallbackError) {
      return NextResponse.json(
        {
          error:
            fallbackError instanceof Error
              ? fallbackError.message
              : "Failed to save Paid so far."
        },
        { status: 500 }
      );
    }
  }

  const { error: deleteOldError } = await supabase
    .from("progress_certificate_items")
    .delete()
    .eq("certificate_id", id);

  if (deleteOldError) {
    return NextResponse.json({ error: deleteOldError.message }, { status: 500 });
  }

  if (validatedRows.length > 0) {
    const { error: insertError } = await supabase
      .from("progress_certificate_items")
      .insert(validatedRows);
    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }
  }

  let propagatedCertificates = 0;
  if (user?.id) {
    try {
      const result = await propagateProgressCertificateChain({
        supabase,
        certificateId: id,
        costSheetId: certificate.cost_sheet_id,
        userId: user.id,
        collectedFallbackMode,
        currentRowsBeforeSave: currentRowsBeforeSave ?? [],
        validatedRows,
        editableItems
      });
      propagatedCertificates = result.propagatedCertificates;
    } catch (propagationError) {
      return NextResponse.json(
        {
          error:
            propagationError instanceof Error
              ? propagationError.message
              : "Failed to update later progress certificates."
        },
        { status: 500 }
      );
    }
  }

  if (user?.id) {
    await writeAuditLog({
      userId: user.id,
      entity: "progress_certificate",
      entityId: id,
      action: requestedStatus === "final" && certificate.status !== "final" ? "finalize" : "save",
      payload: {
        status: requestedStatus,
        previous_status: certificate.status,
        name,
        rows: validatedRows.length,
        propagated_certificates: propagatedCertificates,
        collected_to_date_cents,
        amount: validatedRows.reduce(
          (acc, row) => acc + Number(row.executed_quantity ?? 0) * Number(row.unit_price ?? 0),
          0
        )
      }
    });
  }

  return NextResponse.json({
    ok: true,
    savedRows: validatedRows.length,
    propagatedCertificates,
    status: requestedStatus
  });
}
