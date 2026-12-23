import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { checkApiRateLimit, logDownload } from "@/lib/api-guard";
import { writeAuditLog } from "@/lib/audit";
import { createClient, getRequestUser } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils/date";

export const runtime = "nodejs";

type ItemType = "category" | "section" | "item" | "subitem";

function toItemType(value: string | null): ItemType {
  if (value === "category" || value === "section" || value === "subitem") return value;
  return "item";
}

function toMoney(value: unknown) {
  const parsed = Number(value ?? 0);
  if (!Number.isFinite(parsed)) return 0;
  return Math.round((parsed + Number.EPSILON) * 100) / 100;
}

async function assertAdmin() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await getRequestUser(supabase);
  if (!user) return { allowed: false, userId: null as string | null };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  return {
    allowed: profile?.role === "admin" || profile?.role === "voditelj",
    userId: user.id
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await assertAdmin();
  if (!auth.allowed || !auth.userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const rateLimit = await checkApiRateLimit({
    userId: auth.userId,
    endpoint: "/api/situations/[id]/recap-export",
    maxRequests: 30,
    windowSeconds: 60
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter) } }
    );
  }

  const params = await Promise.resolve((await context.params));
  const certificateId = params?.id;
  if (!certificateId) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const supabase = await createClient();

  const { data: certificate, error: certificateError } = await supabase
    .from("progress_certificates")
    .select("id, name, created_at, period_from, period_to, cost_sheet_id, projects(name)")
    .eq("id", certificateId)
    .single();

  if (certificateError || !certificate) {
    return NextResponse.json(
      { error: certificateError?.message ?? "Situacija nije pronađena." },
      { status: 404 }
    );
  }

  const [{ data: allSheetItems, error: allSheetItemsError }, { data: certItems, error: certItemsError }] =
    await Promise.all([
      supabase
        .from("cost_sheet_items")
        .select("id, position, item_type, parent_item_id, code, description")
        .eq("cost_sheet_id", certificate.cost_sheet_id)
        .is("deleted_at", null)
        .order("position", { ascending: true }),
      supabase
        .from("progress_certificate_items")
        .select("cost_sheet_item_id, executed_quantity, unit_price, line_total, cost_sheet_items(description, code, unit, sub_label)")
        .eq("certificate_id", certificateId)
        .order("created_at", { ascending: true })
    ]);

  if (allSheetItemsError) {
    return NextResponse.json({ error: allSheetItemsError.message }, { status: 500 });
  }
  if (certItemsError) {
    return NextResponse.json({ error: certItemsError.message }, { status: 500 });
  }

  const categoryIdByItemId = new Map<string, string | null>();
  const categoryLabelById = new Map<string, string>();
  const orderedCategoryIds: string[] = [];
  let currentCategoryId: string | null = null;

  for (const raw of allSheetItems ?? []) {
    const itemType = toItemType(raw.item_type);
    const itemId = raw.id;

    if (itemType === "category") {
      currentCategoryId = itemId;
      categoryIdByItemId.set(itemId, itemId);
      const codePrefix = raw.code ? `${raw.code} ` : "";
      categoryLabelById.set(itemId, `${codePrefix}${raw.description ?? "Kategorija"}`.trim());
      orderedCategoryIds.push(itemId);
      continue;
    }

    if (itemType === "subitem" && raw.parent_item_id) {
      categoryIdByItemId.set(
        itemId,
        categoryIdByItemId.get(raw.parent_item_id) ?? currentCategoryId
      );
      continue;
    }

    categoryIdByItemId.set(itemId, currentCategoryId);
  }

  const uncategorizedId = "__uncategorized__";
  const totalsByCategory = new Map<string, number>();
  const detailRows: Array<{
    kategorija: string;
    stavka: string;
    jm: string;
    kolicina: number;
    cijena: number;
    iznos: number;
  }> = [];

  for (const row of certItems ?? []) {
    const categoryId = categoryIdByItemId.get(row.cost_sheet_item_id) ?? uncategorizedId;
    const qty = toMoney(row.executed_quantity);
    const price = toMoney(row.unit_price);
    const amountRaw = Number(row.line_total);
    const amount = Number.isFinite(amountRaw) ? toMoney(amountRaw) : toMoney(qty * price);

    totalsByCategory.set(categoryId, toMoney((totalsByCategory.get(categoryId) ?? 0) + amount));

    const nested = row.cost_sheet_items as
      | {
          description?: string;
          code?: string;
          unit?: string;
          sub_label?: string;
        }
      | Array<{
          description?: string;
          code?: string;
          unit?: string;
          sub_label?: string;
        }>
      | null;
    const item = Array.isArray(nested) ? nested[0] ?? null : nested;

    const categoryLabel =
      categoryId === uncategorizedId
        ? "Nedefinirana kategorija"
        : categoryLabelById.get(categoryId) ?? "Kategorija";
    const subPrefix = item?.sub_label ? `${String(item.sub_label).toUpperCase()}) ` : "";
    const codePrefix = item?.code ? `${item.code} ` : "";

    detailRows.push({
      kategorija: categoryLabel,
      stavka: `${codePrefix}${subPrefix}${item?.description ?? "Stavka"}`.trim(),
      jm: String(item?.unit ?? "-"),
      kolicina: qty,
      cijena: price,
      iznos: amount
    });
  }

  const orderedCategoryLabels = [...orderedCategoryIds];
  if (totalsByCategory.has(uncategorizedId)) {
    orderedCategoryLabels.push(uncategorizedId);
  }

  const totalAmount = toMoney(
    Array.from(totalsByCategory.values()).reduce((acc, value) => acc + value, 0)
  );

  const recapRows = orderedCategoryLabels.map((categoryId) => {
    const amount = toMoney(totalsByCategory.get(categoryId) ?? 0);
    return {
      kategorija:
        categoryId === uncategorizedId
          ? "Nedefinirana kategorija"
          : categoryLabelById.get(categoryId) ?? "Kategorija",
      iznos_eur: amount,
      udio_posto: totalAmount > 0 ? Number(((amount / totalAmount) * 100).toFixed(2)) : 0
    };
  });

  const metaRows = [
    {
      situacija: certificate.name,
      projekt: (certificate.projects as { name?: string } | null)?.name ?? "-",
      period_od: formatDate(certificate.period_from),
      period_do: formatDate(certificate.period_to),
      datum_exporta: formatDate(new Date()),
      ukupno_eur: totalAmount
    }
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(metaRows), "META");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(recapRows), "REKAPITULACIJA");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(detailRows), "STAVKE");

  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  const safeName = `situacija-rekap-${String(certificate.name ?? "dokument")
    .replace(/[^\w\d-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64) || "export"}.xlsx`;

  await Promise.all([
    logDownload({
      userId: auth.userId,
      endpoint: "/api/situations/[id]/recap-export",
      params: { id: certificateId }
    }),
    writeAuditLog({
      userId: auth.userId,
      entity: "progress_certificate",
      entityId: certificateId,
      action: "recap_export_xlsx",
      payload: { rows: recapRows.length, total: totalAmount }
    })
  ]);

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${safeName}"`
    }
  });
}
