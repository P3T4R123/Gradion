type SheetItem = {
  id: string;
  position: number;
  item_type: string;
  parent_item_id: string | null;
  code: string | null;
  description: string | null;
};

type CertificateItem = {
  cost_sheet_item_id: string;
  line_total: number | null;
};

export type InvoiceLine = { description: string; amountCents: number };

/** Use the same category ancestry as the situation recap, then allocate the invoiced net exactly. */
export function invoiceLinesFromRecap(
  sheetItems: SheetItem[],
  certificateItems: CertificateItem[],
  invoiceNetCents: number,
  fallbackDescription: string
): InvoiceLine[] {
  const categoryByItem = new Map<string, string | null>();
  const labelByCategory = new Map<string, string>();
  const orderedCategories: string[] = [];
  let currentCategory: string | null = null;

  for (const item of [...sheetItems].sort((a, b) => a.position - b.position)) {
    if (item.item_type === "category") {
      currentCategory = item.id;
      categoryByItem.set(item.id, item.id);
      labelByCategory.set(item.id, `${item.code ? `${item.code}` : ""}${item.description || "Grupa radova"}`.trim());
      orderedCategories.push(item.id);
    } else if (item.item_type === "subitem" && item.parent_item_id) {
      categoryByItem.set(item.id, categoryByItem.get(item.parent_item_id) ?? currentCategory);
    } else {
      categoryByItem.set(item.id, currentCategory);
    }
  }

  const ungrouped = "__ungrouped__";
  const totals = new Map<string, number>();
  for (const item of certificateItems) {
    const amountCents = Math.round(Number(item.line_total ?? 0) * 100);
    if (!Number.isFinite(amountCents) || amountCents <= 0) continue;
    const category = categoryByItem.get(item.cost_sheet_item_id) ?? ungrouped;
    totals.set(category, (totals.get(category) ?? 0) + amountCents);
  }

  const groups = [...orderedCategories, ungrouped]
    .filter((id) => (totals.get(id) ?? 0) > 0)
    .map((id) => ({ id, sourceCents: totals.get(id) ?? 0 }));
  const sourceTotal = groups.reduce((sum, group) => sum + group.sourceCents, 0);
  if (!sourceTotal || !groups.length) {
    return [{ description: fallbackDescription || "Construction works according to the progress certificate", amountCents: invoiceNetCents }];
  }

  let remaining = invoiceNetCents;
  return groups.map((group, index) => {
    const amountCents = index === groups.length - 1
      ? remaining
      : Math.min(remaining, Math.round(invoiceNetCents * group.sourceCents / sourceTotal));
    remaining -= amountCents;
    return {
      description: group.id === ungrouped
        ? "Other work from the summary"
        : labelByCategory.get(group.id) ?? "Grupa radova",
      amountCents
    };
  }).filter((line) => line.amountCents > 0);
}
