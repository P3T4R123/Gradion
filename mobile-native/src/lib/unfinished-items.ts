import type { Project, UnfinishedItem } from '../mobile/types';

type CostSheetRow = { id: string; project_id: string; name: string };
type CostSheetItemRow = {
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
type CertificateRow = { id: string; cost_sheet_id: string };
type CertificateItemRow = {
  certificate_id: string;
  cost_sheet_item_id: string;
  executed_quantity: number | string | null;
};

const STORAGE_VERSION = 1;

function storageKey(userId: string) {
  return `unfinished-items:v${STORAGE_VERSION}:${userId}`;
}

export function readDismissedUnfinishedItemIds(userId: string) {
  try {
    const stored = globalThis.localStorage.getItem(storageKey(userId));
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === 'string')
      : [];
  } catch {
    return [];
  }
}

export function writeDismissedUnfinishedItemIds(userId: string, itemIds: string[]) {
  try {
    globalThis.localStorage.setItem(storageKey(userId), JSON.stringify(itemIds));
  } catch {
    // Stavka se i dalje odmah skriva u trenutnoj sesiji.
  }
}

export function clearDismissedUnfinishedItemIds(userId: string) {
  try {
    globalThis.localStorage.removeItem(storageKey(userId));
  } catch {
    // Local state is still restored in the current session.
  }
}

function itemType(value: string | null) {
  return value === 'category' || value === 'section' || value === 'subitem' ? value : 'item';
}

export function buildMobileUnfinishedItems(input: {
  projects: Project[];
  sheets: CostSheetRow[];
  items: CostSheetItemRow[];
  certificates: CertificateRow[];
  certificateItems: CertificateItemRow[];
}): UnfinishedItem[] {
  const projectNameById = new Map(input.projects.map((project) => [project.id, project.name]));
  const sheetById = new Map(input.sheets.map((sheet) => [sheet.id, sheet]));
  const certificateIds = new Set(input.certificates.map((certificate) => certificate.id));
  const executedByItem = new Map<string, number>();

  for (const row of input.certificateItems) {
    if (!certificateIds.has(row.certificate_id)) continue;
    const previous = executedByItem.get(row.cost_sheet_item_id) ?? 0;
    executedByItem.set(row.cost_sheet_item_id, previous + Number(row.executed_quantity ?? 0));
  }

  const parentIds = new Set(
    input.items
      .filter((item) => itemType(item.item_type) === 'subitem' && item.parent_item_id)
      .map((item) => item.parent_item_id as string),
  );

  const rows = input.items.flatMap((item) => {
    const type = itemType(item.item_type);
    const isLeaf = type === 'subitem' || (type === 'item' && !parentIds.has(item.id));
    const planned = Number(item.quantity ?? 0);
    const remaining = Math.max(0, planned - (executedByItem.get(item.id) ?? 0));
    const sheet = sheetById.get(item.cost_sheet_id);
    if (!isLeaf || remaining <= 0 || !sheet || !projectNameById.has(sheet.project_id)) return [];

    const subLabel = String(item.sub_label ?? '').trim();
    const code = String(item.code ?? '').trim();
    return [{
      id: item.id,
      project_id: sheet.project_id,
      project_name: projectNameById.get(sheet.project_id) ?? 'Projekt',
      sheet_name: sheet.name || "Bill of quantities",
      display_code: subLabel ? `${subLabel.toUpperCase()})` : code || '-',
      description: String(item.description ?? '').trim() || "Item",
      unit: String(item.unit ?? '-').trim() || '-',
      remaining_quantity: remaining,
      remaining_amount: remaining * Number(item.unit_price ?? 0),
      position: Number(item.position ?? 0),
    }];
  });

  rows.sort((a, b) => {
    const projectCompare = a.project_name.localeCompare(b.project_name);
    if (projectCompare !== 0) return projectCompare;
    const sheetCompare = a.sheet_name.localeCompare(b.sheet_name);
    return sheetCompare !== 0 ? sheetCompare : a.position - b.position;
  });

  return rows.map(({ position: _position, ...item }) => item);
}
