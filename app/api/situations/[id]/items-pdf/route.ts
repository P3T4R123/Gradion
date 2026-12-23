import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildPdfBuffer } from "@/lib/pdf";
import { checkApiRateLimit, logDownload } from "@/lib/api-guard";
import { getPublicAppSettings } from "@/lib/app-settings";
import { writeAuditLog } from "@/lib/audit";
import {
  situationDeltaLineCents
} from "@/lib/situation-money";
import { projectIdUsesReverseCharge, vatLabelForProjectId, vatRateForProjectId } from "@/lib/tax";
import { formatDate } from "@/lib/utils/date";
import { formatAmount, formatMoney } from "@/lib/utils/money";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ItemType = "category" | "section" | "item" | "subitem";

function toItemType(value: string | null): ItemType {
  if (value === "category" || value === "section" || value === "subitem") return value;
  return "item";
}

function toAsciiText(value: string | null | undefined) {
  const source = String(value ?? "");
  return source
    .replace(/Đ/g, "D")
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function roundQuantity(value: number) {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

async function authAdmin() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) return { supabase, user: null, isAdmin: false };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  return {
    supabase,
    user,
    isAdmin: profile?.role === "admin" || profile?.role === "voditelj"
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const settings = await getPublicAppSettings();
  const { supabase, user, isAdmin } = await authAdmin();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const allowed = await checkApiRateLimit({
    userId: user.id,
    endpoint: "situation_items_pdf",
    maxRequests: 20,
    windowSeconds: 60
  });
  if (!allowed.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const params = await Promise.resolve((await context.params));
  const id = params?.id;
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  const [{ data: certificate, error: certificateError }, { data: allSheetItems, error: allSheetItemsError }] =
    await Promise.all([
      supabase
        .from("progress_certificates")
        .select("id, name, created_at, period_from, period_to, project_id, cost_sheet_id, projects(name), cost_sheets(name)")
        .eq("id", id)
        .single(),
      supabase
        .from("cost_sheet_items")
        .select("id, position, item_type, parent_item_id, code, sub_label, description, unit, unit_price")
        .eq("cost_sheet_id", (
          await supabase
            .from("progress_certificates")
            .select("cost_sheet_id")
            .eq("id", id)
            .single()
        ).data?.cost_sheet_id ?? "")
        .is("deleted_at", null)
        .order("position", { ascending: true })
    ]);

  if (certificateError) {
    return NextResponse.json({ error: certificateError.message }, { status: 500 });
  }
  if (!certificate) {
    return NextResponse.json({ error: "No progress certificate found" }, { status: 404 });
  }
  if (allSheetItemsError) {
    return NextResponse.json({ error: allSheetItemsError.message }, { status: 500 });
  }

  const { data: items, error: itemsError } = await supabase
    .from("progress_certificate_items")
    .select("cost_sheet_item_id, executed_quantity, unit_price, line_total, cost_sheet_items(description, code, unit, sub_label)")
    .eq("certificate_id", id)
    .order("created_at", { ascending: true });

  if (itemsError) {
    return NextResponse.json({ error: itemsError.message }, { status: 500 });
  }

  const { data: certificateChain, error: previousCertificateError } = await supabase
    .from("progress_certificates")
    .select("id, created_at")
    .eq("project_id", certificate.project_id)
    .eq("cost_sheet_id", certificate.cost_sheet_id)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (previousCertificateError) {
    return NextResponse.json({ error: previousCertificateError.message }, { status: 500 });
  }

  const currentCertificateIndex = (certificateChain ?? []).findIndex(
    (entry) => entry.id === certificate.id
  );
  const previousCertificate =
    currentCertificateIndex > 0 ? certificateChain?.[currentCertificateIndex - 1] : null;

  let previousItems: Array<{
    cost_sheet_item_id: string;
    executed_quantity: number | string | null;
  }> = [];
  if (previousCertificate?.id) {
    const { data, error } = await supabase
      .from("progress_certificate_items")
      .select("cost_sheet_item_id, executed_quantity")
      .eq("certificate_id", previousCertificate.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    previousItems = data ?? [];
  }

  const year = new Date(certificate.created_at).getFullYear();
  const yearStart = `${year}-01-01`;
  const { count } = await supabase
    .from("progress_certificates")
    .select("id", { count: "exact", head: true })
    .gte("created_at", yearStart)
    .lte("created_at", certificate.created_at);

  const number = `SIT-${year}-${String(count ?? 1).padStart(4, "0")}`;

  const categoryIdByItemId = new Map<string, string | null>();
  const categoryLabelById = new Map<string, string>();
  const orderedCategoryIds: string[] = [];
  const itemMetaById = new Map<
    string,
    { position: number; code: string; description: string; unit: string; parent_item_id: string | null }
  >();
  const childIdsByParentId = new Map<string, string[]>();
  let currentCategoryId: string | null = null;

  for (const row of allSheetItems ?? []) {
    const itemType = toItemType(row.item_type);
    itemMetaById.set(row.id, {
      position: Number(row.position ?? 0),
      code: String(row.code ?? ""),
      description: String(row.description ?? ""),
      unit: String(row.unit ?? "-"),
      parent_item_id: row.parent_item_id ?? null
    });
    if (row.parent_item_id) {
      const childIds = childIdsByParentId.get(row.parent_item_id) ?? [];
      childIds.push(row.id);
      childIdsByParentId.set(row.parent_item_id, childIds);
    }

    if (itemType === "category") {
      currentCategoryId = row.id;
      categoryIdByItemId.set(row.id, row.id);
      const categoryCodePrefix = row.code ? `${row.code}` : "";
      categoryLabelById.set(
        row.id,
        `${categoryCodePrefix}${row.description ?? "Category"}`.trim()
      );
      orderedCategoryIds.push(row.id);
      continue;
    }

    if (itemType === "subitem" && row.parent_item_id) {
      categoryIdByItemId.set(
        row.id,
        categoryIdByItemId.get(row.parent_item_id) ?? currentCategoryId
      );
      continue;
    }

    categoryIdByItemId.set(row.id, currentCategoryId);
  }

  const uncategorizedId = "__uncategorized__";
  const recapByCategoryCents = new Map<string, number>();

  const currentByItemId = new Map<
    string,
    { executed_quantity: number; unit_price: number; line_total: number }
  >();
  for (const row of items ?? []) {
    currentByItemId.set(row.cost_sheet_item_id, {
      executed_quantity: Number(row.executed_quantity ?? 0),
      unit_price: Number(row.unit_price ?? 0),
      line_total: Number(row.line_total ?? 0)
    });
  }

  const previousByItemId = new Map(
    previousItems.map((row) => [
      row.cost_sheet_item_id,
      Number(row.executed_quantity ?? 0)
    ])
  );

  const situationQuantityForItem = (itemId: string) => {
    const currentQuantity = Number(currentByItemId.get(itemId)?.executed_quantity ?? 0);
    const previousQuantity = Number(previousByItemId.get(itemId) ?? 0);
    return roundQuantity(Math.max(0, currentQuantity - previousQuantity));
  };

  const hasCurrentExecutedQuantity = (itemId: string) => {
    return situationQuantityForItem(itemId) > 0;
  };

  const sortedItems = [...(allSheetItems ?? [])]
    .filter((row) => {
      const itemType = toItemType(row.item_type);
      if (itemType === "subitem") return hasCurrentExecutedQuantity(row.id);
      if (itemType !== "item") return false;
      const hasSubitems = childIdsByParentId.get(row.id)?.some((childId) => {
        const child = (allSheetItems ?? []).find((candidate) => candidate.id === childId);
        return child ? toItemType(child.item_type) === "subitem" : false;
      });
      return !hasSubitems && hasCurrentExecutedQuantity(row.id);
    })
    .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0));

  const itemRows = sortedItems.map((row, index) => {
    const meta = itemMetaById.get(row.id);
    const current = currentByItemId.get(row.id);

    const codeRaw = String(row.code ?? meta?.code ?? "").trim();
    const subLabelRaw = String(row.sub_label ?? "").trim();
    const isSubitem = subLabelRaw.length > 0;
    const rb = isSubitem
      ? toAsciiText(subLabelRaw.toUpperCase())
      : toAsciiText(codeRaw || String(index + 1));
    const description = toAsciiText(row.description ?? meta?.description ?? "Item");
    const quantity = situationQuantityForItem(row.id);
    const unitPrice = Number(current?.unit_price ?? row.unit_price ?? 0);
    const currentQuantity = Number(current?.executed_quantity ?? 0);
    const previousQuantity = Number(previousByItemId.get(row.id) ?? 0);
    const lineTotalCents = situationDeltaLineCents(
      currentQuantity,
      previousQuantity,
      unitPrice
    );

    const categoryId = categoryIdByItemId.get(row.id) ?? uncategorizedId;
    recapByCategoryCents.set(
      categoryId,
      (recapByCategoryCents.get(categoryId) ?? 0) + lineTotalCents
    );

    return {
      itemId: row.id,
      categoryId,
      parentItemId: meta?.parent_item_id ?? null,
      parentDisplayCode:
        meta?.parent_item_id ? toAsciiText(itemMetaById.get(meta.parent_item_id)?.code ?? "") : "",
      parentDescription:
        meta?.parent_item_id
          ? toAsciiText(itemMetaById.get(meta.parent_item_id)?.description ?? "Item")
          : "",
      rb,
      description,
      unit: toAsciiText(row.unit ?? meta?.unit ?? "-") || "-",
      quantity,
      unitPrice,
      lineTotal: lineTotalCents / 100
    };
  });

  const recapOrder = orderedCategoryIds.filter((categoryId) =>
    recapByCategoryCents.has(categoryId)
  );
  if (recapByCategoryCents.has(uncategorizedId)) {
    recapOrder.push(uncategorizedId);
  }

  const rows: string[][] = [];
  const detailBoldRowIndexes: number[] = [];
  let lastParentItemId: string | null = null;
  for (let index = 0; index < itemRows.length; index += 1) {
    const row = itemRows[index];
    const nextRow = itemRows[index + 1];
    if (row.parentItemId && row.parentItemId !== lastParentItemId) {
      rows.push([
        row.parentDisplayCode || "-",
        row.parentDescription || "Item",
        "",
        "",
        "",
        ""
      ]);
      lastParentItemId = row.parentItemId;
    }
    if (!row.parentItemId) {
      lastParentItemId = null;
    }

    rows.push([
      row.rb,
      row.description,
      row.unit,
      formatAmount(row.quantity, {
        format: settings.amount_format,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }),
      formatAmount(row.unitPrice, {
        format: settings.amount_format,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }),
      formatMoney(row.lineTotal, {
        format: settings.amount_format,
        currency: settings.default_currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })
    ]);

    if (!nextRow || nextRow.categoryId !== row.categoryId) {
      const categoryLabelRaw =
        row.categoryId === uncategorizedId
          ? "Undefined category"
          : categoryLabelById.get(row.categoryId) ?? "Category";
      rows.push([
        "",
        ` ${toAsciiText(categoryLabelRaw).toUpperCase()} TOTAL:`,
        "",
        "",
        "",
        formatMoney((recapByCategoryCents.get(row.categoryId) ?? 0) / 100, {
          format: settings.amount_format,
          currency: settings.default_currency,
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        })
      ]);
      detailBoldRowIndexes.push(rows.length - 1);
    }
  }

  const recapRows = recapOrder.map((categoryId) => {
    const amount = (recapByCategoryCents.get(categoryId) ?? 0) / 100;
    const labelRaw =
      categoryId === uncategorizedId
        ? "Undefined category"
        : categoryLabelById.get(categoryId) ?? "Category";
    return [
      ` ${toAsciiText(labelRaw).toUpperCase()} TOTAL:`,
      formatMoney(amount, {
        format: settings.amount_format,
        currency: settings.default_currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })
    ];
  });

  const recapNetCents = recapOrder.reduce(
    (acc, categoryId) =>
      acc + (recapByCategoryCents.get(categoryId) ?? 0),
    0
  );
  const recapNet = recapNetCents / 100;
  const reverseCharge = projectIdUsesReverseCharge(certificate.project_id, settings);
  const vatRate = vatRateForProjectId(certificate.project_id, settings);
  const vatLabel = vatLabelForProjectId(certificate.project_id, settings);
  const pdv = recapNet * vatRate;
  const grandTotal = recapNet + pdv;
  const rangeLabel = recapOrder.length > 0 ? `1-${recapOrder.length}` : "1-0";
  const finalRecapRows = [
    ...(recapRows.length > 0
      ? recapRows
      : [[
          "NO CATEGORIES TOTAL:",
          formatMoney(0, {
            format: settings.amount_format,
            currency: settings.default_currency,
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
          })
        ]]),
    ["", ""],
    [
      `TOTAL ${rangeLabel} :`,
      formatMoney(recapNet, {
        format: settings.amount_format,
        currency: settings.default_currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })
    ],
    [
      `${vatLabel}:`,
      formatMoney(pdv, {
        format: settings.amount_format,
        currency: settings.default_currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })
    ],
    [
      "SVEUKUPNO:",
      formatMoney(grandTotal, {
        format: settings.amount_format,
        currency: settings.default_currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })
    ]
  ];

  const recapBoldRowIndexes = finalRecapRows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => String(row[0] ?? "").includes("UKUPNO") || String(row[0] ?? "").includes("PDV") || String(row[0] ?? "").includes("SVEUKUPNO"))
    .map(({ index }) => index);

  const pdf = await buildPdfBuffer({
    title: toAsciiText(`List of items ${number}`),
    subtitle: toAsciiText(
      ` ${certificate.name} | Project: ${(certificate.projects as { name?: string } | null)?.name ?? "-"}`
    ),
    lines: [
      { label: "Number", value: toAsciiText(number) },
      {
        label: "Bill of quantities",
        value: toAsciiText((certificate.cost_sheets as { name?: string } | null)?.name ?? "-")
      },
      {
        label: "Period",
        value: toAsciiText(`${formatDate(certificate.period_from)} - ${formatDate(certificate.period_to)}`)
      },
      ...(reverseCharge
        ? [
            {
              label: "Tax",
              value: "Transfer of tax liability - VAT is not calculated"
            }
          ]
        : [])
    ],
    table: {
      title: "REKAPITULACIJA",
      headers: ["ITEM", "AMOUNT"],
      rows: finalRecapRows,
      columnWidths: [5, 2],
      aligns: ["left", "right"],
      boldRowIndexes: recapBoldRowIndexes
    },
    extraTables: [
      {
        title: "LIST OF ITEMS",
        headers: ["R.b.", "Description", "JM", "Amount", "Price", "Amount"],
        rows:
          rows.length > 0
            ? rows
            : [[
                "-",
                "There are no items",
                "-",
                formatAmount(0, {
                  format: settings.amount_format,
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2
                }),
                formatAmount(0, {
                  format: settings.amount_format,
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2
                }),
                formatMoney(0, {
                  format: settings.amount_format,
                  currency: settings.default_currency,
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2
                })
              ]],
        columnWidths: [1.2, 5.6, 1.1, 1.6, 1.6, 1.8],
        aligns: ["left", "left", "left", "right", "right", "right"],
        boldRowIndexes: detailBoldRowIndexes
      }
    ],
    footerNote: toAsciiText(`Document ${number} | Generated by ${formatDate(new Date())}`)
  });

  await Promise.all([
    logDownload({
      userId: user.id,
      endpoint: "/api/situations/[id]/items-pdf",
      params: { id }
    }),
    writeAuditLog({
      userId: user.id,
      entity: "progress_certificate",
      entityId: id,
      action: "items_pdf_export",
      payload: { number }
    })
  ]);

  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline filename=" ${number}-list-items.pdf"`,
      "Cache-Control": "private, no-store, max-age=0",
      "Pragma": "no-cache",
      "Expires": "0"
    }
  });
}
