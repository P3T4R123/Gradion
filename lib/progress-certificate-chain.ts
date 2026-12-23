import { setCollectedCentsInComments } from "@/lib/situations-collected";
import { sumSituationQuantityPriceCents } from "@/lib/situation-money";

type QuantityRow = {
  cost_sheet_item_id: string;
  executed_quantity: number | string | null;
};

type ValidatedSituationRow = {
  cost_sheet_item_id: string;
  executed_quantity: number;
  unit_price: number;
};

type EditableItem = {
  id: string;
  unit_price: number;
};

type PropagateProgressCertificateChainOptions = {
  supabase: any;
  certificateId: string;
  costSheetId: string;
  userId: string;
  collectedFallbackMode: boolean;
  currentRowsBeforeSave: QuantityRow[];
  validatedRows: ValidatedSituationRow[];
  editableItems: EditableItem[];
};

function toQuantity(value: unknown) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, numeric);
}

function buildQuantityMap(rows: QuantityRow[] | ValidatedSituationRow[]) {
  const quantities = new Map<string, number>();
  for (const row of rows) {
    const itemId = String(row.cost_sheet_item_id ?? "").trim();
    if (!itemId) continue;
    quantities.set(itemId, toQuantity(row.executed_quantity));
  }
  return quantities;
}

function buildInsertRows(
  certificateId: string,
  itemIds: string[],
  quantitiesByItem: ReadonlyMap<string, number>,
  unitPriceByItem: ReadonlyMap<string, number>
) {
  const rows: Array<{
    certificate_id: string;
    cost_sheet_item_id: string;
    executed_quantity: number;
    unit_price: number;
  }> = [];

  for (const itemId of itemIds) {
    const executedQuantity = toQuantity(quantitiesByItem.get(itemId) ?? 0);
    if (executedQuantity <= 0) continue;

    rows.push({
      certificate_id: certificateId,
      cost_sheet_item_id: itemId,
      executed_quantity: executedQuantity,
      unit_price: toQuantity(unitPriceByItem.get(itemId) ?? 0)
    });
  }

  return rows;
}

function computeCertificateTotalCents(
  itemIds: string[],
  quantitiesByItem: ReadonlyMap<string, number>,
  unitPriceByItem: ReadonlyMap<string, number>
) {
  return sumSituationQuantityPriceCents(
    itemIds.map((itemId) => ({
      executed_quantity: toQuantity(quantitiesByItem.get(itemId) ?? 0),
      unit_price: toQuantity(unitPriceByItem.get(itemId) ?? 0)
    }))
  );
}

async function replaceCertificateItems(
  supabase: any,
  certificateId: string,
  rows: Array<{
    certificate_id: string;
    cost_sheet_item_id: string;
    executed_quantity: number;
    unit_price: number;
  }>
) {
  const { error: deleteError } = await supabase
    .from("progress_certificate_items")
    .delete()
    .eq("certificate_id", certificateId);

  if (deleteError) {
    throw new Error(deleteError.message);
  }

  if (rows.length === 0) return;

  const { error: insertError } = await supabase
    .from("progress_certificate_items")
    .insert(rows);

  if (insertError) {
    throw new Error(insertError.message);
  }
}

async function updateCollectedBase(
  supabase: any,
  certificateId: string,
  userId: string,
  collectedToDateCents: number,
  collectedFallbackMode: boolean
) {
  if (collectedFallbackMode) {
    await setCollectedCentsInComments(supabase, certificateId, userId, collectedToDateCents);
    return;
  }

  const { error } = await supabase
    .from("progress_certificates")
    .update({ collected_to_date_cents: collectedToDateCents })
    .eq("id", certificateId);

  if (error) {
    throw new Error(error.message);
  }
}

export async function propagateProgressCertificateChain({
  supabase,
  certificateId,
  costSheetId,
  userId,
  collectedFallbackMode,
  currentRowsBeforeSave,
  validatedRows,
  editableItems
}: PropagateProgressCertificateChainOptions) {
  const itemIds = editableItems.map((item) => item.id);
  if (itemIds.length === 0) {
    return { propagatedCertificates: 0 };
  }

  const unitPriceByItem = new Map<string, number>(
    editableItems.map((item) => [item.id, toQuantity(item.unit_price)])
  );

  const { data: certificates, error: certificatesError } = await supabase
    .from("progress_certificates")
    .select("id, created_at")
    .eq("cost_sheet_id", costSheetId)
    .order("created_at", { ascending: true });

  if (certificatesError) {
    throw new Error(certificatesError.message);
  }

  const certificateIndex = (certificates ?? []).findIndex(
    (entry: { id: string }) => entry.id === certificateId
  );

  if (certificateIndex < 0) {
    return { propagatedCertificates: 0 };
  }

  const laterCertificates = (certificates ?? []).slice(certificateIndex + 1);
  const laterCertificateIds = laterCertificates.map((entry: { id: string }) => entry.id);

  if (laterCertificateIds.length === 0) {
    return { propagatedCertificates: 0 };
  }

  const { data: laterItems, error: laterItemsError } = await supabase
    .from("progress_certificate_items")
    .select("certificate_id, cost_sheet_item_id, executed_quantity")
    .in("certificate_id", laterCertificateIds);

  if (laterItemsError) {
    throw new Error(laterItemsError.message);
  }

  const oldQuantitiesByCertificate = new Map<string, Map<string, number>>();
  for (const certificate of laterCertificates) {
    oldQuantitiesByCertificate.set(certificate.id, new Map<string, number>());
  }

  for (const row of laterItems ?? []) {
    const certificateRows =
      oldQuantitiesByCertificate.get(String(row.certificate_id ?? "").trim()) ??
      new Map<string, number>();
    certificateRows.set(
      String(row.cost_sheet_item_id ?? "").trim(),
      toQuantity(row.executed_quantity)
    );
    oldQuantitiesByCertificate.set(String(row.certificate_id ?? "").trim(), certificateRows);
  }

  let previousOldQuantities = buildQuantityMap(currentRowsBeforeSave);
  let rebasedPreviousQuantities = buildQuantityMap(validatedRows);
  let propagatedCertificates = 0;

  for (const certificate of laterCertificates) {
    const currentOldQuantities =
      oldQuantitiesByCertificate.get(certificate.id) ?? new Map<string, number>();
    const rebasedCurrentQuantities = new Map<string, number>();

    for (const itemId of itemIds) {
      const previousOldQuantity = toQuantity(previousOldQuantities.get(itemId) ?? 0);
      const currentOldQuantity = toQuantity(currentOldQuantities.get(itemId) ?? 0);
      const rebasedPreviousQuantity = toQuantity(rebasedPreviousQuantities.get(itemId) ?? 0);
      const delta = currentOldQuantity - previousOldQuantity;
      const rebasedCurrentQuantity = Math.max(0, rebasedPreviousQuantity + delta);

      if (rebasedCurrentQuantity > 0) {
        rebasedCurrentQuantities.set(itemId, rebasedCurrentQuantity);
      }
    }

    await replaceCertificateItems(
      supabase,
      certificate.id,
      buildInsertRows(certificate.id, itemIds, rebasedCurrentQuantities, unitPriceByItem)
    );

    await updateCollectedBase(
      supabase,
      certificate.id,
      userId,
      computeCertificateTotalCents(itemIds, rebasedPreviousQuantities, unitPriceByItem),
      collectedFallbackMode
    );

    previousOldQuantities = currentOldQuantities;
    rebasedPreviousQuantities = rebasedCurrentQuantities;
    propagatedCertificates += 1;
  }

  return { propagatedCertificates };
}
