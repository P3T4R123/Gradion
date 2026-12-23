type ItemType = "category" | "section" | "item" | "subitem";

export type ProgressSheet = {
  id: string;
  name: string;
  project_id: string;
  project_name: string;
};

export type ProgressItem = {
  id: string;
  cost_sheet_id: string;
  position: number | string | null;
  item_type: string | null;
  parent_item_id: string | null;
  code: string | null;
  sub_label: string | null;
  description: string | null;
  unit: string | null;
  quantity: number | string | null;
  unit_price: number | string | null;
};

export type ProgressCertificate = {
  id: string;
  cost_sheet_id: string;
};

export type ProgressCertificateItem = {
  certificate_id: string;
  cost_sheet_item_id: string;
  executed_quantity: number | string | null;
};

export type UnfinishedLeafRow = {
  id: string;
  sheetId: string;
  sheetName: string;
  projectId: string;
  projectName: string;
  position: number;
  displayCode: string;
  parentItemId: string | null;
  parentDisplayCode: string | null;
  parentDescription: string | null;
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  categoryKey: string;
  categoryLabel: string;
  categorySummaryLabel: string;
  categoryOrder: number;
};

function normalizeItemType(value: string | null): ItemType {
  if (value === "category" || value === "section" || value === "subitem") {
    return value;
  }
  return "item";
}

function categoryPrefix(code: string, fallbackOrder: number) {
  const cleaned = String(code ?? "").trim();
  if (!cleaned) return `${fallbackOrder}.`;
  return cleaned.endsWith(".") ? cleaned : `${cleaned}.`;
}

export function buildUnfinishedCostSheetRows(input: {
  sheets: ProgressSheet[];
  items: ProgressItem[];
  certificates: ProgressCertificate[];
  certificateItems: ProgressCertificateItem[];
}) {
  const sheetById = new Map(
    input.sheets.map((sheet) => [
      sheet.id,
      {
        id: sheet.id,
        name: sheet.name,
        project_id: sheet.project_id,
        project_name: sheet.project_name
      }
    ])
  );

  const certificateToSheet = new Map<string, string>();
  for (const row of input.certificates) {
    certificateToSheet.set(row.id, row.cost_sheet_id);
  }

  const executedByItem = new Map<string, number>();
  for (const row of input.certificateItems) {
    const mappedSheetId = certificateToSheet.get(row.certificate_id);
    if (!mappedSheetId) continue;
    const previous = executedByItem.get(row.cost_sheet_item_id) ?? 0;
    executedByItem.set(row.cost_sheet_item_id, previous + Number(row.executed_quantity ?? 0));
  }

  const subitemParentIds = new Set(
    input.items
      .filter((row) => normalizeItemType(row.item_type) === "subitem" && row.parent_item_id)
      .map((row) => row.parent_item_id as string)
  );

  const itemsBySheet = new Map<string, ProgressItem[]>();
  for (const item of input.items) {
    const list = itemsBySheet.get(item.cost_sheet_id) ?? [];
    list.push(item);
    itemsBySheet.set(item.cost_sheet_id, list);
  }

  const leafRows: UnfinishedLeafRow[] = [];

  for (const [sheetId, rawSheetItems] of itemsBySheet.entries()) {
    const sheet = sheetById.get(sheetId);
    if (!sheet) continue;

    const sheetItems = [...rawSheetItems].sort(
      (a, b) => Number(a.position ?? 0) - Number(b.position ?? 0)
    );
    const itemById = new Map(sheetItems.map((row) => [row.id, row]));

    const ancestryByItemId = new Map<string, { categoryId: string | null; sectionId: string | null }>();
    const categoryInfoById = new Map<
      string,
      { label: string; summaryLabel: string; order: number }
    >();

    let currentCategoryId: string | null = null;
    let currentSectionId: string | null = null;
    let categoryOrder = 0;

    for (const row of sheetItems) {
      const level = normalizeItemType(row.item_type);
      let categoryId: string | null = currentCategoryId;
      let sectionId: string | null = currentSectionId;

      if (level === "category") {
        categoryOrder += 1;
        currentCategoryId = row.id;
        currentSectionId = null;
        categoryId = row.id;
        sectionId = null;
        categoryInfoById.set(row.id, {
          label: String(row.description ?? "").trim() || "Kategorija",
          summaryLabel: `${categoryPrefix(String(row.code ?? ""), categoryOrder)} ${String(
            row.description ?? "Kategorija"
          )
            .trim()
            .toUpperCase()} UKUPNO:`,
          order: categoryOrder
        });
      } else if (level === "section") {
        currentSectionId = row.id;
        categoryId = currentCategoryId ?? row.id;
        sectionId = row.id;
        if (!currentCategoryId) {
          categoryOrder += 1;
          categoryInfoById.set(row.id, {
            label: String(row.description ?? "").trim() || "Kategorija",
            summaryLabel: `${categoryPrefix(String(row.code ?? ""), categoryOrder)} ${String(
              row.description ?? "Kategorija"
            )
              .trim()
              .toUpperCase()} UKUPNO:`,
            order: categoryOrder
          });
        }
      } else if (level === "subitem" && row.parent_item_id) {
        const parent = ancestryByItemId.get(row.parent_item_id);
        categoryId = parent?.categoryId ?? currentCategoryId ?? currentSectionId;
        sectionId = parent?.sectionId ?? currentSectionId;
      } else {
        categoryId = currentCategoryId ?? currentSectionId;
        sectionId = currentSectionId;
      }

      ancestryByItemId.set(row.id, { categoryId, sectionId });
    }

    for (const item of sheetItems) {
      const itemType = normalizeItemType(item.item_type);
      const isParentWithSubitems = itemType === "item" && subitemParentIds.has(item.id);
      const isLeafRow =
        itemType === "subitem" || (itemType === "item" && !isParentWithSubitems);
      if (!isLeafRow) continue;

      const planned = Number(item.quantity ?? 0);
      if (planned <= 0) continue;

      const executed = Number(executedByItem.get(item.id) ?? 0);
      if (executed >= planned) continue;

      const remaining = Math.max(0, planned - executed);
      const unitPrice = Number(item.unit_price ?? 0);
      const ancestry = ancestryByItemId.get(item.id);
      const categoryId = ancestry?.categoryId;
      const categoryInfo = categoryId ? categoryInfoById.get(categoryId) : null;
      const categoryKey = `${sheet.id}:${categoryId ?? "__uncategorized__"}`;
      const codeRaw = String(item.code ?? "").trim();
      const subLabel = String(item.sub_label ?? "").trim();
      const parentItem =
        itemType === "subitem" && item.parent_item_id ? itemById.get(item.parent_item_id) : null;
      const itemDescription = String(item.description ?? "").trim() || "Stavka";
      const parentDisplayCode = parentItem
        ? String(parentItem.code ?? "").trim() || null
        : null;
      const parentDescription = parentItem
        ? String(parentItem.description ?? "").trim() || "Stavka"
        : null;

      leafRows.push({
        id: item.id,
        sheetId: sheet.id,
        sheetName: sheet.name,
        projectId: sheet.project_id,
        projectName: sheet.project_name,
        position: Number(item.position ?? 0),
        displayCode: subLabel ? `${subLabel.toUpperCase()})` : codeRaw || "-",
        parentItemId: parentItem?.id ?? null,
        parentDisplayCode,
        parentDescription,
        description: itemDescription,
        unit: String(item.unit ?? "-"),
        quantity: remaining,
        unitPrice,
        lineTotal: remaining * unitPrice,
        categoryKey,
        categoryLabel: categoryInfo?.label ?? "Ostalo",
        categorySummaryLabel: categoryInfo?.summaryLabel ?? "OSTALO UKUPNO:",
        categoryOrder: categoryInfo?.order ?? 999
      });
    }
  }

  leafRows.sort((a, b) => {
    const sheetCompare = a.sheetName.localeCompare(b.sheetName);
    if (sheetCompare !== 0) return sheetCompare;
    const categoryCompare = a.categoryOrder - b.categoryOrder;
    if (categoryCompare !== 0) return categoryCompare;
    return a.position - b.position;
  });

  const totalRemainingQty = leafRows.reduce((acc, row) => acc + row.quantity, 0);
  const totalRemainingAmount = leafRows.reduce((acc, row) => acc + row.lineTotal, 0);
  const sheetCount = new Set(leafRows.map((row) => row.sheetId)).size;

  return {
    rows: leafRows,
    totalRemainingQty,
    totalRemainingAmount,
    sheetCount
  };
}
