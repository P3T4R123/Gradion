"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { useMoneyFormat } from "@/components/money-format-provider";
import { ReviewSaveDialog } from "@/components/review-save-dialog";
import { StatusBadge } from "@/components/status-badge";
import { formatMoneyFromCents, type AmountFormat } from "@/lib/utils/money";
import { useKeyboardGridNavigation } from "@/lib/utils/use-keyboard-grid";

type ItemType = "category" | "section" | "item" | "subitem";

type CostSheetItem = {
  id: string;
  position: number;
  item_type: ItemType;
  parent_item_id: string | null;
  sub_label: string | null;
  code: string | null;
  description: string;
  unit: string;
  quantity: number;
  unit_price: number;
};

type ItemDraft = {
  id: string;
  position: number;
  item_type: ItemType;
  parent_item_id: string | null;
  sub_label: string | null;
  code: string;
  description: string;
  unit: string;
  quantity: string;
  unit_price: string;
};

type Props = {
  costSheetId: string;
  initialName: string;
  initialStatus: "draft" | "final";
  initialNotes: string | null;
  projectName: string;
  initialItems: CostSheetItem[];
};

type ColumnKey =
  | "position"
  | "code"
  | "description"
  | "unit"
  | "quantity"
  | "unit_price"
  | "total"
  | "actions";

type ColumnLayoutState = Record<ColumnKey, { visible: boolean; width: number }>;

const COLUMN_LAYOUT_STORAGE_KEY = "gbm.cost-sheet-editor.column-layout.v1";

const COLUMN_DEFS: Array<{
  key: ColumnKey;
  label: string;
  minWidth: number;
  maxWidth: number;
  defaultWidth: number;
}> = [
  { key: "position", label: "Red.", minWidth: 72, maxWidth: 160, defaultWidth: 84 },
  { key: "code", label: "Sifra", minWidth: 110, maxWidth: 260, defaultWidth: 132 },
  { key: "description", label: "Opis", minWidth: 260, maxWidth: 980, defaultWidth: 540 },
  { key: "unit", label: "JM", minWidth: 84, maxWidth: 180, defaultWidth: 96 },
  { key: "quantity", label: "Kolicina", minWidth: 110, maxWidth: 260, defaultWidth: 132 },
  { key: "unit_price", label: "Cijena/jm", minWidth: 120, maxWidth: 280, defaultWidth: 142 },
  { key: "total", label: "Ukupno", minWidth: 130, maxWidth: 300, defaultWidth: 152 },
  { key: "actions", label: "Akcije", minWidth: 220, maxWidth: 540, defaultWidth: 304 }
];

const UNIT_SUGGESTIONS = ["kom", "m", "m2", "m3", "kg", "sat", "dan", "paušal"];

const DESCRIPTION_SUGGESTIONS = [
  "Pripremni radovi",
  "Demontaža i odvoz",
  "Zemljani radovi",
  "Betonski i armiranobetonski radovi",
  "Zidarski radovi",
  "Tesarski i krovopokrivački radovi",
  "Izolaterski radovi",
  "Elektroinstalacije",
  "Vodovod i odvodnja",
  "Završni obrtnički radovi"
];

function defaultColumnLayout(): ColumnLayoutState {
  return Object.fromEntries(
    COLUMN_DEFS.map((column) => [
      column.key,
      { visible: true, width: column.defaultWidth }
    ])
  ) as ColumnLayoutState;
}

function normalizeColumnLayout(raw: unknown): ColumnLayoutState {
  const defaults = defaultColumnLayout();
  if (!raw || typeof raw !== "object") return defaults;

  const next = { ...defaults };
  for (const column of COLUMN_DEFS) {
    const candidate = (raw as Record<string, unknown>)[column.key];
    if (!candidate || typeof candidate !== "object") continue;
    const visible =
      typeof (candidate as { visible?: unknown }).visible === "boolean"
        ? Boolean((candidate as { visible?: boolean }).visible)
        : defaults[column.key].visible;
    const widthRaw = Number((candidate as { width?: unknown }).width);
    const width = Number.isFinite(widthRaw)
      ? Math.max(column.minWidth, Math.min(column.maxWidth, widthRaw))
      : defaults[column.key].width;
    next[column.key] = { visible, width };
  }

  return next;
}

function parseNum(raw: string) {
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) ? value : 0;
}

function roundToCents(value: number) {
  return Math.round((value + Number.EPSILON) * 100);
}

function formatFromCents(cents: number, amountFormat: AmountFormat, currency: string) {
  return formatMoneyFromCents(cents, {
    format: amountFormat,
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function createId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  const part = () => Math.floor(Math.random() * 0xffff).toString(16).padStart(4, "0");
  return `${part()}${part()}-${part()}-4${part().slice(1)}-8${part().slice(1)}-${part()}${part()}${part()}`;
}

function normalizeCode(code: string) {
  return code.trim().replace(/\s+/g, "");
}

function splitCodeNumbers(code: string) {
  return normalizeCode(code)
    .replace(/\.$/, "")
    .split(".")
    .map((x) => Number(x))
    .filter((x) => Number.isFinite(x));
}

function nextSiblingCode(basePrefix: string, existingCodes: string[]) {
  const prefix = basePrefix.replace(/\.$/, "");
  const nextLevel = existingCodes
    .map((code) => normalizeCode(code).replace(/\.$/, ""))
    .filter((code) => code.startsWith(`${prefix}.`))
    .map((code) => code.split("."))
    .filter((parts) => parts.length === prefix.split(".").length + 1)
    .map((parts) => Number(parts[parts.length - 1]))
    .filter((n) => Number.isFinite(n));

  const max = nextLevel.length > 0 ? Math.max(...nextLevel) : 0;
  return `${prefix}.${max + 1}`;
}

function suggestCategoryCode(rows: ItemDraft[]) {
  const top = rows
    .filter((row) => row.item_type === "category")
    .map((row) => splitCodeNumbers(row.code)[0])
    .filter((n) => Number.isFinite(n)) as number[];
  const max = top.length > 0 ? Math.max(...top) : 0;
  return `${max + 1}.`;
}

function suggestSectionCode(rows: ItemDraft[]) {
  const topRows = rows.filter((row) => row.item_type !== "subitem").sort((a, b) => a.position - b.position);
  const lastCategory = [...topRows].reverse().find((row) => row.item_type === "category");
  const categoryBase = lastCategory ? normalizeCode(lastCategory.code).replace(/\.$/, "") : "1";
  const existing = rows.filter((row) => row.item_type === "section").map((row) => row.code);
  return nextSiblingCode(categoryBase, existing);
}

function suggestItemCode(rows: ItemDraft[]) {
  const topRows = rows.filter((row) => row.item_type !== "subitem").sort((a, b) => a.position - b.position);
  const lastTop = topRows[topRows.length - 1];

  if (!lastTop) return "1.1.1";

  if (lastTop.item_type === "section") {
    const base = normalizeCode(lastTop.code).replace(/\.$/, "");
    const existing = rows.filter((row) => row.item_type === "item").map((row) => row.code);
    return nextSiblingCode(base, existing);
  }

  if (lastTop.item_type === "category") {
    const base = normalizeCode(lastTop.code).replace(/\.$/, "");
    const existing = rows.filter((row) => row.item_type === "item").map((row) => row.code);
    return nextSiblingCode(base, existing);
  }

  const parts = splitCodeNumbers(lastTop.code);
  if (parts.length === 0) return "1.1.1";
  parts[parts.length - 1] = parts[parts.length - 1] + 1;
  return parts.join(".");
}

function toDraft(items: CostSheetItem[]) {
  return items.map((item) => ({
    id: item.id,
    position: item.position,
    item_type: item.item_type ?? "item",
    parent_item_id: item.parent_item_id ?? null,
    sub_label: item.sub_label ?? null,
    code: item.code ?? "",
    description: item.description ?? "",
    unit: item.unit ?? "",
    quantity: String(item.quantity ?? 0),
    unit_price: String(item.unit_price ?? 0)
  }));
}

function newRow(itemType: ItemType, code = "", parentId: string | null = null, subLabel: string | null = null): ItemDraft {
  return {
    id: createId(),
    position: 0,
    item_type: itemType,
    parent_item_id: parentId,
    sub_label: subLabel,
    code,
    description: "",
    unit: itemType === "category" || itemType === "section" ? "-" : "",
    quantity: "0",
    unit_price: "0"
  };
}

function cloneDraftRow(row: ItemDraft, patch?: Partial<ItemDraft>): ItemDraft {
  return {
    ...row,
    ...patch,
    id: createId()
  };
}

function draftLineTotalCents(row: ItemDraft) {
  return roundToCents(parseNum(row.quantity) * parseNum(row.unit_price));
}

function computeDraftSheetTotalCents(rows: ItemDraft[]) {
  const topRows = rows.filter((row) => row.item_type !== "subitem");
  return topRows.reduce((acc, row) => {
    if (row.item_type === "category" || row.item_type === "section") return acc;
    const subTotal = rows
      .filter((item) => item.item_type === "subitem" && item.parent_item_id === row.id)
      .reduce((sum, sub) => sum + draftLineTotalCents(sub), 0);
    const own = draftLineTotalCents(row);
    return acc + (subTotal > 0 ? subTotal : own);
  }, 0);
}

function nextSubLabel(existing: string[]) {
  const letters = "abcdefghijklmnopqrstuvwxyz";
  for (const letter of letters) {
    if (!existing.includes(letter)) return letter;
  }
  return "z";
}

function normalizePastedItemType(value: string) {
  if (value === "category" || value === "section" || value === "item" || value === "subitem") {
    return value;
  }
  return null;
}

function buildRowsFromPaste(input: string, existingRows: ItemDraft[]) {
  const lines = input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { rows: [] as ItemDraft[], skipped: 0 };
  }

  const working = [...existingRows];
  const added: ItemDraft[] = [];
  let skipped = 0;
  let lastParentItemId: string | null = null;

  for (const line of lines) {
    const cells = line.split("\t").map((cell) => cell.trim());
    if (cells.length < 4) {
      skipped += 1;
      continue;
    }

    const explicitType = normalizePastedItemType(String(cells[0] ?? "").toLowerCase());
    const raw: {
      itemType: ItemType;
      code: string;
      description: string;
      unit: string;
      quantity: string;
      unitPrice: string;
    } = explicitType
      ? {
          itemType: explicitType,
          code: cells[1] ?? "",
          description: cells[2] ?? "",
          unit: cells[3] ?? "",
          quantity: cells[4] ?? "0",
          unitPrice: cells[5] ?? "0"
        }
      : cells.length >= 5
      ? {
          itemType: "item" as ItemType,
          code: cells[0] ?? "",
          description: cells[1] ?? "",
          unit: cells[2] ?? "",
          quantity: cells[3] ?? "0",
          unitPrice: cells[4] ?? "0"
        }
      : {
          itemType: "item" as ItemType,
          code: "",
          description: cells[0] ?? "",
          unit: cells[1] ?? "",
          quantity: cells[2] ?? "0",
          unitPrice: cells[3] ?? "0"
        };

    if (!raw.description) {
      skipped += 1;
      continue;
    }

    if (raw.itemType === "subitem" && !lastParentItemId) {
      skipped += 1;
      continue;
    }

    const nextCode =
      raw.itemType === "category"
        ? raw.code || suggestCategoryCode(working)
        : raw.itemType === "section"
        ? raw.code || suggestSectionCode(working)
        : raw.itemType === "item"
        ? raw.code || suggestItemCode(working)
        : "";

    const nextRow = newRow(
      raw.itemType,
      nextCode,
      raw.itemType === "subitem" ? lastParentItemId : null,
      raw.itemType === "subitem"
        ? nextSubLabel(
            working
              .filter((row) => row.item_type === "subitem" && row.parent_item_id === lastParentItemId)
              .map((row) => row.sub_label ?? "")
          )
        : null
    );

    nextRow.description = raw.description;
    nextRow.unit = raw.itemType === "category" || raw.itemType === "section" ? "-" : raw.unit || "kom";
    nextRow.quantity = raw.itemType === "category" || raw.itemType === "section" ? "0" : raw.quantity || "0";
    nextRow.unit_price = raw.itemType === "category" || raw.itemType === "section" ? "0" : raw.unitPrice || "0";

    working.push(nextRow);
    added.push(nextRow);

    if (raw.itemType === "item") {
      lastParentItemId = nextRow.id;
    }
    if (raw.itemType === "category" || raw.itemType === "section") {
      lastParentItemId = null;
    }
  }

  return { rows: added, skipped };
}

export function CostSheetEditor({
  costSheetId,
  initialName,
  initialStatus,
  initialNotes,
  projectName,
  initialItems
}: Props) {
  const [name, setName] = useState(initialName);
  const [status, setStatus] = useState<"draft" | "final">(initialStatus);
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [items, setItems] = useState<ItemDraft[]>(
    initialItems.length > 0 ? toDraft(initialItems) : [newRow("item", "1.1.1")]
  );
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [externalLock, setExternalLock] = useState(false);
  const { amountFormat, currency } = useMoneyFormat();
  const lastSavedHashRef = useRef<string | null>(null);
  const mainTableRef = useRef<HTMLTableElement | null>(null);
  const itemsRef = useRef(items);
  const shortcutActionsRef = useRef({
    duplicatePreviousLine,
    insertTopRelative,
    insertSubRelative,
    removeRow
  });
  const [recentlyRemoved, setRecentlyRemoved] = useState<{
    rows: ItemDraft[];
    expiresAt: number;
  } | null>(null);
  const [undoStack, setUndoStack] = useState<ItemDraft[][]>([]);
  const [collapsedCategoryIds, setCollapsedCategoryIds] = useState<string[]>([]);
  const [collapsedSectionIds, setCollapsedSectionIds] = useState<string[]>([]);
  const [layoutEditMode, setLayoutEditMode] = useState(false);
  const [columnLayout, setColumnLayout] = useState<ColumnLayoutState>(() => defaultColumnLayout());
  const [pasteBuffer, setPasteBuffer] = useState("");
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);

  useKeyboardGridNavigation(mainTableRef, true);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(COLUMN_LAYOUT_STORAGE_KEY);
      if (!stored) return;
      setColumnLayout(normalizeColumnLayout(JSON.parse(stored)));
    } catch {
      setColumnLayout(defaultColumnLayout());
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(COLUMN_LAYOUT_STORAGE_KEY, JSON.stringify(columnLayout));
  }, [columnLayout]);

  const topRows = useMemo(
    () =>
      items.filter((item) => item.item_type !== "subitem"),
    [items]
  );

  const topRowMeta = useMemo(() => {
    const ordered = [...topRows].sort((a, b) => a.position - b.position);
    const metaById = new Map<string, { categoryId: string | null; sectionId: string | null }>();
    let currentCategoryId: string | null = null;
    let currentSectionId: string | null = null;

    for (const row of ordered) {
      if (row.item_type === "category") {
        currentCategoryId = row.id;
        currentSectionId = null;
        metaById.set(row.id, { categoryId: row.id, sectionId: null });
        continue;
      }
      if (row.item_type === "section") {
        currentSectionId = row.id;
        metaById.set(row.id, { categoryId: currentCategoryId ?? row.id, sectionId: row.id });
        continue;
      }
      metaById.set(row.id, { categoryId: currentCategoryId ?? currentSectionId, sectionId: currentSectionId });
    }

    return metaById;
  }, [topRows]);

  const categoryChildCountById = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of topRows) {
      const categoryId = topRowMeta.get(row.id)?.categoryId ?? null;
      if (!categoryId || row.id === categoryId) continue;
      map.set(categoryId, (map.get(categoryId) ?? 0) + 1);
    }
    return map;
  }, [topRows, topRowMeta]);

  const sectionChildCountById = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of topRows) {
      const sectionId = topRowMeta.get(row.id)?.sectionId ?? null;
      if (!sectionId || row.id === sectionId) continue;
      map.set(sectionId, (map.get(sectionId) ?? 0) + 1);
    }
    return map;
  }, [topRows, topRowMeta]);

  const collapsedCategorySet = useMemo(() => new Set(collapsedCategoryIds), [collapsedCategoryIds]);
  const collapsedSectionSet = useMemo(() => new Set(collapsedSectionIds), [collapsedSectionIds]);

  const visibleTopRows = useMemo(
    () =>
      topRows.filter((row) => {
        const meta = topRowMeta.get(row.id);
        if (!meta) return true;
        if (row.item_type === "category") return true;
        if (row.item_type === "section") {
          return !meta.categoryId || !collapsedCategorySet.has(meta.categoryId);
        }
        const hideByCategory = !!meta.categoryId && collapsedCategorySet.has(meta.categoryId);
        const hideBySection = !!meta.sectionId && collapsedSectionSet.has(meta.sectionId);
        return !hideByCategory && !hideBySection;
      }),
    [topRows, topRowMeta, collapsedCategorySet, collapsedSectionSet]
  );

  const recapRows = useMemo(() => {
    const ordered = [...topRows].sort((a, b) => a.position - b.position);
    const totals = new Map<string, { label: string; amountCents: number }>();

    for (const row of ordered) {
      if (row.item_type === "category") {
        const label = `${row.code ? `${row.code} ` : ""}${row.description || "Kategorija"}`.trim();
        totals.set(row.id, { label, amountCents: 0 });
        continue;
      }

      if (row.item_type !== "item") continue;

      const categoryId = topRowMeta.get(row.id)?.categoryId ?? "uncategorized";
      if (!totals.has(categoryId)) {
        const fallbackLabel = categoryId === "uncategorized" ? "Nekategorizirano" : "Kategorija";
        totals.set(categoryId, { label: fallbackLabel, amountCents: 0 });
      }
      const current = totals.get(categoryId);
      if (!current) continue;
      const subTotal = items
        .filter((item) => item.item_type === "subitem" && item.parent_item_id === row.id)
        .reduce((sum, sub) => sum + roundToCents(parseNum(sub.quantity) * parseNum(sub.unit_price)), 0);
      const ownTotal = roundToCents(parseNum(row.quantity) * parseNum(row.unit_price));
      const rowAmount = subTotal > 0 ? subTotal : ownTotal;
      totals.set(categoryId, {
        ...current,
        amountCents: current.amountCents + rowAmount
      });
    }

    return Array.from(totals.entries()).map(([id, value]) => ({
      id,
      label: value.label,
      amountCents: value.amountCents
    }));
  }, [topRows, topRowMeta, items]);

  const invalidLeafCount = useMemo(() => {
    return items.reduce((acc, row) => {
      if (row.item_type === "category" || row.item_type === "section") return acc;
      if (row.item_type === "item") {
        const hasSubRows = items.some(
          (item) => item.item_type === "subitem" && item.parent_item_id === row.id
        );
        if (hasSubRows) return acc;
      }
      const unitMissing = !row.unit.trim();
      const priceInvalid = parseNum(row.unit_price) <= 0;
      return unitMissing || priceInvalid ? acc + 1 : acc;
    }, 0);
  }, [items]);

  const visibleColumnCount = useMemo(
    () =>
      Math.max(
        1,
        COLUMN_DEFS.reduce((acc, column) => acc + (columnLayout[column.key].visible ? 1 : 0), 0)
      ),
    [columnLayout]
  );

  const visibleColumnKeys = useMemo(
    () => COLUMN_DEFS.filter((column) => columnLayout[column.key].visible).map((column) => column.key),
    [columnLayout]
  );

  const tableMinWidth = useMemo(
    () =>
      Math.max(
        980,
        COLUMN_DEFS.reduce(
          (acc, column) =>
            acc + (columnLayout[column.key].visible ? columnLayout[column.key].width : 0),
          0
        )
      ),
    [columnLayout]
  );

  function isColumnVisible(key: ColumnKey) {
    return columnLayout[key].visible;
  }

  function getColumnStyle(key: ColumnKey): CSSProperties {
    return {
      width: `${columnLayout[key].width}px`,
      minWidth: `${columnLayout[key].width}px`
    };
  }

  function updateColumnVisibility(key: ColumnKey, visible: boolean) {
    setColumnLayout((prev) => {
      const next = { ...prev, [key]: { ...prev[key], visible } };
      const visibleCount = COLUMN_DEFS.reduce(
        (acc, column) => acc + (next[column.key].visible ? 1 : 0),
        0
      );
      if (visibleCount === 0) {
        next.description = { ...next.description, visible: true };
      }
      return next;
    });
  }

  function updateColumnWidth(key: ColumnKey, width: number) {
    const definition = COLUMN_DEFS.find((column) => column.key === key);
    if (!definition) return;
    setColumnLayout((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        width: Math.max(definition.minWidth, Math.min(definition.maxWidth, width))
      }
    }));
  }

  function resetColumnLayout() {
    setColumnLayout(defaultColumnLayout());
  }

  function invalidInputClass(invalid: boolean) {
    return invalid ? "border-red-400 bg-red-50 focus:border-red-500 focus:ring-red-100" : "";
  }

  function childrenOf(parentId: string) {
    return items
      .filter((item) => item.item_type === "subitem" && item.parent_item_id === parentId);
  }

  function lineTotalCents(row: ItemDraft) {
    return roundToCents(parseNum(row.quantity) * parseNum(row.unit_price));
  }

  function rowTotalCents(row: ItemDraft) {
    const children = childrenOf(row.id);
    if (children.length === 0) return lineTotalCents(row);
    return children.reduce((acc, child) => acc + lineTotalCents(child), 0);
  }

  const sheetTotalCents = useMemo(() => {
    return topRows.reduce((acc, row) => {
      if (row.item_type === "category" || row.item_type === "section") return acc;
      const subTotal = items
        .filter((item) => item.item_type === "subitem" && item.parent_item_id === row.id)
        .reduce((sum, sub) => sum + lineTotalCents(sub), 0);
      const own = lineTotalCents(row);
      return acc + (subTotal > 0 ? subTotal : own);
    }, 0);
  }, [topRows, items]);
  const reviewItems = useMemo(() => {
    const initialRows = toDraft(initialItems);
    const initialById = new Map(initialRows.map((row) => [row.id, row]));
    const currentById = new Map(items.map((row) => [row.id, row]));
    let addedRows = 0;
    let removedRows = 0;
    let changedRows = 0;

    for (const row of items) {
      const previous = initialById.get(row.id);
      if (!previous) {
        addedRows += 1;
        continue;
      }
      const changed =
        previous.item_type !== row.item_type ||
        previous.parent_item_id !== row.parent_item_id ||
        (previous.sub_label ?? "") !== (row.sub_label ?? "") ||
        previous.code.trim() !== row.code.trim() ||
        previous.description.trim() !== row.description.trim() ||
        previous.unit.trim() !== row.unit.trim() ||
        parseNum(previous.quantity) !== parseNum(row.quantity) ||
        parseNum(previous.unit_price) !== parseNum(row.unit_price);
      if (changed) {
        changedRows += 1;
      }
    }

    for (const row of initialRows) {
      if (!currentById.has(row.id)) {
        removedRows += 1;
      }
    }

    const initialTotalCents = computeDraftSheetTotalCents(initialRows);
    const deltaCents = sheetTotalCents - initialTotalCents;
    const notesChanged = (initialNotes ?? "").trim() !== notes.trim();

    return [
      {
        label: "Naziv",
        value: initialName.trim() === name.trim() ? "Bez promjene" : "Promijenjen",
        tone: initialName.trim() === name.trim() ? "neutral" : "good"
      },
      {
        label: "Status",
        value: initialStatus === status ? status : `${initialStatus} -> ${status}`,
        tone: initialStatus === status ? "neutral" : "warn"
      },
      {
        label: "Dodani redovi",
        value: String(addedRows),
        tone: addedRows > 0 ? "good" : "neutral"
      },
      {
        label: "Promijenjeni redovi",
        value: String(changedRows),
        tone: changedRows > 0 ? "warn" : "neutral"
      },
      {
        label: "Obrisani redovi",
        value: String(removedRows),
        tone: removedRows > 0 ? "warn" : "neutral"
      },
      {
        label: "Delta ukupno",
        value: formatFromCents(deltaCents, amountFormat, currency),
        tone: deltaCents === 0 ? "neutral" : deltaCents > 0 ? "warn" : "good"
      },
      {
        label: "Validacija",
        value: invalidLeafCount > 0 ? `${invalidLeafCount} stavki traži popravak` : "Bez blokirajućih grešaka",
        tone: invalidLeafCount > 0 ? "warn" : "good"
      },
      {
        label: "Bilješke",
        value: notesChanged ? "Promijenjene" : "Bez promjene",
        tone: notesChanged ? "good" : "neutral"
      }
    ] as Array<{ label: string; value: string; tone?: "neutral" | "warn" | "good" }>;
  }, [amountFormat, currency, initialItems, initialName, initialNotes, initialStatus, invalidLeafCount, items, name, notes, sheetTotalCents, status]);
  const isReadOnly = status === "final" || externalLock;

  function reindex(rows: ItemDraft[]) {
    const ordered: ItemDraft[] = [];
    let pos = 1;

    const top = rows.filter((row) => row.item_type !== "subitem");

    for (const parent of top) {
      ordered.push({ ...parent, position: pos++ });
      const subs = rows.filter((row) => row.item_type === "subitem" && row.parent_item_id === parent.id);
      for (const sub of subs) {
        ordered.push({ ...sub, position: pos++ });
      }
    }

    return ordered;
  }

  function snapshotRows(rows: ItemDraft[]) {
    return rows.map((row) => ({ ...row }));
  }

  function setReindexed(update: (prev: ItemDraft[]) => ItemDraft[]) {
    setHasUnsavedChanges(true);
    setItems((prev) => {
      setUndoStack((stack) => [...stack.slice(-29), snapshotRows(prev)]);
      return reindex(update(prev));
    });
  }

  function orderedTopRows(rows: ItemDraft[]) {
    return rows.filter((row) => row.item_type !== "subitem");
  }

  function orderedSubRows(rows: ItemDraft[], parentId: string) {
    return rows.filter((row) => row.item_type === "subitem" && row.parent_item_id === parentId);
  }

  function rebuildByTopOrder(topRowsOrdered: ItemDraft[], allRows: ItemDraft[]) {
    const next: ItemDraft[] = [];
    for (const parent of topRowsOrdered) {
      next.push(parent);
      next.push(...orderedSubRows(allRows, parent.id));
    }
    return next;
  }

  function updateRow(id: string, patch: Partial<ItemDraft>) {
    setHasUnsavedChanges(true);
    setItems((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function undoLastAction() {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previousRows = stack[stack.length - 1];
      setItems(reindex(snapshotRows(previousRows)));
      setHasUnsavedChanges(true);
      setMessage("Vraćena zadnja akcija.");
      return stack.slice(0, -1);
    });
  }

  function addCategory() {
    setReindexed((prev) => [...prev, newRow("category", suggestCategoryCode(prev))]);
  }

  function addSection() {
    setReindexed((prev) => [...prev, newRow("section", suggestSectionCode(prev))]);
  }

  function addMainItem() {
    setReindexed((prev) => [...prev, newRow("item", suggestItemCode(prev))]);
  }

  function addSubItem(parentId: string) {
    setReindexed((prev) => {
      const labels = prev
        .filter((row) => row.item_type === "subitem" && row.parent_item_id === parentId)
        .map((row) => row.sub_label ?? "");
      const sub = newRow("subitem", "", parentId, nextSubLabel(labels));
      return [...prev, sub];
    });
    setExpandedParents((prev) => ({ ...prev, [parentId]: true }));
  }

  function duplicateTopRow(id: string) {
    setReindexed((prev) => {
      const top = orderedTopRows(prev);
      const index = top.findIndex((row) => row.id === id);
      if (index < 0) return prev;
      const source = top[index];
      const clonedTop = cloneDraftRow(source, {
        code: source.code ? `${source.code}-copy` : source.code
      });
      const sourceSubRows = orderedSubRows(prev, source.id);
      const clonedSubRows = sourceSubRows.map((sub) =>
        cloneDraftRow(sub, { parent_item_id: clonedTop.id })
      );

      top.splice(index + 1, 0, clonedTop);
      const rebuilt = rebuildByTopOrder(top, prev);
      const insertAt = rebuilt.findIndex((row) => row.id === clonedTop.id);
      if (insertAt >= 0 && clonedSubRows.length > 0) {
        rebuilt.splice(insertAt + 1, 0, ...clonedSubRows);
      }
      return rebuilt;
    });
  }

  function duplicateSubRow(parentId: string, subId: string) {
    setReindexed((prev) => {
      const siblings = orderedSubRows(prev, parentId);
      const index = siblings.findIndex((row) => row.id === subId);
      if (index < 0) return prev;
      const source = siblings[index];
      const labels = siblings.map((row) => row.sub_label ?? "");
      const clone = cloneDraftRow(source, {
        sub_label: nextSubLabel(labels)
      });
      siblings.splice(index + 1, 0, clone);

      const rowsWithoutParentSubs = prev.filter(
        (row) => !(row.item_type === "subitem" && row.parent_item_id === parentId)
      );
      const top = orderedTopRows(rowsWithoutParentSubs);
      const next: ItemDraft[] = [];
      for (const topRow of top) {
        next.push(topRow);
        if (topRow.id === parentId) {
          next.push(...siblings);
        } else {
          next.push(...orderedSubRows(prev, topRow.id));
        }
      }
      return next;
    });
  }

  function duplicatePreviousLine(referenceId: string) {
    setReindexed((prev) => {
      const current = prev.find((row) => row.id === referenceId);
      if (!current) return prev;

      if (current.item_type === "subitem" && current.parent_item_id) {
        const siblings = orderedSubRows(prev, current.parent_item_id);
        const index = siblings.findIndex((row) => row.id === referenceId);
        if (index < 0) return prev;
        const source = siblings[index > 0 ? index - 1 : index];
        const labels = siblings.map((row) => row.sub_label ?? "");
        const clone = cloneDraftRow(source, {
          sub_label: nextSubLabel(labels),
          parent_item_id: current.parent_item_id
        });
        siblings.splice(index + 1, 0, clone);

        const rowsWithoutParentSubs = prev.filter(
          (row) => !(row.item_type === "subitem" && row.parent_item_id === current.parent_item_id)
        );
        const top = orderedTopRows(rowsWithoutParentSubs);
        const next: ItemDraft[] = [];
        for (const topRow of top) {
          next.push(topRow);
          if (topRow.id === current.parent_item_id) {
            next.push(...siblings);
          } else {
            next.push(...orderedSubRows(prev, topRow.id));
          }
        }
        return next;
      }

      const top = orderedTopRows(prev);
      const index = top.findIndex((row) => row.id === referenceId);
      if (index < 0) return prev;
      const source = top[index > 0 ? index - 1 : index];
      const clonedTop = cloneDraftRow(source, {
        code: source.code ? `${source.code}-copy` : source.code
      });
      const sourceSubRows = orderedSubRows(prev, source.id);
      const clonedSubRows = sourceSubRows.map((sub) =>
        cloneDraftRow(sub, { parent_item_id: clonedTop.id })
      );
      top.splice(index + 1, 0, clonedTop);
      const rebuilt = rebuildByTopOrder(top, prev);
      const insertAt = rebuilt.findIndex((row) => row.id === clonedTop.id);
      if (insertAt >= 0 && clonedSubRows.length > 0) {
        rebuilt.splice(insertAt + 1, 0, ...clonedSubRows);
      }
      return rebuilt;
    });
  }

  function insertTopRelative(referenceId: string, where: "above" | "below") {
    setReindexed((prev) => {
      const top = orderedTopRows(prev);
      const index = top.findIndex((row) => row.id === referenceId);
      if (index < 0) return prev;

      const reference = top[index];
      const codeSuggestion =
        reference.item_type === "category"
          ? suggestCategoryCode(prev)
          : reference.item_type === "section"
          ? suggestSectionCode(prev)
          : suggestItemCode(prev);
      const newTopRow = newRow(reference.item_type, codeSuggestion);
      const insertAt = where === "above" ? index : index + 1;
      top.splice(insertAt, 0, newTopRow);
      return rebuildByTopOrder(top, prev);
    });
  }

  function insertSubRelative(parentId: string, referenceSubId: string, where: "above" | "below") {
    setReindexed((prev) => {
      const siblings = orderedSubRows(prev, parentId);
      const index = siblings.findIndex((row) => row.id === referenceSubId);
      if (index < 0) return prev;

      const labels = siblings.map((row) => row.sub_label ?? "");
      const newSub = newRow("subitem", "", parentId, nextSubLabel(labels));
      const insertAt = where === "above" ? index : index + 1;
      siblings.splice(insertAt, 0, newSub);

      const rowsWithoutParentSubs = prev.filter(
        (row) => !(row.item_type === "subitem" && row.parent_item_id === parentId)
      );
      const top = orderedTopRows(rowsWithoutParentSubs);
      const next: ItemDraft[] = [];
      for (const topRow of top) {
        next.push(topRow);
        if (topRow.id === parentId) {
          next.push(...siblings);
        } else {
          next.push(...orderedSubRows(prev, topRow.id));
        }
      }
      return next;
    });
    setExpandedParents((prev) => ({ ...prev, [parentId]: true }));
  }

  function removeRow(id: string) {
    setReindexed((prev) => {
      const row = prev.find((item) => item.id === id);
      if (!row) return prev;
      const removedRows =
        row.item_type === "subitem"
          ? prev.filter((item) => item.id === id)
          : prev.filter((item) => item.id === id || item.parent_item_id === id);
      setRecentlyRemoved({
        rows: removedRows,
        expiresAt: Date.now() + 10_000
      });
      if (row.item_type === "subitem") {
        return prev.filter((item) => item.id !== id);
      }
      return prev.filter((item) => item.id !== id && item.parent_item_id !== id);
    });
  }

  function restoreRemovedRows() {
    if (!recentlyRemoved) return;
    if (Date.now() > recentlyRemoved.expiresAt) {
      setRecentlyRemoved(null);
      return;
    }
    setReindexed((prev) => [...prev, ...recentlyRemoved.rows]);
    setRecentlyRemoved(null);
  }

  function importPastedRows() {
    let feedback = "Nisam prepoznao nijedan red za import. Koristi TSV iz Excela.";
    let imported = false;
    setReindexed((prev) => {
      const result = buildRowsFromPaste(pasteBuffer, prev);
      if (result.rows.length === 0) return prev;
      feedback =
        result.skipped > 0
          ? `Uvezeno: ${result.rows.length} redova. Preskočeno: ${result.skipped}.`
          : `Uvezeno: ${result.rows.length} redova.`;
      imported = true;
      return [...prev, ...result.rows];
    });
    setPasteFeedback(feedback);
    if (imported) {
      setPasteBuffer("");
    }
  }

  function moveTop(id: string, direction: "up" | "down") {
    setReindexed((prev) => {
      const top = orderedTopRows(prev);
      const idx = top.findIndex((row) => row.id === id);
      if (idx < 0) return prev;
      const target = direction === "up" ? idx - 1 : idx + 1;
      if (target < 0 || target >= top.length) return prev;
      [top[idx], top[target]] = [top[target], top[idx]];
      return rebuildByTopOrder(top, prev);
    });
  }

  function moveSub(id: string, direction: "up" | "down") {
    setReindexed((prev) => {
      const row = prev.find((item) => item.id === id);
      if (!row || row.item_type !== "subitem" || !row.parent_item_id) return prev;
      const siblings = prev
        .filter((item) => item.item_type === "subitem" && item.parent_item_id === row.parent_item_id)
        .sort((a, b) => a.position - b.position);
      const idx = siblings.findIndex((item) => item.id === id);
      const target = direction === "up" ? idx - 1 : idx + 1;
      if (idx < 0 || target < 0 || target >= siblings.length) return prev;
      [siblings[idx], siblings[target]] = [siblings[target], siblings[idx]];

      return prev.map((item) => {
        const replacement = siblings.find((sib) => sib.id === item.id);
        return replacement ? replacement : item;
      });
    });
  }

  function toggleExpanded(parentId: string) {
    setExpandedParents((prev) => ({ ...prev, [parentId]: !prev[parentId] }));
  }

  function toggleCategoryCollapse(categoryId: string) {
    setCollapsedCategoryIds((prev) =>
      prev.includes(categoryId) ? prev.filter((id) => id !== categoryId) : [...prev, categoryId]
    );
  }

  function toggleSectionCollapse(sectionId: string) {
    setCollapsedSectionIds((prev) =>
      prev.includes(sectionId) ? prev.filter((id) => id !== sectionId) : [...prev, sectionId]
    );
  }

  function expandAllHierarchy() {
    setCollapsedCategoryIds([]);
    setCollapsedSectionIds([]);
  }

  function collapseAllHierarchy() {
    setCollapsedCategoryIds(
      topRows
        .filter((row) => row.item_type === "category" && (categoryChildCountById.get(row.id) ?? 0) > 0)
        .map((row) => row.id)
    );
    setCollapsedSectionIds(
      topRows
        .filter((row) => row.item_type === "section" && (sectionChildCountById.get(row.id) ?? 0) > 0)
        .map((row) => row.id)
    );
  }

  function buildPayload() {
    const ordered = reindex(items);
    return {
      ordered,
      body: {
        name: name.trim(),
        notes: notes.trim(),
        status,
        items: ordered.map((row) => ({
          id: row.id,
          position: row.position,
          item_type: row.item_type,
          parent_item_id: row.parent_item_id,
          sub_label: row.sub_label,
          code: row.code.trim() || null,
          description: row.description.trim(),
          unit: row.item_type === "category" || row.item_type === "section" ? "-" : row.unit.trim(),
          quantity: row.item_type === "item" || row.item_type === "subitem" ? parseNum(row.quantity) : 0,
          unit_price: row.item_type === "item" || row.item_type === "subitem" ? parseNum(row.unit_price) : 0
        }))
      }
    };
  }

  async function saveAll(options?: { silent?: boolean; autosave?: boolean }) {
    if (isReadOnly) {
      setError("Editor je zaključan za uređivanje.");
      return;
    }
    const silent = !!options?.silent;
    const autosave = !!options?.autosave;
    setError(null);
    if (!silent) {
      setMessage(null);
    }
    setIsSaving(true);
    try {
      const { ordered, body } = buildPayload();
      const response = await fetch(`/api/cost-sheets/${costSheetId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload?.error || "Neuspjelo spremanje troškovnika.");
      }

      setItems(ordered);
      setHasUnsavedChanges(false);
      setUndoStack([]);
      lastSavedHashRef.current = JSON.stringify(body);
      if (autosave) {
        setMessage("Autosave spremljen.");
      } else if (!silent) {
        setMessage("Spremljeno.");
        window.dispatchEvent(
          new CustomEvent("gbm:toast", { detail: { message: "Troškovnik je spremljen." } })
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Greška pri spremanju.");
    } finally {
      setIsSaving(false);
    }
  }

  function requestManualSave() {
    if (isReadOnly) {
      setError("Editor je zaključan za uređivanje.");
      return;
    }
    if (!hasUnsavedChanges) {
      void saveAll();
      return;
    }
    setReviewOpen(true);
  }

  useEffect(() => {
    if (lastSavedHashRef.current === null) {
      const ordered = reindex(items);
      lastSavedHashRef.current = JSON.stringify({
        name: name.trim(),
        notes: notes.trim(),
        status,
        items: ordered.map((row) => ({
          id: row.id,
          position: row.position,
          item_type: row.item_type,
          parent_item_id: row.parent_item_id,
          sub_label: row.sub_label,
          code: row.code.trim() || null,
          description: row.description.trim(),
          unit: row.item_type === "category" || row.item_type === "section" ? "-" : row.unit.trim(),
          quantity: row.item_type === "item" || row.item_type === "subitem" ? parseNum(row.quantity) : 0,
          unit_price: row.item_type === "item" || row.item_type === "subitem" ? parseNum(row.unit_price) : 0
        }))
      });
    }
  }, [name, notes, status, items]);

  useEffect(() => {
    if (status !== "draft" || isReadOnly) return;
    const timer = window.setInterval(() => {
      if (!hasUnsavedChanges || isSaving) return;
      saveAll({ silent: true, autosave: true });
    }, 20_000);
    return () => window.clearInterval(timer);
    // saveAll is intentionally excluded to keep a stable autosave ticker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasUnsavedChanges, isSaving, status, isReadOnly, name, notes, items]);

  useEffect(() => {
    let active = true;
    let timer: number | null = null;
    const payload = { resourceType: "cost_sheet", resourceId: costSheetId };

    async function acquireOrRenew() {
      try {
        const response = await fetch("/api/editor-lock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (!active) return;
        if (response.status === 409) {
          setExternalLock(true);
          return;
        }
        if (response.ok) {
          setExternalLock(false);
        }
      } catch {
        // Keep editor usable in case lock service is temporarily unavailable.
      }
    }

    acquireOrRenew();
    timer = window.setInterval(acquireOrRenew, 30_000);

    return () => {
      active = false;
      if (timer) window.clearInterval(timer);
      fetch("/api/editor-lock", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }).catch(() => undefined);
    };
  }, [costSheetId]);

  useEffect(() => {
    if (!recentlyRemoved) return;
    const timeout = window.setTimeout(() => {
      setRecentlyRemoved((prev) => {
        if (!prev) return prev;
        if (Date.now() <= prev.expiresAt) return prev;
        return null;
      });
    }, Math.max(100, recentlyRemoved.expiresAt - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [recentlyRemoved]);

  useEffect(() => {
    function handleEditorShortcut(event: KeyboardEvent) {
      if (isReadOnly) return;
      if (!(event.ctrlKey || event.metaKey)) return;

      const active = document.activeElement as HTMLElement | null;
      if (!active) return;
      const rowId =
        active.closest<HTMLElement>("[data-row-id]")?.getAttribute("data-row-id") ?? "";
      if (!rowId) return;
      const row = itemsRef.current.find((entry) => entry.id === rowId);
      if (!row) return;

      if (event.key.toLowerCase() === "d") {
        event.preventDefault();
        shortcutActionsRef.current.duplicatePreviousLine(rowId);
        return;
      }

      if (event.key === "Enter") {
        event.preventDefault();
        if (row.item_type === "subitem" && row.parent_item_id) {
          shortcutActionsRef.current.insertSubRelative(
            row.parent_item_id,
            row.id,
            event.shiftKey ? "above" : "below"
          );
        } else {
          shortcutActionsRef.current.insertTopRelative(row.id, event.shiftKey ? "above" : "below");
        }
        return;
      }
    }

    function handleDangerShortcut(event: KeyboardEvent) {
      if (isReadOnly) return;
      if (event.key !== "Delete" || !event.altKey) return;
      const active = document.activeElement as HTMLElement | null;
      const rowId =
        active?.closest<HTMLElement>("[data-row-id]")?.getAttribute("data-row-id") ?? "";
      if (!rowId) return;
      event.preventDefault();
      shortcutActionsRef.current.removeRow(rowId);
    }

    window.addEventListener("keydown", handleEditorShortcut);
    window.addEventListener("keydown", handleDangerShortcut);
    return () => {
      window.removeEventListener("keydown", handleEditorShortcut);
      window.removeEventListener("keydown", handleDangerShortcut);
    };
  }, [isReadOnly]);

  function renderInsertButtons(position: "top" | "bottom") {
    return (
      <div className={`row ${position === "bottom" ? "justify-end" : ""}`}>
        <button type="button" className="secondary cost-action-btn" onClick={addCategory} disabled={isReadOnly}>
          Dodaj kategoriju
        </button>
        <button type="button" className="secondary cost-action-btn" onClick={addSection} disabled={isReadOnly}>
          Dodaj podkategoriju
        </button>
        <button type="button" className="secondary cost-action-btn" onClick={addMainItem} disabled={isReadOnly}>
          Dodaj stavku
        </button>
        {recentlyRemoved ? (
          <button type="button" className="secondary cost-action-btn" onClick={restoreRemovedRows} disabled={isReadOnly}>
            Undo brisanje (10s)
          </button>
        ) : null}
      </div>
    );
  }

  itemsRef.current = items;
  shortcutActionsRef.current = {
    duplicatePreviousLine,
    insertTopRelative,
    insertSubRelative,
    removeRow
  };

  return (
    <section className="space-y-4">
      <article id="editor-summary" className="card space-y-4">
        <div className="row-between">
          <div>
            <h2 className="section-title">Editor troškovnika</h2>
            <p className="section-subtitle">Projekt: {projectName}</p>
          </div>
          <div className="row">
            <StatusBadge status={status} />
            <button type="button" onClick={requestManualSave} disabled={isSaving || isReadOnly}>
              {isSaving ? "Spremam..." : "Spremi"}
            </button>
          </div>
        </div>

        <div className="form-grid">
          <label className="field">
            <span>Naziv troškovnika</span>
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setHasUnsavedChanges(true);
              }}
              disabled={isReadOnly}
            />
          </label>
          <label className="field">
            <span>Status</span>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value === "final" ? "final" : "draft");
                setHasUnsavedChanges(true);
              }}
              disabled={isReadOnly}
            >
              <option value="draft">draft</option>
              <option value="final">final</option>
            </select>
          </label>
        </div>

        <label className="field">
          <span>Bilješke</span>
          <textarea
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setHasUnsavedChanges(true);
            }}
            disabled={isReadOnly}
          />
        </label>

        <div className="row-between">
          <p className="kpi-meta">
            Ukupno redova: <span className="font-semibold text-slate-700">{items.length}</span>
          </p>
          <p className="kpi-meta">
            Total: <span className="text-base font-semibold text-slate-900">{formatFromCents(sheetTotalCents, amountFormat, currency)}</span>
          </p>
        </div>

        <div className="row-between">
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
              hasUnsavedChanges ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"
            }`}
          >
            {hasUnsavedChanges ? "Nespremljene promjene" : "Sve spremljeno"}
          </span>
          <div className="row">
            {externalLock ? (
              <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-700">
                Zaključano od drugog korisnika
              </span>
            ) : null}
            {message ? <p className="small text-emerald-600">{message}</p> : null}
          </div>
        </div>
        <div className="row-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="row">
            <button
              type="button"
              className="secondary cost-action-btn"
              onClick={undoLastAction}
              disabled={undoStack.length === 0 || isReadOnly}
            >
              Undo
            </button>
            <span className="small">Ctrl+D duplikat, Ctrl+Enter novi red ispod, Ctrl+Shift+Enter iznad, Alt+Delete briše red.</span>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                invalidLeafCount > 0 ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"
              }`}
            >
              {invalidLeafCount > 0
                ? `Validacija: ${invalidLeafCount} stavki`
                : "Validacija: OK"}
            </span>
          </div>
          <div className="row">
            <button type="button" className="secondary cost-action-btn" onClick={expandAllHierarchy}>
              Expand all
            </button>
            <button type="button" className="secondary cost-action-btn" onClick={collapseAllHierarchy}>
              Collapse all
            </button>
          </div>
        </div>
        {error ? <p className="danger">{error}</p> : null}
      </article>

      <article id="editor-table" className={`card cost-sheet-editor-shell space-y-4 ${isReadOnly ? "opacity-70 pointer-events-none" : ""}`}>
        <div className="row-between">
          <h3 className="section-title">Stavke troškovnika</h3>
          <div className="row">
            <button
              type="button"
              className="secondary"
              onClick={() => setLayoutEditMode((prev) => !prev)}
            >
              {layoutEditMode ? "Zatvori edit mode" : "Edit mode tablice"}
            </button>
            {renderInsertButtons("top")}
          </div>
        </div>

        <details className="details-shell">
          <summary>Paste iz Excela i brzi unos</summary>
          <div className="mt-4 space-y-3">
            <p className="small">
              Zalijepi TSV iz Excela. Podržani oblici: `item_type	code	opis	jm	količina	cijena`
              ili `code	opis	jm	količina	cijena`.
            </p>
            <textarea
              value={pasteBuffer}
              onChange={(event) => setPasteBuffer(event.target.value)}
              placeholder={"item\t1.1.1\tIskop temelja\tm3\t12\t45\nitem\t1.1.2\tBeton C25/30\tm3\t8\t120"}
            />
            <div className="row">
              <button type="button" className="secondary" onClick={importPastedRows} disabled={isReadOnly}>
                Uvezi zalijepljene retke
              </button>
              {pasteFeedback ? <span className="small">{pasteFeedback}</span> : null}
            </div>
          </div>
        </details>

        {layoutEditMode ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="row-between mb-3 items-start">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">Postavke stupaca</h4>
                <p className="small">
                  Možeš sakriti stupce i podesiti njihove širine. Sprema se lokalno na ovom browseru.
                </p>
              </div>
              <button type="button" className="secondary" onClick={resetColumnLayout}>
                Reset layouta
              </button>
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {COLUMN_DEFS.map((column) => (
                <div
                  key={column.key}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3"
                >
                  <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
                    <input
                      type="checkbox"
                      checked={columnLayout[column.key].visible}
                      onChange={(e) => updateColumnVisibility(column.key, e.target.checked)}
                    />
                    <span>{column.label}</span>
                  </label>
                  <div className="mt-3 space-y-1">
                    <div className="row-between">
                      <span className="small">Širina</span>
                      <span className="small">{columnLayout[column.key].width}px</span>
                    </div>
                    <input
                      type="range"
                      min={column.minWidth}
                      max={column.maxWidth}
                      step={4}
                      value={columnLayout[column.key].width}
                      onChange={(e) => updateColumnWidth(column.key, Number(e.target.value))}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="hidden md:block table-wrap">
          <table
            ref={mainTableRef}
            className="app-table"
            style={{ minWidth: `${tableMinWidth}px` }}
          >
            <thead>
              <tr>
                {isColumnVisible("position") ? <th style={getColumnStyle("position")}>Red.</th> : null}
                {isColumnVisible("code") ? <th style={getColumnStyle("code")}>Šifra</th> : null}
                {isColumnVisible("description") ? <th style={getColumnStyle("description")}>Opis</th> : null}
                {isColumnVisible("unit") ? <th style={getColumnStyle("unit")}>JM</th> : null}
                {isColumnVisible("quantity") ? (
                  <th style={getColumnStyle("quantity")} className="text-right">
                    Količina
                  </th>
                ) : null}
                {isColumnVisible("unit_price") ? (
                  <th style={getColumnStyle("unit_price")} className="text-right">
                    Cijena/jm
                  </th>
                ) : null}
                {isColumnVisible("total") ? (
                  <th style={getColumnStyle("total")} className="text-right">
                    Ukupno
                  </th>
                ) : null}
                {isColumnVisible("actions") ? <th style={getColumnStyle("actions")}>Akcije</th> : null}
              </tr>
            </thead>
            <tbody>
              {visibleTopRows.map((row) => {
                const subRows = childrenOf(row.id);
                const expanded = !!expandedParents[row.id];
                const totalCents = rowTotalCents(row);
                const isCategory = row.item_type === "category";
                const isSection = row.item_type === "section";
                const hasSubRows = subRows.length > 0;
                const isLeafItem = !isCategory && !isSection && !hasSubRows;
                const unitInvalid = isLeafItem && !row.unit.trim();
                const priceInvalid = isLeafItem && parseNum(row.unit_price) <= 0;
                const hasConflict = !isCategory && !isSection && hasSubRows && (
                  parseNum(row.quantity) > 0 || parseNum(row.unit_price) > 0
                );
                const rowClass = isCategory
                  ? "cost-row-category"
                  : isSection
                    ? "cost-row-section"
                    : hasConflict
                      ? "cost-row-item cost-row-conflict"
                      : "cost-row-item";
                const categoryId = topRowMeta.get(row.id)?.categoryId ?? null;
                const sectionId = topRowMeta.get(row.id)?.sectionId ?? null;
                const canToggleCategory = isCategory && (categoryChildCountById.get(row.id) ?? 0) > 0;
                const canToggleSection = isSection && (sectionChildCountById.get(row.id) ?? 0) > 0;

                if (isCategory || isSection) {
                  return (
                    <tr key={row.id} className={rowClass} data-row-id={row.id}>
                      {isColumnVisible("position") ? (
                        <td className="num" style={getColumnStyle("position")}>{row.position}</td>
                      ) : null}
                      {isColumnVisible("code") ? (
                        <td style={getColumnStyle("code")}>
                          <input
                            value={row.code}
                            placeholder={isCategory ? "npr. 1." : "npr. 1.1"}
                            onChange={(e) => updateRow(row.id, { code: e.target.value })}
                          />
                        </td>
                      ) : null}
                      {isColumnVisible("description") ? (
                        <td style={getColumnStyle("description")}>
                          <input
                            value={row.description}
                            list="costsheet-description-options"
                            placeholder={isCategory ? "Naziv kategorije" : "Naziv podkategorije"}
                            onChange={(e) => updateRow(row.id, { description: e.target.value })}
                          />
                        </td>
                      ) : null}
                      {isColumnVisible("unit") ? <td className="num" style={getColumnStyle("unit")}>-</td> : null}
                      {isColumnVisible("quantity") ? <td className="num" style={getColumnStyle("quantity")}>-</td> : null}
                      {isColumnVisible("unit_price") ? <td className="num" style={getColumnStyle("unit_price")}>-</td> : null}
                      {isColumnVisible("total") ? <td className="num" style={getColumnStyle("total")}>-</td> : null}
                      {isColumnVisible("actions") ? (
                        <td style={getColumnStyle("actions")}>
                          <div className="row">
                            {canToggleCategory ? (
                              <button
                                type="button"
                                className="secondary cost-action-btn"
                                onClick={() => toggleCategoryCollapse(row.id)}
                              >
                                {collapsedCategorySet.has(row.id) ? "Expand" : "Collapse"}
                              </button>
                            ) : null}
                            {canToggleSection && sectionId ? (
                              <button
                                type="button"
                                className="secondary cost-action-btn"
                                onClick={() => toggleSectionCollapse(sectionId)}
                              >
                                {collapsedSectionSet.has(sectionId) ? "Expand" : "Collapse"}
                              </button>
                            ) : null}
                            <button type="button" className="secondary cost-action-btn" onClick={() => insertTopRelative(row.id, "above")}>
                              +Iznad
                            </button>
                            <button type="button" className="secondary cost-action-btn" onClick={() => insertTopRelative(row.id, "below")}>
                              +Ispod
                            </button>
                            <button type="button" className="secondary cost-action-btn" onClick={() => moveTop(row.id, "up")}>
                              ↑
                            </button>
                            <button type="button" className="secondary cost-action-btn" onClick={() => moveTop(row.id, "down")}>
                              ↓
                            </button>
                            <button type="button" className="secondary cost-action-btn" onClick={() => duplicateTopRow(row.id)}>
                              Dupliraj
                            </button>
                            <button type="button" className="secondary cost-action-btn" onClick={() => removeRow(row.id)}>
                              Obriši
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                }

                return (
                  <Fragment key={row.id}>
                    <tr className={rowClass} data-row-id={row.id}>
                      {isColumnVisible("position") ? (
                        <td className="num" style={getColumnStyle("position")}>{row.position}</td>
                      ) : null}
                      {isColumnVisible("code") ? (
                        <td style={getColumnStyle("code")}>
                          <input
                            value={row.code}
                            placeholder="npr. 1.1.1 ili 3.2"
                            onChange={(e) => updateRow(row.id, { code: e.target.value })}
                          />
                        </td>
                      ) : null}
                      {isColumnVisible("description") ? (
                        <td style={getColumnStyle("description")}>
                          <textarea
                            value={row.description}
                            onChange={(e) => updateRow(row.id, { description: e.target.value })}
                          />
                        </td>
                      ) : null}
                      {isColumnVisible("unit") ? (
                        <td style={getColumnStyle("unit")}>
                          <input
                            value={row.unit}
                            list="costsheet-unit-options"
                            className={invalidInputClass(unitInvalid)}
                            placeholder="kom/m2/m3..."
                            onChange={(e) => updateRow(row.id, { unit: e.target.value })}
                          />
                        </td>
                      ) : null}
                      {isColumnVisible("quantity") ? (
                        <td style={getColumnStyle("quantity")}>
                          <input
                            inputMode="decimal"
                            value={row.quantity}
                            onChange={(e) => updateRow(row.id, { quantity: e.target.value })}
                          />
                        </td>
                      ) : null}
                      {isColumnVisible("unit_price") ? (
                        <td style={getColumnStyle("unit_price")}>
                          <input
                            inputMode="decimal"
                            value={row.unit_price}
                            className={invalidInputClass(priceInvalid)}
                            onChange={(e) => updateRow(row.id, { unit_price: e.target.value })}
                          />
                        </td>
                      ) : null}
                      {isColumnVisible("total") ? (
                        <td className="num" style={getColumnStyle("total")}>{formatFromCents(totalCents, amountFormat, currency)}</td>
                      ) : null}
                      {isColumnVisible("actions") ? (
                        <td style={getColumnStyle("actions")}>
                          <div className="row">
                            <button type="button" className="secondary cost-action-btn" onClick={() => insertTopRelative(row.id, "above")}>
                              +Iznad
                            </button>
                            <button type="button" className="secondary cost-action-btn" onClick={() => insertTopRelative(row.id, "below")}>
                              +Ispod
                            </button>
                            <button type="button" className="secondary cost-action-btn" onClick={() => toggleExpanded(row.id)}>
                              {expanded ? "Sakrij" : "a/b/c"}
                            </button>
                            <button type="button" className="secondary cost-action-btn" onClick={() => moveTop(row.id, "up")}>
                              ↑
                            </button>
                            <button type="button" className="secondary cost-action-btn" onClick={() => moveTop(row.id, "down")}>
                              ↓
                            </button>
                            <button type="button" className="secondary cost-action-btn" onClick={() => duplicateTopRow(row.id)}>
                              Dupliraj
                            </button>
                            <button type="button" className="secondary cost-action-btn" onClick={() => removeRow(row.id)}>
                              Obriši
                            </button>
                            {hasConflict ? (
                              <span
                                className="cost-warning-badge"
                                title="Unesena je količina/cijena i na glavnoj stavci i u a/b/c podstavkama."
                              >
                                !
                              </span>
                            ) : null}
                            {isLeafItem && (unitInvalid || priceInvalid) ? (
                              <span
                                className="cost-warning-badge"
                                title="Nedostaje JM ili je cijena/jm manja ili jednaka 0."
                              >
                                !
                              </span>
                            ) : null}
                          </div>
                        </td>
                      ) : null}
                    </tr>

                    {expanded ? (
                      <tr>
                        <td colSpan={visibleColumnCount}>
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                            <div className="row-between mb-3">
                              <p className="small">
                                Podstavke za <span className="font-semibold">{row.code || "stavku"}</span>
                              </p>
                              <button type="button" className="secondary cost-action-btn" onClick={() => addSubItem(row.id)}>
                                Dodaj podstavku
                              </button>
                            </div>

                            <div className="table-wrap">
                              <table className="app-table min-w-[900px]">
                                <thead>
                                  <tr>
                                    <th>Oznaka</th>
                                    <th>Opis</th>
                                    <th>JM</th>
                                    <th className="text-right">Količina</th>
                                    <th className="text-right">Cijena/jm</th>
                                    <th className="text-right">Ukupno</th>
                                    <th>Akcije</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {subRows.length === 0 ? (
                                    <EmptyTableStateRow colSpan={7} />
                                  ) : (
                                    subRows.map((sub) => {
                                      const subUnitInvalid = !sub.unit.trim();
                                      const subPriceInvalid = parseNum(sub.unit_price) <= 0;
                                      return (
                                      <tr key={sub.id} className="cost-row-subitem" data-row-id={sub.id}>
                                        <td>
                                          <input
                                            value={sub.sub_label ?? ""}
                                            onChange={(e) =>
                                              updateRow(sub.id, { sub_label: e.target.value.toLowerCase() })
                                            }
                                          />
                                        </td>
                                        <td>
                                          <input
                                            value={sub.description}
                                            list="costsheet-description-options"
                                            onChange={(e) => updateRow(sub.id, { description: e.target.value })}
                                          />
                                        </td>
                                        <td>
                                          <input
                                            value={sub.unit}
                                            list="costsheet-unit-options"
                                            className={invalidInputClass(subUnitInvalid)}
                                            onChange={(e) => updateRow(sub.id, { unit: e.target.value })}
                                          />
                                        </td>
                                        <td>
                                          <input
                                            inputMode="decimal"
                                            value={sub.quantity}
                                            onChange={(e) => updateRow(sub.id, { quantity: e.target.value })}
                                          />
                                        </td>
                                        <td>
                                          <input
                                            inputMode="decimal"
                                            value={sub.unit_price}
                                            className={invalidInputClass(subPriceInvalid)}
                                            onChange={(e) => updateRow(sub.id, { unit_price: e.target.value })}
                                          />
                                        </td>
                                        <td className="num">{formatFromCents(lineTotalCents(sub), amountFormat, currency)}</td>
                                        <td>
                                          <div className="row">
                                            <button
                                              type="button"
                                              className="secondary cost-action-btn"
                                              onClick={() => insertSubRelative(row.id, sub.id, "above")}
                                            >
                                              +Iznad
                                            </button>
                                            <button
                                              type="button"
                                              className="secondary cost-action-btn"
                                              onClick={() => insertSubRelative(row.id, sub.id, "below")}
                                            >
                                              +Ispod
                                            </button>
                                            <button type="button" className="secondary cost-action-btn" onClick={() => moveSub(sub.id, "up")}>
                                              ↑
                                            </button>
                                            <button type="button" className="secondary cost-action-btn" onClick={() => moveSub(sub.id, "down")}>
                                              ↓
                                            </button>
                                            <button
                                              type="button"
                                              className="secondary cost-action-btn"
                                              onClick={() => duplicateSubRow(row.id, sub.id)}
                                            >
                                              Dupliraj
                                            </button>
                                            <button type="button" className="secondary cost-action-btn" onClick={() => removeRow(sub.id)}>
                                              Obriši
                                            </button>
                                            {(subUnitInvalid || subPriceInvalid) ? (
                                              <span
                                                className="cost-warning-badge"
                                                title="Nedostaje JM ili je cijena/jm manja ili jednaka 0."
                                              >
                                                !
                                              </span>
                                            ) : null}
                                          </div>
                                        </td>
                                      </tr>
                                    );
                                    })
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
              {visibleTopRows.length === 0 ? <EmptyTableStateRow colSpan={visibleColumnCount} /> : null}
            </tbody>
            <tfoot>
              <tr>
                {visibleColumnKeys.includes("total") ? (
                  (() => {
                    const totalIndex = visibleColumnKeys.indexOf("total");
                    const beforeCount = Math.max(totalIndex, 1);
                    const afterCount = Math.max(0, visibleColumnKeys.length - totalIndex - 1);
                    return (
                      <>
                        <td colSpan={beforeCount} className="num font-semibold text-slate-900">
                          Total troškovnika
                        </td>
                        <td className="num font-semibold text-slate-900">
                          {formatFromCents(sheetTotalCents, amountFormat, currency)}
                        </td>
                        {afterCount > 0 ? <td colSpan={afterCount} /> : null}
                      </>
                    );
                  })()
                ) : (
                  <td colSpan={visibleColumnCount} className="num font-semibold text-slate-900">
                    Total troškovnika: {formatFromCents(sheetTotalCents, amountFormat, currency)}
                  </td>
                )}
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="space-y-3 md:hidden">
          {visibleTopRows.map((row) => {
            const subRows = childrenOf(row.id);
            const expanded = !!expandedParents[row.id];
            const totalCents = rowTotalCents(row);
            const isCategory = row.item_type === "category";
            const isSection = row.item_type === "section";
            const hasConflict = !isCategory && !isSection && subRows.length > 0 && (
              parseNum(row.quantity) > 0 || parseNum(row.unit_price) > 0
            );
            const leafInvalid = !isCategory && !isSection && subRows.length === 0 && (
              !row.unit.trim() || parseNum(row.unit_price) <= 0
            );
            const mobileCardClass = isCategory
              ? "cost-row-category"
              : isSection
                ? "cost-row-section"
                : hasConflict
                  ? "cost-row-item cost-row-conflict"
                  : "cost-row-item";
            const sectionId = topRowMeta.get(row.id)?.sectionId ?? null;
            const canToggleCategory = isCategory && (categoryChildCountById.get(row.id) ?? 0) > 0;
            const canToggleSection = isSection && (sectionChildCountById.get(row.id) ?? 0) > 0;

            return (
              <article key={row.id} className={`rounded-xl border p-3 ${mobileCardClass}`} data-row-id={row.id}>
                <div className="grid gap-2">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="field">
                      <span>Red.</span>
                      <input value={String(row.position)} readOnly />
                    </label>
                    <label className="field">
                      <span>Šifra</span>
                      <input
                        value={row.code}
                        placeholder={isCategory ? "1." : isSection ? "1.1" : "1.1.1"}
                        onChange={(e) => updateRow(row.id, { code: e.target.value })}
                      />
                    </label>
                  </div>

                    <label className="field">
                      <span>Opis</span>
                      {isCategory || isSection ? (
                        <input
                          value={row.description}
                          list="costsheet-description-options"
                          onChange={(e) => updateRow(row.id, { description: e.target.value })}
                        />
                      ) : (
                        <textarea
                          value={row.description}
                          onChange={(e) => updateRow(row.id, { description: e.target.value })}
                        />
                    )}
                  </label>

                  {!isCategory && !isSection ? (
                    <div className="grid grid-cols-3 gap-2">
                      <label className="field">
                        <span>JM</span>
                        <input
                          value={row.unit}
                          list="costsheet-unit-options"
                          className={invalidInputClass((!isCategory && !isSection && subRows.length === 0) && !row.unit.trim())}
                          onChange={(e) => updateRow(row.id, { unit: e.target.value })}
                        />
                      </label>
                      <label className="field">
                        <span>Količina</span>
                        <input
                          inputMode="decimal"
                          value={row.quantity}
                          onChange={(e) => updateRow(row.id, { quantity: e.target.value })}
                        />
                      </label>
                      <label className="field">
                        <span>Cijena</span>
                        <input
                          inputMode="decimal"
                          value={row.unit_price}
                          className={invalidInputClass((!isCategory && !isSection && subRows.length === 0) && parseNum(row.unit_price) <= 0)}
                          onChange={(e) => updateRow(row.id, { unit_price: e.target.value })}
                        />
                      </label>
                    </div>
                  ) : null}

                  <div className="row-between">
                    <p className="kpi-meta">
                      Iznos: <span className="font-semibold text-slate-900">{isCategory || isSection ? "-" : formatFromCents(totalCents, amountFormat, currency)}</span>
                    </p>
                    <div className="row">
                      {hasConflict ? (
                        <span
                          className="cost-warning-badge"
                          title="Unesena je količina/cijena i na glavnoj stavci i u a/b/c podstavkama."
                        >
                          !
                        </span>
                      ) : null}
                      {leafInvalid ? (
                        <span
                          className="cost-warning-badge"
                          title="Nedostaje JM ili je cijena/jm manja ili jednaka 0."
                        >
                          !
                        </span>
                      ) : null}
                      {canToggleCategory ? (
                        <button type="button" className="secondary" onClick={() => toggleCategoryCollapse(row.id)}>
                          {collapsedCategorySet.has(row.id) ? "Expand" : "Collapse"}
                        </button>
                      ) : null}
                      {canToggleSection && sectionId ? (
                        <button type="button" className="secondary" onClick={() => toggleSectionCollapse(sectionId)}>
                          {collapsedSectionSet.has(sectionId) ? "Expand" : "Collapse"}
                        </button>
                      ) : null}
                      {!isCategory && !isSection ? (
                        <button type="button" className="secondary" onClick={() => toggleExpanded(row.id)}>
                          {expanded ? "Sakrij a/b/c" : "a/b/c"}
                        </button>
                      ) : null}
                      <button type="button" className="secondary" onClick={() => insertTopRelative(row.id, "above")}>
                        +Iznad
                      </button>
                      <button type="button" className="secondary" onClick={() => insertTopRelative(row.id, "below")}>
                        +Ispod
                      </button>
                      <button type="button" className="secondary" onClick={() => moveTop(row.id, "up")}>
                        ↑
                      </button>
                      <button type="button" className="secondary" onClick={() => moveTop(row.id, "down")}>
                        ↓
                      </button>
                      <button type="button" className="secondary" onClick={() => duplicateTopRow(row.id)}>
                        Dupliraj
                      </button>
                      <button type="button" className="secondary" onClick={() => removeRow(row.id)}>
                        Obriši
                      </button>
                    </div>
                  </div>

                  {!isCategory && !isSection && expanded ? (
                    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
                      <div className="row-between">
                        <p className="small">
                          Podstavke za <span className="font-semibold">{row.code || "stavku"}</span>
                        </p>
                        <button type="button" className="secondary" onClick={() => addSubItem(row.id)}>
                          Dodaj podstavku
                        </button>
                      </div>
                      {subRows.length === 0 ? (
                        <p className="small">Nema podstavki.</p>
                      ) : (
                        subRows.map((sub) => (
                          <div key={sub.id} className="rounded-lg border border-slate-200 bg-white p-2" data-row-id={sub.id}>
                            <div className="grid grid-cols-4 gap-2">
                              <label className="field">
                                <span>Oznaka</span>
                                <input
                                  value={sub.sub_label ?? ""}
                                  onChange={(e) => updateRow(sub.id, { sub_label: e.target.value.toLowerCase() })}
                                />
                              </label>
                              <label className="field col-span-3">
                                <span>Opis</span>
                                <input
                                  value={sub.description}
                                  list="costsheet-description-options"
                                  onChange={(e) => updateRow(sub.id, { description: e.target.value })}
                                />
                              </label>
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <label className="field">
                                <span>JM</span>
                                <input
                                  value={sub.unit}
                                  list="costsheet-unit-options"
                                  className={invalidInputClass(!sub.unit.trim())}
                                  onChange={(e) => updateRow(sub.id, { unit: e.target.value })}
                                />
                              </label>
                              <label className="field">
                                <span>Količina</span>
                                <input
                                  inputMode="decimal"
                                  value={sub.quantity}
                                  onChange={(e) => updateRow(sub.id, { quantity: e.target.value })}
                                />
                              </label>
                              <label className="field">
                                <span>Cijena</span>
                                <input
                                  inputMode="decimal"
                                  value={sub.unit_price}
                                  className={invalidInputClass(parseNum(sub.unit_price) <= 0)}
                                  onChange={(e) => updateRow(sub.id, { unit_price: e.target.value })}
                                />
                              </label>
                            </div>
                            <div className="row-between">
                              <p className="kpi-meta">Iznos: {formatFromCents(lineTotalCents(sub), amountFormat, currency)}</p>
                              <div className="row">
                                <button
                                  type="button"
                                  className="secondary"
                                  onClick={() => insertSubRelative(row.id, sub.id, "above")}
                                >
                                  +Iznad
                                </button>
                                <button
                                  type="button"
                                  className="secondary"
                                  onClick={() => insertSubRelative(row.id, sub.id, "below")}
                                >
                                  +Ispod
                                </button>
                                <button type="button" className="secondary" onClick={() => moveSub(sub.id, "up")}>
                                  ↑
                                </button>
                                <button type="button" className="secondary" onClick={() => moveSub(sub.id, "down")}>
                                  ↓
                                </button>
                                <button type="button" className="secondary" onClick={() => duplicateSubRow(row.id, sub.id)}>
                                  Dupliraj
                                </button>
                                <button type="button" className="secondary" onClick={() => removeRow(sub.id)}>
                                  Obriši
                                </button>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
          <article className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="kpi-meta">
              Total troškovnika: <span className="font-semibold text-slate-900">{formatFromCents(sheetTotalCents, amountFormat, currency)}</span>
            </p>
          </article>
        </div>

        <div className="row-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
          <p className="small">Brzi unos novih redaka je dostupan na vrhu i dnu editora.</p>
          {renderInsertButtons("bottom")}
        </div>
      </article>

      <div className="editor-summary-bar">
        <div className="row-between">
          <div className="row">
            <span className="helper-chip">Total: {formatFromCents(sheetTotalCents, amountFormat, currency)}</span>
            <span className="helper-chip">Redaka: {items.length}</span>
            <span className={`helper-chip ${invalidLeafCount > 0 ? "!border-red-200 !text-red-700" : "!border-emerald-200 !text-emerald-700"}`}>
              {invalidLeafCount > 0 ? `Greške: ${invalidLeafCount}` : "Validacija: OK"}
            </span>
            <span className={`helper-chip ${hasUnsavedChanges ? "!border-amber-200 !text-amber-700" : "!border-emerald-200 !text-emerald-700"}`}>
              {hasUnsavedChanges ? "Nespremljene promjene" : "Sve spremljeno"}
            </span>
          </div>
          <div className="row">
            {message ? <span className="small text-emerald-600">{message}</span> : null}
            <button type="button" onClick={requestManualSave} disabled={isSaving || isReadOnly}>
              {isSaving ? "Spremam..." : "Spremi"}
            </button>
          </div>
        </div>
      </div>

      <ReviewSaveDialog
        open={reviewOpen}
        title="Provjeri promjene na troškovniku"
        subtitle="Ručni save sada ide kroz kratki pregled promjena prije slanja prema API-ju."
        confirmLabel="Potvrdi spremanje"
        items={reviewItems}
        busy={isSaving}
        onCancel={() => setReviewOpen(false)}
        onConfirm={() => {
          setReviewOpen(false);
          void saveAll();
        }}
      />

      <article className="card space-y-3">
        <div className="row-between">
          <div>
            <h3 className="section-title">Rekapitulacija troškovnika</h3>
            <p className="section-subtitle">Sažetak iznosa po kategorijama.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="app-table min-w-[640px]">
            <thead>
              <tr>
                <th>Kategorija</th>
                <th className="text-right">Ukupno</th>
              </tr>
            </thead>
            <tbody>
              {recapRows.map((entry) => (
                <tr key={entry.id}>
                  <td className="font-semibold text-slate-900">{`${entry.label.toUpperCase()} UKUPNO:`}</td>
                  <td className="num font-semibold text-slate-900">
                    {formatFromCents(entry.amountCents, amountFormat, currency)}
                  </td>
                </tr>
              ))}
              {recapRows.length === 0 ? <EmptyTableStateRow colSpan={2} /> : null}
            </tbody>
            <tfoot>
              <tr>
                <td className="font-semibold text-slate-900">Ukupno troškovnik</td>
                <td className="num font-semibold text-slate-900">
                  {formatFromCents(sheetTotalCents, amountFormat, currency)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </article>

      <article id="editor-help" className="card space-y-3">
        <div>
          <h3 className="section-title">Pomoć za unos</h3>
          <p className="section-subtitle">Sažetak najvažnijih obrazaca rada za brži unos stavki.</p>
        </div>
        <div className="guide-grid">
          <article className="guide-card">
            <p className="page-focus-title">Tipkovnica</p>
            <p className="mt-1 text-sm text-slate-700">
              `Enter` i strelice pomiču fokus. `Ctrl+D` duplikat. `Ctrl+Enter` umeće novi red ispod.
            </p>
          </article>
          <article className="guide-card">
            <p className="page-focus-title">Bulk unos</p>
            <p className="mt-1 text-sm text-slate-700">
              Paste panel služi za više redova odjednom. Koristi ga kad podatke već imaš u Excelu.
            </p>
          </article>
          <article className="guide-card">
            <p className="page-focus-title">Kontrola</p>
            <p className="mt-1 text-sm text-slate-700">
              Drži pogled na sticky sažetku: total, broj grešaka i status spremanja ne smiju nestati sa skrola.
            </p>
          </article>
        </div>
      </article>

      <datalist id="costsheet-unit-options">
        {UNIT_SUGGESTIONS.map((unit) => (
          <option key={unit} value={unit} />
        ))}
      </datalist>
      <datalist id="costsheet-description-options">
        {DESCRIPTION_SUGGESTIONS.map((description) => (
          <option key={description} value={description} />
        ))}
      </datalist>
    </section>
  );
}
