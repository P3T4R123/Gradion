"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { useMoneyFormat } from "@/components/money-format-provider";
import { ReviewSaveDialog } from "@/components/review-save-dialog";
import { StatusBadge } from "@/components/status-badge";
import type { ConstructionBookLine } from "@/lib/construction-book";
import { formatMoneyFromCents, type AmountFormat } from "@/lib/utils/money";
import { useKeyboardGridNavigation } from "@/lib/utils/use-keyboard-grid";

type ColumnKey =
  | "include"
  | "description"
  | "unit"
  | "boq_quantity"
  | "already_executed"
  | "remaining"
  | "current_executed"
  | "variance"
  | "unit_price"
  | "amount";

type ColumnLayoutState = Record<ColumnKey, { visible: boolean; width: number }>;

const COLUMN_LAYOUT_STORAGE_KEY = "gbm.situation-editor.column-layout.v1";

const COLUMN_DEFS: Array<{
  key: ColumnKey;
  label: string;
  align?: "left" | "right";
  minWidth: number;
  maxWidth: number;
  defaultWidth: number;
}> = [
  { key: "include", label: "Include", minWidth: 90, maxWidth: 180, defaultWidth: 104 },
  { key: "description", label: "Opis stavke", minWidth: 280, maxWidth: 920, defaultWidth: 560 },
  { key: "unit", label: "JM", minWidth: 84, maxWidth: 180, defaultWidth: 96 },
  { key: "boq_quantity", label: "BoQ količina", align: "right", minWidth: 110, maxWidth: 220, defaultWidth: 132 },
  { key: "already_executed", label: "Već izvedeno", align: "right", minWidth: 110, maxWidth: 220, defaultWidth: 132 },
  { key: "remaining", label: "Preostalo", align: "right", minWidth: 110, maxWidth: 220, defaultWidth: 132 },
  { key: "current_executed", label: "Izvedeno (ova)", align: "right", minWidth: 130, maxWidth: 260, defaultWidth: 148 },
  { key: "variance", label: "Odstupanje", align: "right", minWidth: 120, maxWidth: 240, defaultWidth: 140 },
  { key: "unit_price", label: "Jed. cijena", align: "right", minWidth: 120, maxWidth: 240, defaultWidth: 136 },
  { key: "amount", label: "Iznos", align: "right", minWidth: 120, maxWidth: 260, defaultWidth: 148 }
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

type SituationItemRow = {
  cost_sheet_item_id: string;
  position: number;
  item_type: "category" | "section" | "item" | "subitem";
  parent_item_id: string | null;
  code: string;
  sub_label: string | null;
  description: string;
  unit: string;
  total_quantity: number;
  boq_unit_price: number;
  already_executed: number;
  executed_quantity: number;
  unit_price: number;
};

type RowLevel = 1 | 2 | 3 | 4;

type ComputedRow = SituationItemRow & {
  level: RowLevel;
  categoryId: string | null;
  sectionId: string | null;
  isEditable: boolean;
  hasSubitems: boolean;
  canToggle: boolean;
  isVisible: boolean;
  isSelected: boolean;
  remaining: number;
  overrunQuantity: number;
  underrunQuantity: number;
  currentExecuted: number;
  currentSituationDelta: number;
  currentUnitPrice: number;
  lineTotalCents: number;
  displayLineTotalCents: number;
};

type Props = {
  certificateId: string;
  canEditLayout?: boolean;
  initialName: string;
  initialStatus: "draft" | "final";
  initialPeriodFrom: string | null;
  initialPeriodTo: string | null;
  initialCollectedToDateCents: number;
  projectName: string;
  costSheetName: string;
  rows: SituationItemRow[];
};

function parseNum(raw: string) {
  const cleaned = raw.trim().replace(",", ".");
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : 0;
}

function propagationMessage(count: number) {
  if (count <= 0) return "";
  if (count === 1) return " Ažurirana je i 1 kasnija PS.";
  return ` Ažurirane su i ${count} kasnije PS.`;
}

function roundToCents(value: number) {
  return Math.round((value + Number.EPSILON) * 100);
}

function fromCents(value: number, amountFormat: AmountFormat, currency: string) {
  return formatMoneyFromCents(value, {
    format: amountFormat,
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function toLevel(itemType: SituationItemRow["item_type"]): RowLevel {
  if (itemType === "category") return 1;
  if (itemType === "section") return 2;
  if (itemType === "subitem") return 4;
  return 3;
}

function createProofLine(quantity = 0): ConstructionBookLine {
  return {
    id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    description: "",
    count: quantity > 0 ? String(Number(quantity.toFixed(3))) : "",
    length: "",
    width: "",
    height: ""
  };
}

function evaluateProofCell(value: string) {
  const expression = String(value ?? "").trim().replace(",", ".");
  if (!expression) return null;
  if (!/^[\d.+\-*/() ]+$/.test(expression)) return null;
  try {
    const result = Function(`"use strict"; return (${expression});`)() as unknown;
    const parsed = Number(result);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function calculateProofLineQuantity(line: ConstructionBookLine) {
  const values = [line.count, line.length, line.width, line.height]
    .map(evaluateProofCell)
    .filter((value): value is number => value !== null);
  if (values.length === 0) return 0;
  return Math.max(
    0,
    values.reduce((acc, value) => acc * value, 1)
  );
}

function proofLineHasContent(line: ConstructionBookLine) {
  return Boolean(
    line.description.trim() ||
      line.count.trim() ||
      line.length.trim() ||
      line.width.trim() ||
      line.height.trim()
  );
}

function formatQuantity(value: number) {
  return Number(value.toFixed(3)).toLocaleString("hr-HR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3
  });
}

export function SituationEditor({
  certificateId,
  canEditLayout = false,
  initialName,
  initialStatus,
  initialPeriodFrom,
  initialPeriodTo,
  initialCollectedToDateCents,
  projectName,
  costSheetName,
  rows
}: Props) {
  const { amountFormat, currency } = useMoneyFormat();
  const [name, setName] = useState(initialName);
  const [periodFrom, setPeriodFrom] = useState(initialPeriodFrom ?? "");
  const [periodTo, setPeriodTo] = useState(initialPeriodTo ?? "");
  const [collectedToDate, setCollectedToDate] = useState(() =>
    initialCollectedToDateCents > 0 ? (initialCollectedToDateCents / 100).toFixed(2) : "0"
  );
  const [status, setStatus] = useState<"draft" | "final">(initialStatus);
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [externalLock, setExternalLock] = useState(false);
  const [collapsedCategoryIds, setCollapsedCategoryIds] = useState<string[]>([]);
  const [collapsedSectionIds, setCollapsedSectionIds] = useState<string[]>([]);
  const [recapPositiveOnly, setRecapPositiveOnly] = useState(false);
  const [tableFilter, setTableFilter] = useState<"all" | "overrun" | "underrun">("all");
  const [focusedCategoryId, setFocusedCategoryId] = useState<string | null>(null);
  const [layoutEditMode, setLayoutEditMode] = useState(false);
  const [columnLayout, setColumnLayout] = useState<ColumnLayoutState>(() => defaultColumnLayout());
  const [reviewTarget, setReviewTarget] = useState<"draft" | "final" | null>(null);
  const [constructionBookEntries, setConstructionBookEntries] = useState<Record<string, ConstructionBookLine[]>>({});
  const [activeConstructionItemId, setActiveConstructionItemId] = useState<string | null>(null);
  const [constructionBookDirty, setConstructionBookDirty] = useState(false);
  const [isConstructionBookSaving, setIsConstructionBookSaving] = useState(false);
  const [constructionBookMessage, setConstructionBookMessage] = useState<string | null>(null);
  const [constructionBookError, setConstructionBookError] = useState<string | null>(null);
  const [constructionBookSetupRequired, setConstructionBookSetupRequired] = useState(false);
  const tableRef = useRef<HTMLTableElement | null>(null);
  const categoryRowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

  const [lineState, setLineState] = useState<
    Array<{
      cost_sheet_item_id: string;
      executed_quantity: string;
    }>
  >(
    rows.map((row) => ({
      cost_sheet_item_id: row.cost_sheet_item_id,
      executed_quantity: row.executed_quantity.toString()
    }))
  );

  const [selectedRowIds, setSelectedRowIds] = useState<string[]>(() => {
    const parentIdsWithSubitems = new Set(
      rows
        .filter((row) => row.item_type === "subitem" && row.parent_item_id)
        .map((row) => row.parent_item_id as string)
    );

    return rows
      .filter(
        (row) =>
          (row.item_type === "item" || row.item_type === "subitem") &&
          row.executed_quantity > 0 &&
          !parentIdsWithSubitems.has(row.cost_sheet_item_id)
      )
      .map((row) => row.cost_sheet_item_id);
  });

  const mapById = useMemo(() => {
    const map = new Map<string, { executed_quantity: string }>();
    for (const row of lineState) {
      map.set(row.cost_sheet_item_id, {
        executed_quantity: row.executed_quantity
      });
    }
    return map;
  }, [lineState]);

  const selectedSet = useMemo(() => new Set(selectedRowIds), [selectedRowIds]);
  const collapsedCategorySet = useMemo(
    () => new Set(collapsedCategoryIds),
    [collapsedCategoryIds]
  );
  const collapsedSectionSet = useMemo(
    () => new Set(collapsedSectionIds),
    [collapsedSectionIds]
  );

  useEffect(() => {
    if (!canEditLayout) return;
    try {
      const stored = window.localStorage.getItem(COLUMN_LAYOUT_STORAGE_KEY);
      if (!stored) return;
      setColumnLayout(normalizeColumnLayout(JSON.parse(stored)));
    } catch {
      setColumnLayout(defaultColumnLayout());
    }
  }, [canEditLayout]);

  useEffect(() => {
    if (!canEditLayout) return;
    window.localStorage.setItem(COLUMN_LAYOUT_STORAGE_KEY, JSON.stringify(columnLayout));
  }, [canEditLayout, columnLayout]);

  const computedRows = useMemo(() => {
    // Pragmatic tree inference based on existing item_type + row order.
    const ordered = [...rows].sort((a, b) => a.position - b.position);
    const orderedById = new Map(ordered.map((row) => [row.cost_sheet_item_id, row]));
    const subitemChildIdsByParent = new Map<string, string[]>();
    const ancestryByRowId = new Map<
      string,
      { categoryId: string | null; sectionId: string | null }
    >();
    const meta = new Map<
      string,
      { level: RowLevel; categoryId: string | null; sectionId: string | null }
    >();

    let currentCategoryId: string | null = null;
    let currentSectionId: string | null = null;
    let currentItemId: string | null = null;

    for (const row of ordered) {
      const level = toLevel(row.item_type);
      let categoryId: string | null = currentCategoryId;
      let sectionId: string | null = currentSectionId;

      if (level === 1) {
        currentCategoryId = row.cost_sheet_item_id;
        currentSectionId = null;
        currentItemId = null;
        categoryId = row.cost_sheet_item_id;
        sectionId = null;
      } else if (level === 2) {
        currentSectionId = row.cost_sheet_item_id;
        currentItemId = null;
        // Some legacy sheets start directly with section rows.
        categoryId = currentCategoryId ?? row.cost_sheet_item_id;
        sectionId = row.cost_sheet_item_id;
      } else if (level === 3) {
        currentItemId = row.cost_sheet_item_id;
        categoryId = currentCategoryId ?? currentSectionId;
        sectionId = currentSectionId;
      } else {
        const parent = row.parent_item_id
          ? ancestryByRowId.get(row.parent_item_id)
          : null;
        if (row.parent_item_id) {
          const existing = subitemChildIdsByParent.get(row.parent_item_id) ?? [];
          existing.push(row.cost_sheet_item_id);
          subitemChildIdsByParent.set(row.parent_item_id, existing);
        }
        if (parent) {
          categoryId = parent.categoryId;
          sectionId = parent.sectionId;
        }
        if (!parent) {
          categoryId = currentCategoryId ?? currentSectionId;
          sectionId = currentSectionId;
        }
      }

      meta.set(row.cost_sheet_item_id, { level, categoryId, sectionId });
      ancestryByRowId.set(row.cost_sheet_item_id, { categoryId, sectionId });
    }

    return ordered.map((row) => {
      const local = mapById.get(row.cost_sheet_item_id);
      const entry = meta.get(row.cost_sheet_item_id);
      const level = entry?.level ?? 3;
      const categoryId = entry?.categoryId ?? null;
      const sectionId = entry?.sectionId ?? null;
      const childSubitemIds = subitemChildIdsByParent.get(row.cost_sheet_item_id) ?? [];
      const hasSubitems = level === 3 && childSubitemIds.length > 0;
      const isEditable = (level === 3 || level === 4) && !hasSubitems;
      const isSelected = isEditable
        ? selectedSet.has(row.cost_sheet_item_id)
        : hasSubitems
          ? childSubitemIds.some((childId) => selectedSet.has(childId))
          : false;
      const enteredExecuted = Math.max(0, parseNum(local?.executed_quantity ?? "0"));
      const unitPrice = Math.max(0, row.boq_unit_price);

      // Parent "item" rows with A/B/C children become auto rows without direct inputs.
      const currentExecuted = isEditable
        ? isSelected
          ? enteredExecuted
          : 0
        : hasSubitems
          ? childSubitemIds.reduce((acc, childId) => {
              if (!selectedSet.has(childId)) return acc;
              const childLocal = mapById.get(childId);
              const childQty = Math.max(0, parseNum(childLocal?.executed_quantity ?? "0"));
              return acc + childQty;
            }, 0)
          : 0;
      const remaining = Math.max(
        0,
        row.total_quantity -
          (isEditable
            ? (isSelected ? currentExecuted : row.already_executed)
            : hasSubitems
              ? currentExecuted
              : row.already_executed)
      );
      const currentSituationDelta =
        isEditable && isSelected ? currentExecuted - row.already_executed : 0;

      const lineTotalCents =
        isEditable && isSelected ? roundToCents(currentExecuted * unitPrice) : 0;

      const displayLineTotalCents = hasSubitems
        ? childSubitemIds.reduce((acc, childId) => {
            if (!selectedSet.has(childId)) return acc;
            const childRow = orderedById.get(childId);
            if (!childRow) return acc;
            const childLocal = mapById.get(childId);
            const childQty = Math.max(0, parseNum(childLocal?.executed_quantity ?? "0"));
            const childUnitPrice = Math.max(0, childRow.boq_unit_price);
            return acc + roundToCents(childQty * childUnitPrice);
          }, 0)
        : lineTotalCents;

      // Situation rows are cumulative to date, so variance compares against total planned qty.
      const overrunQuantity =
        isSelected && !hasSubitems ? Math.max(0, currentExecuted - row.total_quantity) : 0;
      const underrunQuantity =
        isSelected && !hasSubitems ? Math.max(0, row.total_quantity - currentExecuted) : 0;

      const hasCategoryChildren =
        level === 1 &&
        ordered.some((candidate) => {
          const candidateMeta = meta.get(candidate.cost_sheet_item_id);
          return (
            candidate.cost_sheet_item_id !== row.cost_sheet_item_id &&
            (candidateMeta?.categoryId ?? null) === row.cost_sheet_item_id &&
            (candidateMeta?.level ?? 0) > 1
          );
        });

      const hasSectionChildren =
        level === 2 &&
        ordered.some((candidate) => {
          const candidateMeta = meta.get(candidate.cost_sheet_item_id);
          return (
            candidate.cost_sheet_item_id !== row.cost_sheet_item_id &&
            (candidateMeta?.sectionId ?? null) === row.cost_sheet_item_id &&
            (candidateMeta?.level ?? 0) > 2
          );
        });

      const isVisibleByCategory =
        level === 1
          ? true
          : !categoryId || !collapsedCategorySet.has(categoryId);
      const isVisibleBySection =
        level <= 2
          ? true
          : !sectionId || !collapsedSectionSet.has(sectionId);

      const canToggle = hasCategoryChildren || hasSectionChildren;

      return {
        ...row,
        level,
        categoryId,
        sectionId,
        isEditable,
        hasSubitems,
        canToggle,
        isVisible: isVisibleByCategory && isVisibleBySection,
        isSelected,
        remaining,
        overrunQuantity,
        underrunQuantity,
        currentExecuted,
        currentSituationDelta,
        currentUnitPrice: unitPrice,
        lineTotalCents,
        displayLineTotalCents
      };
    });
  }, [rows, mapById, selectedSet, collapsedCategorySet, collapsedSectionSet]);

  const level1Ids = useMemo(
    () =>
      computedRows
        .filter((row) => row.level === 1 && row.canToggle)
        .map((row) => row.cost_sheet_item_id),
    [computedRows]
  );

  const level2Ids = useMemo(
    () =>
      computedRows
        .filter((row) => row.level === 2 && row.canToggle)
        .map((row) => row.cost_sheet_item_id),
    [computedRows]
  );

  const selectableRows = useMemo(
    () => computedRows.filter((row) => row.isEditable),
    [computedRows]
  );

  const selectedCount = useMemo(
    () => computedRows.filter((row) => row.isEditable && row.isSelected).length,
    [computedRows]
  );

  const overrunCount = useMemo(
    () =>
      computedRows.filter(
        (row) => row.isEditable && row.isSelected && row.overrunQuantity > 0
      ).length,
    [computedRows]
  );

  const underrunCount = useMemo(
    () =>
      computedRows.filter(
        (row) => row.isEditable && row.isSelected && row.underrunQuantity > 0
      ).length,
    [computedRows]
  );

  const overrunAmountCents = useMemo(
    () =>
      computedRows.reduce((acc, row) => {
        if (!row.isEditable || !row.isSelected || row.overrunQuantity <= 0) return acc;
        return acc + roundToCents(row.overrunQuantity * row.currentUnitPrice);
      }, 0),
    [computedRows]
  );

  const underrunAmountCents = useMemo(
    () =>
      computedRows.reduce((acc, row) => {
        if (!row.isEditable || !row.isSelected || row.underrunQuantity <= 0) return acc;
        return acc + roundToCents(row.underrunQuantity * row.currentUnitPrice);
      }, 0),
    [computedRows]
  );

  const categoryLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of computedRows) {
      const label = `${row.code ? `${row.code} ` : ""}${row.description}`.trim();
      if (row.level === 1) {
        map.set(row.cost_sheet_item_id, label);
      } else if (row.level === 2 && row.categoryId === row.cost_sheet_item_id) {
        // Fallback for sheets without explicit level-1 category rows.
        map.set(row.cost_sheet_item_id, label);
      }
    }
    return map;
  }, [computedRows]);

  const categoryTotalsCents = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of computedRows) {
      if (!row.isEditable || !row.isSelected) continue;
      const categoryId = row.categoryId;
      if (!categoryId) continue;
      map.set(categoryId, (map.get(categoryId) ?? 0) + row.lineTotalCents);
    }
    return map;
  }, [computedRows]);

  const recapRows = useMemo(
    () => {
      const orderedCategoryIds: string[] = [];
      const seen = new Set<string>();

      for (const row of computedRows) {
        const categoryId =
          row.level === 1 ? row.cost_sheet_item_id : row.categoryId;
        if (!categoryId || seen.has(categoryId)) continue;
        seen.add(categoryId);
        orderedCategoryIds.push(categoryId);
      }

      return orderedCategoryIds.map((categoryId) => ({
        categoryId,
        label: categoryLabelById.get(categoryId) ?? "Kategorija",
        totalCents: categoryTotalsCents.get(categoryId) ?? 0
      }));
    },
    [computedRows, categoryLabelById, categoryTotalsCents]
  );

  const sectionIdsByCategory = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const row of computedRows) {
      if (row.level !== 2 || !row.categoryId) continue;
      const list = map.get(row.categoryId) ?? [];
      list.push(row.cost_sheet_item_id);
      map.set(row.categoryId, list);
    }
    return map;
  }, [computedRows]);

  const filteredRecapRows = useMemo(
    () => (recapPositiveOnly ? recapRows.filter((row) => row.totalCents > 0) : recapRows),
    [recapRows, recapPositiveOnly]
  );

  const visibleRows = useMemo(() => computedRows.filter((row) => row.isVisible), [computedRows]);

  const filteredVisibleRows = useMemo(() => {
    if (tableFilter === "all") return visibleRows;

    const rowsById = new Map(
      visibleRows.map((row) => [row.cost_sheet_item_id, row])
    );
    const keepIds = new Set<string>();

    for (const row of visibleRows) {
      if (!row.isEditable || !row.isSelected) continue;
      const isMatch =
        tableFilter === "overrun"
          ? row.overrunQuantity > 0
          : row.underrunQuantity > 0;
      if (!isMatch) continue;

      keepIds.add(row.cost_sheet_item_id);
      if (row.categoryId) keepIds.add(row.categoryId);
      if (row.sectionId) keepIds.add(row.sectionId);

      let parentId = row.parent_item_id;
      while (parentId) {
        keepIds.add(parentId);
        parentId = rowsById.get(parentId)?.parent_item_id ?? null;
      }
    }

    return visibleRows.filter((row) => keepIds.has(row.cost_sheet_item_id));
  }, [visibleRows, tableFilter]);

  const visibleCategoryTotalsCents = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of filteredVisibleRows) {
      if (!row.isEditable || !row.isSelected) continue;
      const categoryId = row.categoryId;
      if (!categoryId) continue;
      map.set(categoryId, (map.get(categoryId) ?? 0) + row.lineTotalCents);
    }
    return map;
  }, [filteredVisibleRows]);

  const visibleTableRows = useMemo(() => {
    const rowsWithSubtotal: Array<
      | { kind: "item"; row: ComputedRow }
      | { kind: "subtotal"; categoryId: string; label: string; totalCents: number }
    > = [];

    for (let index = 0; index < filteredVisibleRows.length; index += 1) {
      const row = filteredVisibleRows[index];
      rowsWithSubtotal.push({ kind: "item", row });

      const currentCategoryId =
        row.level === 1 ? row.cost_sheet_item_id : row.categoryId;
      if (!currentCategoryId) continue;

      const nextRow = filteredVisibleRows[index + 1];
      const nextCategoryId = nextRow
        ? nextRow.level === 1
          ? nextRow.cost_sheet_item_id
          : nextRow.categoryId
        : null;

      if (nextCategoryId !== currentCategoryId) {
        rowsWithSubtotal.push({
          kind: "subtotal",
          categoryId: currentCategoryId,
          label: categoryLabelById.get(currentCategoryId) ?? "Kategorija",
          totalCents: visibleCategoryTotalsCents.get(currentCategoryId) ?? 0
        });
      }
    }

    return rowsWithSubtotal;
  }, [filteredVisibleRows, categoryLabelById, visibleCategoryTotalsCents]);

  const constructionBookRows = useMemo(
    () =>
      computedRows.filter(
        (row) =>
          row.isEditable &&
          row.isSelected &&
          row.currentSituationDelta > 0.0001
      ),
    [computedRows]
  );

  const activeConstructionRow = useMemo(
    () =>
      constructionBookRows.find(
        (row) => row.cost_sheet_item_id === activeConstructionItemId
      ) ?? constructionBookRows[0] ?? null,
    [activeConstructionItemId, constructionBookRows]
  );

  const activeConstructionLines = useMemo(() => {
    if (!activeConstructionRow) return [];
    const saved = constructionBookEntries[activeConstructionRow.cost_sheet_item_id];
    return saved?.length ? saved : [createProofLine(activeConstructionRow.currentSituationDelta)];
  }, [activeConstructionRow, constructionBookEntries]);

  const activeConstructionTotal = useMemo(
    () =>
      activeConstructionLines.reduce(
        (acc, line) => acc + calculateProofLineQuantity(line),
        0
      ),
    [activeConstructionLines]
  );

  const situationTotalCents = useMemo(
    () =>
      computedRows.reduce(
        (acc, row) => (row.isEditable && row.isSelected ? acc + row.lineTotalCents : acc),
        0
      ),
    [computedRows]
  );
  const collectedToDateCents = useMemo(() => {
    return roundToCents(Math.max(0, parseNum(collectedToDate || "0")));
  }, [collectedToDate]);
  const toBillCents = Math.max(0, situationTotalCents - collectedToDateCents);
  const overCollectedCents = Math.max(0, collectedToDateCents - situationTotalCents);

  const overrunSharePct =
    situationTotalCents > 0 ? (overrunAmountCents / situationTotalCents) * 100 : 0;
  const underrunSharePct =
    situationTotalCents > 0 ? (underrunAmountCents / situationTotalCents) * 100 : 0;
  const varianceBalanceCents = overrunAmountCents - underrunAmountCents;

  const totalBoqValueCents = useMemo(() => {
    return computedRows.reduce((acc, row) => {
      if (!row.isEditable) return acc;
      return acc + roundToCents(row.total_quantity * row.boq_unit_price);
    }, 0);
  }, [computedRows]);

  const cumulativeExecutedValueCents = useMemo(() => {
    return computedRows.reduce((acc, row) => {
      if (!row.isEditable || !row.isSelected) return acc;
      const cumulativeQty = Math.min(row.total_quantity, row.currentExecuted);
      return acc + roundToCents(cumulativeQty * row.boq_unit_price);
    }, 0);
  }, [computedRows]);

  const progressPct =
    totalBoqValueCents > 0
      ? Math.min(100, (cumulativeExecutedValueCents / totalBoqValueCents) * 100)
      : 0;

  const isFinal = status === "final";
  const isReadOnly = externalLock;
  const reviewItems = useMemo(() => {
    const initialSelectedIds = new Set(
      rows
        .filter(
          (row) =>
            (row.item_type === "item" || row.item_type === "subitem") &&
            row.executed_quantity > 0
        )
        .map((row) => row.cost_sheet_item_id)
    );
    const initialQtyById = new Map(
      rows.map((row) => [row.cost_sheet_item_id, Number(row.executed_quantity ?? 0)])
    );
    const changedRowCount = selectableRows.reduce((acc, row) => {
      const initialSelected = initialSelectedIds.has(row.cost_sheet_item_id);
      const currentSelected = selectedSet.has(row.cost_sheet_item_id);
      const initialQty = initialQtyById.get(row.cost_sheet_item_id) ?? 0;
      const currentQty = row.currentExecuted;
      return initialSelected !== currentSelected || initialQty !== currentQty ? acc + 1 : acc;
    }, 0);
    const nextStatus = reviewTarget ?? status;
    const periodChanged =
      (initialPeriodFrom ?? "") !== periodFrom || (initialPeriodTo ?? "") !== periodTo;
    const nameChanged = initialName.trim() !== name.trim();
    const collectedChanged = initialCollectedToDateCents !== collectedToDateCents;

    return [
      {
        label: "Ciljani status",
        value: status === nextStatus ? nextStatus : `${status} -> ${nextStatus}`,
        tone: status === nextStatus ? "neutral" : nextStatus === "final" ? "warn" : "good"
      },
      {
        label: "Promijenjene stavke",
        value: String(changedRowCount),
        tone: changedRowCount > 0 ? "warn" : "neutral"
      },
      {
        label: "Odabrane stavke",
        value: String(selectedCount),
        tone: selectedCount > 0 ? "good" : "neutral"
      },
      {
        label: "Ukupno situacije",
        value: fromCents(situationTotalCents, amountFormat, currency)
      },
      {
        label: "Za naplatu",
        value: fromCents(toBillCents, amountFormat, currency),
        tone: toBillCents > 0 ? "good" : "neutral"
      },
      {
        label: "Prekoracenja",
        value:
          overrunCount > 0
            ? `${overrunCount} stavki / ${fromCents(overrunAmountCents, amountFormat, currency)}`
            : "Nema",
        tone: overrunCount > 0 ? "warn" : "good"
      },
      {
        label: "Period",
        value: periodChanged ? "Promijenjen" : "Bez promjene",
        tone: periodChanged ? "good" : "neutral"
      },
      {
        label: "Naziv i naplaceno",
        value: nameChanged || collectedChanged ? "Azurirano" : "Bez promjene",
        tone: nameChanged || collectedChanged ? "good" : "neutral"
      }
    ] as Array<{ label: string; value: string; tone?: "neutral" | "warn" | "good" }>;
  }, [amountFormat, currency, initialCollectedToDateCents, initialName, initialPeriodFrom, initialPeriodTo, overrunAmountCents, overrunCount, periodFrom, periodTo, reviewTarget, rows, selectedCount, selectedSet, selectableRows, situationTotalCents, status, toBillCents, collectedToDateCents, name]);
  const visibleColumns = useMemo(
    () => COLUMN_DEFS.filter((column) => columnLayout[column.key].visible),
    [columnLayout]
  );
  const visibleColumnCount = Math.max(visibleColumns.length, 1);
  const amountColumnVisible = columnLayout.amount.visible;
  const tableMinWidth = useMemo(
    () =>
      visibleColumns.reduce((acc, column) => acc + columnLayout[column.key].width, 0) || 960,
    [visibleColumns, columnLayout]
  );

  useKeyboardGridNavigation(tableRef, true);

  useEffect(() => {
    let active = true;

    async function loadConstructionBook() {
      try {
        const response = await fetch(`/api/situations/${certificateId}/construction-book`);
        const payload = (await response.json().catch(() => null)) as
          | {
              entries?: Array<{
                cost_sheet_item_id: string;
                lines: ConstructionBookLine[];
              }>;
              setupRequired?: boolean;
              message?: string;
              error?: string;
            }
          | null;

        if (!active) return;
        if (!response.ok) {
          throw new Error(payload?.error ?? "Neuspjelo učitavanje građevinske knjige.");
        }

        const nextEntries: Record<string, ConstructionBookLine[]> = {};
        for (const entry of payload?.entries ?? []) {
          nextEntries[entry.cost_sheet_item_id] = entry.lines;
        }
        setConstructionBookEntries(nextEntries);
        setConstructionBookSetupRequired(Boolean(payload?.setupRequired));
        if (payload?.setupRequired) {
          setConstructionBookMessage(payload.message ?? "Treba pokrenuti novu migraciju za građevinsku knjigu.");
        }
      } catch (loadError) {
        if (!active) return;
        setConstructionBookError(
          loadError instanceof Error
            ? loadError.message
            : "Neuspjelo učitavanje građevinske knjige."
        );
      }
    }

    void loadConstructionBook();
    return () => {
      active = false;
    };
  }, [certificateId]);

  useEffect(() => {
    if (
      activeConstructionItemId &&
      constructionBookRows.some((row) => row.cost_sheet_item_id === activeConstructionItemId)
    ) {
      return;
    }
    setActiveConstructionItemId(constructionBookRows[0]?.cost_sheet_item_id ?? null);
  }, [activeConstructionItemId, constructionBookRows]);

  function updateLine(
    costSheetItemId: string,
    patch: Partial<{ executed_quantity: string }>
  ) {
    setHasUnsavedChanges(true);
    setLineState((prev) =>
      prev.map((row) =>
        row.cost_sheet_item_id === costSheetItemId ? { ...row, ...patch } : row
      )
    );
  }

  function toggleRowSelection(costSheetItemId: string, checked: boolean) {
    if (isReadOnly) return;
    setHasUnsavedChanges(true);

    setSelectedRowIds((prev) => {
      if (checked) {
        if (prev.includes(costSheetItemId)) return prev;
        return [...prev, costSheetItemId];
      }
      return prev.filter((id) => id !== costSheetItemId);
    });

    const row = computedRows.find((entry) => entry.cost_sheet_item_id === costSheetItemId);
    if (!row) return;

    if (checked) {
      const defaultQuantity = row.remaining > 0 ? row.remaining : 0;
      updateLine(costSheetItemId, {
        executed_quantity:
          row.currentExecuted > 0 ? String(row.currentExecuted) : String(defaultQuantity)
      });
      return;
    }

    updateLine(costSheetItemId, { executed_quantity: "0" });
  }

  function selectAllRows() {
    if (isReadOnly) return;
    setHasUnsavedChanges(true);
    const allIds = selectableRows.map((row) => row.cost_sheet_item_id);
    setSelectedRowIds(allIds);
    setLineState((prev) =>
      prev.map((row) => {
        const ref = computedRows.find((item) => item.cost_sheet_item_id === row.cost_sheet_item_id);
        if (!ref || !ref.isEditable) return row;
        if (parseNum(row.executed_quantity) > 0) return row;
        const defaultQuantity = ref.remaining > 0 ? ref.remaining : 0;
        return { ...row, executed_quantity: String(defaultQuantity) };
      })
    );
  }

  function clearSelectedRows() {
    if (isReadOnly) return;
    setHasUnsavedChanges(true);
    setSelectedRowIds([]);
    setLineState((prev) =>
      prev.map((row) => ({ ...row, executed_quantity: "0" }))
    );
  }

  function updateConstructionBookLines(
    costSheetItemId: string,
    updater: (lines: ConstructionBookLine[]) => ConstructionBookLine[]
  ) {
    const fallbackRow = constructionBookRows.find(
      (row) => row.cost_sheet_item_id === costSheetItemId
    );
    const fallbackLines = fallbackRow ? [createProofLine(fallbackRow.currentSituationDelta)] : [];
    setConstructionBookEntries((prev) => {
      const current = prev[costSheetItemId]?.length ? prev[costSheetItemId] : fallbackLines;
      return {
        ...prev,
        [costSheetItemId]: updater(current)
      };
    });
    setConstructionBookDirty(true);
    setConstructionBookMessage(null);
    setConstructionBookError(null);
  }

  function updateConstructionBookLine(
    costSheetItemId: string,
    lineId: string,
    patch: Partial<ConstructionBookLine>
  ) {
    updateConstructionBookLines(costSheetItemId, (lines) =>
      lines.map((line) => (line.id === lineId ? { ...line, ...patch } : line))
    );
  }

  function addConstructionBookLine(costSheetItemId: string) {
    updateConstructionBookLines(costSheetItemId, (lines) => [...lines, createProofLine()]);
  }

  function addConstructionBookLines(costSheetItemId: string, count: number) {
    updateConstructionBookLines(costSheetItemId, (lines) => [
      ...lines,
      ...Array.from({ length: Math.max(1, count) }, () => createProofLine())
    ]);
  }

  function removeConstructionBookLine(costSheetItemId: string, lineId: string) {
    updateConstructionBookLines(costSheetItemId, (lines) =>
      lines.filter((line) => line.id !== lineId)
    );
  }

  function applyConstructionTotalToSituation(row: ComputedRow) {
    const nextCumulativeQuantity = row.already_executed + activeConstructionTotal;
    setSelectedRowIds((prev) =>
      prev.includes(row.cost_sheet_item_id) ? prev : [...prev, row.cost_sheet_item_id]
    );
    setLineState((prev) =>
      prev.map((entry) =>
        entry.cost_sheet_item_id === row.cost_sheet_item_id
          ? {
              ...entry,
              executed_quantity: String(Number(nextCumulativeQuantity.toFixed(3)))
            }
          : entry
      )
    );
    setHasUnsavedChanges(true);
    setConstructionBookMessage("Ukupno iz dokaznice je prebačeno u količinu stavke. Spremi situaciju za trajni upis.");
  }

  async function saveConstructionBook() {
    setIsConstructionBookSaving(true);
    setConstructionBookError(null);
    setConstructionBookMessage(null);

    try {
      const entries = Object.entries(constructionBookEntries).map(([costSheetItemId, lines]) => ({
        cost_sheet_item_id: costSheetItemId,
        lines: lines.filter(proofLineHasContent)
      }));

      const response = await fetch(`/api/situations/${certificateId}/construction-book`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries })
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        throw new Error(payload?.error ?? "Neuspjelo spremanje građevinske knjige.");
      }

      setConstructionBookDirty(false);
      setConstructionBookSetupRequired(false);
      setConstructionBookMessage("Građevinska knjiga je spremljena.");
    } catch (saveError) {
      setConstructionBookError(
        saveError instanceof Error
          ? saveError.message
          : "Neuspjelo spremanje građevinske knjige."
      );
    } finally {
      setIsConstructionBookSaving(false);
    }
  }

  function expandAll() {
    setCollapsedCategoryIds([]);
    setCollapsedSectionIds([]);
  }

  function collapseAll() {
    setCollapsedCategoryIds(level1Ids);
    setCollapsedSectionIds(level2Ids);
  }

  function toggleGroup(row: ComputedRow) {
    if (!row.canToggle) return;

    if (row.level === 1) {
      setCollapsedCategoryIds((prev) =>
        prev.includes(row.cost_sheet_item_id)
          ? prev.filter((id) => id !== row.cost_sheet_item_id)
          : [...prev, row.cost_sheet_item_id]
      );
      return;
    }

    if (row.level === 2) {
      setCollapsedSectionIds((prev) =>
        prev.includes(row.cost_sheet_item_id)
          ? prev.filter((id) => id !== row.cost_sheet_item_id)
          : [...prev, row.cost_sheet_item_id]
      );
    }
  }

  function isCollapsed(row: ComputedRow) {
    if (row.level === 1) return collapsedCategorySet.has(row.cost_sheet_item_id);
    if (row.level === 2) return collapsedSectionSet.has(row.cost_sheet_item_id);
    return false;
  }

  function levelBgClass(row: ComputedRow) {
    if (row.level === 1) return "bg-slate-200";
    if (row.level === 2) return "bg-slate-100";
    if (row.level === 4) return "bg-slate-50";
    return "bg-white";
  }

  function selectedRowClass(row: ComputedRow) {
    if (!row.isEditable || !row.isSelected) return "";
    if (Math.abs(row.currentSituationDelta) <= 0.0001) return "";
    return "situation-row-selected";
  }

  function levelPaddingClass(row: ComputedRow) {
    if (row.level === 1) return "pl-1";
    if (row.level === 2) return "pl-6";
    if (row.level === 3) return "pl-12";
    return "pl-16";
  }

  function rowVarianceState(row: ComputedRow) {
    if (row.hasSubitems) return "idle" as const;
    if (!row.isSelected) return "idle" as const;
    if (row.overrunQuantity > 0) return "overrun" as const;
    if (row.underrunQuantity > 0) return "underrun" as const;
    return "balanced" as const;
  }

  function varianceBadgeClass(row: ComputedRow) {
    const state = rowVarianceState(row);
    if (state === "overrun") {
      return "rounded-full border border-emerald-300 bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800";
    }
    if (state === "underrun") {
      return "rounded-full border border-yellow-300 bg-yellow-100 px-2 py-1 text-xs font-semibold text-red-700";
    }
    if (state === "balanced") {
      return "rounded-full border border-emerald-300 bg-white px-2 py-1 text-xs font-semibold text-emerald-700";
    }
    return "small";
  }

  function jumpToCategory(categoryId: string) {
    if (!categoryId) return;

    setTableFilter("all");
    setCollapsedCategoryIds((prev) => prev.filter((id) => id !== categoryId));

    const sectionIds = sectionIdsByCategory.get(categoryId) ?? [];
    if (sectionIds.length > 0) {
      setCollapsedSectionIds((prev) => prev.filter((id) => !sectionIds.includes(id)));
    }

    window.setTimeout(() => {
      const row = categoryRowRefs.current[categoryId];
      if (!row) return;
      row.scrollIntoView({ behavior: "smooth", block: "start" });
      setFocusedCategoryId(categoryId);
      window.setTimeout(() => setFocusedCategoryId(null), 1_600);
    }, 80);
  }

  function updateColumnVisibility(key: ColumnKey, visible: boolean) {
    setColumnLayout((prev) => ({
      ...prev,
      [key]: { ...prev[key], visible }
    }));
  }

  function updateColumnWidth(key: ColumnKey, width: number) {
    const definition = COLUMN_DEFS.find((column) => column.key === key);
    if (!definition) return;
    const nextWidth = Math.max(definition.minWidth, Math.min(definition.maxWidth, width));
    setColumnLayout((prev) => ({
      ...prev,
      [key]: { ...prev[key], width: nextWidth }
    }));
  }

  function resetColumnLayout() {
    setColumnLayout(defaultColumnLayout());
  }

  function getColumnStyle(key: ColumnKey) {
    const width = columnLayout[key].width;
    return {
      width: `${width}px`,
      minWidth: `${width}px`
    };
  }

  function renderHeaderCell(columnKey: ColumnKey) {
    switch (columnKey) {
      case "include":
        return "Include";
      case "description":
        return "Opis stavke";
      case "unit":
        return "JM";
      case "boq_quantity":
        return "BoQ količina";
      case "already_executed":
        return "Već izvedeno";
      case "remaining":
        return "Preostalo";
      case "current_executed":
        return "Izvedeno (ova)";
      case "variance":
        return "Odstupanje";
      case "unit_price":
        return "Jed. cijena";
      case "amount":
        return "Iznos";
      default:
        return "";
    }
  }

  function renderRowCell(row: ComputedRow, columnKey: ColumnKey) {
    const disabledRow = row.isEditable && !row.isSelected;
    const varianceState = rowVarianceState(row);
    const overrun = varianceState === "overrun";
    const underrun = varianceState === "underrun";
    const descriptionPrefix =
      row.level === 4 && row.sub_label ? `${row.sub_label.toUpperCase()}) ` : "";
    const codePrefix = row.code ? `${row.code} ` : "";

    switch (columnKey) {
      case "include":
        return row.isEditable ? (
          <input
            type="checkbox"
            className="h-4 w-4 accent-accent-600"
            checked={row.isSelected}
            disabled={isReadOnly}
            onChange={(e) => toggleRowSelection(row.cost_sheet_item_id, e.target.checked)}
          />
        ) : row.hasSubitems ? (
          <span />
        ) : (
          <button
            type="button"
            className="secondary !px-2 !py-1 text-xs"
            onClick={() => toggleGroup(row)}
            disabled={!row.canToggle}
          >
            {row.canToggle ? (isCollapsed(row) ? "▸" : "▾") : "-"}
          </button>
        );
      case "description":
        return (
          <div className={levelPaddingClass(row)}>
            <p
              className={`${
                row.level <= 2 ? "font-semibold text-slate-900" : "font-medium text-slate-800"
              } ${disabledRow ? "text-slate-500" : ""} ${underrun ? "text-red-700" : ""}`}
            >
              {descriptionPrefix}
              {codePrefix}
              {row.description}
            </p>
          </div>
        );
      case "unit":
        return row.hasSubitems ? "" : row.unit;
      case "boq_quantity":
        return row.hasSubitems ? "" : row.total_quantity.toFixed(2);
      case "already_executed":
        return row.hasSubitems ? "" : row.already_executed.toFixed(2);
      case "remaining":
        return row.hasSubitems ? "" : row.remaining.toFixed(2);
      case "current_executed":
        return row.hasSubitems ? (
          <span />
        ) : row.isEditable ? (
          <input
            inputMode="decimal"
            value={mapById.get(row.cost_sheet_item_id)?.executed_quantity ?? "0"}
            disabled={isReadOnly || !row.isSelected}
            onChange={(e) =>
              updateLine(row.cost_sheet_item_id, {
                executed_quantity: e.target.value
              })
            }
          />
        ) : (
          "-"
        );
      case "variance":
        return row.hasSubitems ? (
          <span />
        ) : row.isSelected ? (
          <span className={varianceBadgeClass(row)}>
            {overrun
              ? `+${row.overrunQuantity.toFixed(2)}`
              : underrun
                ? `-${row.underrunQuantity.toFixed(2)}`
                : "0.00"}
          </span>
        ) : (
          <span className="small">-</span>
        );
      case "unit_price":
        return row.hasSubitems
          ? ""
          : row.isEditable
            ? fromCents(roundToCents(row.currentUnitPrice), amountFormat, currency)
            : "-";
      case "amount":
        return row.hasSubitems
          ? ""
          : row.isEditable
            ? fromCents(row.displayLineTotalCents, amountFormat, currency)
            : "-";
      default:
        return "";
    }
  }

  async function save(nextStatus: "draft" | "final") {
    if (isReadOnly) return;
    setError(null);
    setMessage(null);
    setIsSaving(true);
    try {
      const response = await fetch(`/api/situations/${certificateId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          name: name.trim(),
          period_from: periodFrom || null,
          period_to: periodTo || null,
          status: nextStatus,
          items: computedRows
            .filter((row) => row.isEditable && row.isSelected)
            .map((row) => ({
              cost_sheet_item_id: row.cost_sheet_item_id,
              executed_quantity: row.currentExecuted,
              unit_price: row.currentUnitPrice
            })),
          collected_to_date_cents: collectedToDateCents
        })
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(String(payload?.error ?? "Neuspjelo spremanje situacije."));
      }

      setStatus(nextStatus);
      setHasUnsavedChanges(false);
      const propagatedCertificates = Math.max(0, Number(payload?.propagatedCertificates ?? 0));
      const updatingExistingFinal = status === "final" && nextStatus === "final";
      const successMessage =
        nextStatus === "final"
          ? updatingExistingFinal
            ? "Final situacija je ažurirana."
            : "Situacija je zaključena (final)."
          : "Situacija je spremljena.";
      const fullSuccessMessage = `${successMessage}${propagationMessage(propagatedCertificates)}`;
      setMessage(fullSuccessMessage);
      window.dispatchEvent(
        new CustomEvent("gbm:toast", {
          detail: {
            message: fullSuccessMessage
          }
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Greška pri spremanju.");
    } finally {
      setIsSaving(false);
    }
  }

  function requestSave(nextStatus: "draft" | "final") {
    if (isReadOnly) return;
    if (!hasUnsavedChanges && status === nextStatus) {
      void save(nextStatus);
      return;
    }
    setReviewTarget(nextStatus);
  }

  useEffect(() => {
    if (status !== "draft" || isReadOnly) return;
    const timer = window.setInterval(() => {
      if (!hasUnsavedChanges || isSaving || isReadOnly) return;
      save("draft");
    }, 20_000);
    return () => window.clearInterval(timer);
    // save is intentionally excluded to keep a stable autosave ticker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasUnsavedChanges, isSaving, status, isFinal, isReadOnly, name, periodFrom, periodTo, collectedToDate, lineState, selectedRowIds]);

  useEffect(() => {
    let active = true;
    let timer: number | null = null;
    const payload = { resourceType: "situation", resourceId: certificateId };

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
        // Keep editor usable if lock endpoint is unavailable.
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
  }, [certificateId]);

  return (
    <section className="space-y-4">
      <article id="editor-summary" className="rounded-2xl border border-slate-300 bg-white/95 p-4 shadow-card backdrop-blur">
        <div className="row-between items-start">
          <div>
            <h2 className="section-title">Editor situacije</h2>
            <p className="section-subtitle">
              Projekt: {projectName} | Troškovnik: {costSheetName}
            </p>
          </div>
          <div className="row w-full sm:w-auto sm:justify-end">
            <StatusBadge status={status} />
            {!isReadOnly ? (
              isFinal ? (
                <button
                  type="button"
                  className="w-full sm:w-auto"
                  disabled={isSaving}
                  onClick={() => requestSave("final")}
                >
                  {isSaving ? "Spremam..." : "Spremi izmjene (final)"}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="secondary w-full sm:w-auto"
                    disabled={isSaving}
                    onClick={() => requestSave("draft")}
                  >
                    {isSaving ? "Spremam..." : "Spremi draft"}
                  </button>
                  <button
                    type="button"
                    className="w-full sm:w-auto"
                    disabled={isSaving}
                    onClick={() => requestSave("final")}
                  >
                    Zaključi (final)
                  </button>
                </>
              )
            ) : null}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-8">
          <label className="field lg:col-span-2">
            <span>Naziv situacije</span>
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
            <span>Period od</span>
            <input
              type="date"
              value={periodFrom}
              onChange={(e) => {
                setPeriodFrom(e.target.value);
                setHasUnsavedChanges(true);
              }}
              disabled={isReadOnly}
            />
          </label>
          <label className="field">
            <span>Period do</span>
            <input
              type="date"
              value={periodTo}
              onChange={(e) => {
                setPeriodTo(e.target.value);
                setHasUnsavedChanges(true);
              }}
              disabled={isReadOnly}
            />
          </label>
          <label className="field lg:col-span-2">
            <span>Naplaćeno do sada ({currency})</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={collectedToDate}
              onChange={(e) => {
                setCollectedToDate(e.target.value);
                setHasUnsavedChanges(true);
              }}
              disabled={isReadOnly}
            />
          </label>
          <article className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Ukupno</p>
            <p className="text-lg font-semibold text-slate-900">
              {fromCents(situationTotalCents, amountFormat, currency)}
            </p>
          </article>
          <article className="rounded-xl border border-blue-300 bg-blue-50 p-3">
            <p className="kpi-label text-blue-700">Za naplatu (ova PS)</p>
            <p className="text-lg font-semibold text-blue-800">
              {fromCents(toBillCents, amountFormat, currency)}
            </p>
            {overCollectedCents > 0 ? (
              <p className="small text-red-700">
                Naplaćeno više od ukupnog: {fromCents(overCollectedCents, amountFormat, currency)}
              </p>
            ) : null}
          </article>
          <article className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="kpi-label">Odabrane stavke</p>
            <p className="text-lg font-semibold text-slate-900">{selectedCount}</p>
          </article>
          <article className="rounded-xl border border-emerald-300 bg-emerald-50 p-3">
            <p className="kpi-label text-emerald-700">Prekoračenje ({currency})</p>
            <p className="text-lg font-semibold text-emerald-800">
              {fromCents(overrunAmountCents, amountFormat, currency)}
            </p>
            <p className="small text-emerald-700">
              {overrunSharePct.toFixed(1)}% od ukupno
            </p>
          </article>
          <article className="rounded-xl border border-yellow-300 bg-yellow-50 p-3">
            <p className="kpi-label text-red-700">Ispod plana ({currency})</p>
            <p className="text-lg font-semibold text-red-700">
              {fromCents(underrunAmountCents, amountFormat, currency)}
            </p>
            <p className="small text-red-700">
              {underrunSharePct.toFixed(1)}% od ukupno
            </p>
          </article>
          <article className="rounded-xl border border-slate-300 bg-slate-50 p-3">
            <p className="kpi-label text-slate-700">Razlika ({currency})</p>
            <p
              className={`text-lg font-semibold ${
                varianceBalanceCents > 0
                  ? "text-emerald-800"
                  : varianceBalanceCents < 0
                    ? "text-red-700"
                    : "text-slate-900"
              }`}
            >
              {fromCents(varianceBalanceCents, amountFormat, currency)}
            </p>
            <p className="small text-slate-600">Prekoračenje minus ispod plana</p>
          </article>
        </div>

        <div className="mt-3 row-between items-start">
          <div className="row w-full">
            <span className="small">Napredak: {progressPct.toFixed(1)}%</span>
            {externalLock ? (
              <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-700">
                Zaključano od drugog korisnika
              </span>
            ) : null}
            {overrunCount > 0 ? (
              <span className="rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                Prekoračenja: {overrunCount} ({fromCents(overrunAmountCents, amountFormat, currency)})
              </span>
            ) : null}
            {underrunCount > 0 ? (
              <span className="rounded-full border border-yellow-300 bg-yellow-100 px-2.5 py-1 text-xs font-semibold text-red-700">
                Ispod plana: {underrunCount} ({fromCents(underrunAmountCents, amountFormat, currency)})
              </span>
            ) : null}
            {hasUnsavedChanges ? (
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-700">
                Unsaved changes
              </span>
            ) : (
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                Sve spremljeno
              </span>
            )}
          </div>
          <div className="row w-full lg:w-auto">
            <label className="field !mb-0 w-full sm:min-w-[220px]">
              <span>Filter stavki</span>
              <select
                value={tableFilter}
                onChange={(e) =>
                  setTableFilter(
                    e.target.value === "overrun" || e.target.value === "underrun"
                      ? e.target.value
                      : "all"
                  )
                }
              >
                <option value="all">Sve stavke</option>
                <option value="overrun">Samo prekoračenja</option>
                <option value="underrun">Samo ispod plana</option>
              </select>
            </label>
            <button type="button" className="secondary w-full sm:w-auto" onClick={expandAll}>
              Proširi sve
            </button>
            <button type="button" className="secondary w-full sm:w-auto" onClick={collapseAll}>
              Sažmi sve
            </button>
            {!isReadOnly ? (
              <button type="button" className="secondary w-full sm:w-auto" onClick={selectAllRows}>
                Odaberi sve stavke
              </button>
            ) : null}
            {!isReadOnly ? (
              <button type="button" className="secondary w-full sm:w-auto" onClick={clearSelectedRows}>
                Poništi odabir
              </button>
            ) : null}
          </div>
        </div>

        {error ? <p className="danger mt-2">{error}</p> : null}
        {message ? <p className="small mt-2 text-emerald-600">{message}</p> : null}
      </article>

      <article className="rounded-2xl border border-slate-300 bg-white p-4">
        <div className="row-between items-start">
          <div>
            <h3 className="section-title">Rekapitulacija</h3>
            <p className="section-subtitle">
              Sažetak ukupnih iznosa po kategorijama u ovoj situaciji.
            </p>
          </div>
          <div className="row w-full sm:w-auto">
            <button
              type="button"
              className="secondary w-full sm:w-auto"
              onClick={() => setRecapPositiveOnly((prev) => !prev)}
            >
              {recapPositiveOnly ? "Prikaži sve kategorije" : `Prikaži samo > 0 ${currency}`}
            </button>
            <a
              className="button secondary w-full sm:w-auto"
              href={`/api/situations/${certificateId}/recap-export`}
            >
              Export rekapitulacije (Excel)
            </a>
          </div>
        </div>
        <div className="table-wrap mt-3">
          <table className="app-table w-full min-w-[640px]">
            <thead>
              <tr>
                <th>Kategorija</th>
                <th className="text-right">Ukupno</th>
              </tr>
            </thead>
            <tbody>
              {filteredRecapRows.map((row) => (
                <tr key={row.categoryId}>
                  <td>
                    <button
                      type="button"
                      className="recap-category-link"
                      onClick={() => jumpToCategory(row.categoryId)}
                    >
                      {`${row.label.toUpperCase()} UKUPNO:`}
                    </button>
                  </td>
                  <td className="num font-semibold text-slate-900">
                    {fromCents(row.totalCents, amountFormat, currency)}
                  </td>
                </tr>
              ))}
              {filteredRecapRows.length === 0 ? <EmptyTableStateRow colSpan={2} /> : null}
            </tbody>
            <tfoot>
              <tr>
                <td className="font-semibold text-slate-900">Ukupno situacija</td>
                <td className="num font-semibold text-slate-900">
                  {fromCents(situationTotalCents, amountFormat, currency)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </article>

      <article id="editor-table" className="rounded-2xl border border-slate-300 bg-slate-100/80 p-4">
        <div className="row-between mb-3 items-start">
          <div>
            <h3 className="section-title">Tablica stavki</h3>
            <p className="section-subtitle">
              Unos izvedenih količina i pregled obračuna po stavkama.
            </p>
          </div>
          {canEditLayout ? (
            <div className="row w-full sm:w-auto">
              <button
                type="button"
                className="secondary w-full sm:w-auto"
                onClick={() => setLayoutEditMode((prev) => !prev)}
              >
                {layoutEditMode ? "Zatvori edit mode" : "Edit mode tablice"}
              </button>
            </div>
          ) : null}
        </div>
        {canEditLayout && layoutEditMode ? (
          <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="row-between mb-3 items-start">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">Postavke stupaca</h4>
                <p className="small">
                  Admin može sakriti stupce i podesiti njihove širine. Sprema se lokalno na ovom browseru.
                </p>
              </div>
              <button type="button" className="secondary" onClick={resetColumnLayout}>
                Reset layouta
              </button>
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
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
        <div className="table-wrap">
          <table
            ref={tableRef}
            className="app-table"
            style={{ minWidth: `${Math.max(tableMinWidth, 960)}px` }}
          >
            <thead>
              <tr>
                {visibleColumns.length > 0 ? (
                  visibleColumns.map((column) => (
                    <th
                      key={column.key}
                      className={column.align === "right" ? "text-right" : undefined}
                      style={getColumnStyle(column.key)}
                    >
                      {renderHeaderCell(column.key)}
                    </th>
                  ))
                ) : (
                  <th>Stupci</th>
                )}
              </tr>
            </thead>
            <tbody>
              {visibleTableRows.map((entry, index) => {
                if (entry.kind === "subtotal") {
                  if (amountColumnVisible && visibleColumnCount === 1) {
                    return (
                      <tr key={`subtotal-${entry.categoryId}-${index}`} className="bg-slate-900/5">
                        <td className="num font-semibold text-slate-900">
                          {fromCents(entry.totalCents, amountFormat, currency)}
                        </td>
                      </tr>
                    );
                  }
                  if (!amountColumnVisible) {
                    return (
                      <tr key={`subtotal-${entry.categoryId}-${index}`} className="bg-slate-900/5">
                        <td colSpan={visibleColumnCount} className="num font-semibold text-slate-900">
                          {`${entry.label.toUpperCase()} UKUPNO:`}
                        </td>
                      </tr>
                    );
                  }
                  return (
                    <tr key={`subtotal-${entry.categoryId}-${index}`} className="bg-slate-900/5">
                      <td colSpan={Math.max(visibleColumnCount - 1, 1)} className="num font-semibold text-slate-900">
                        {`${entry.label.toUpperCase()} UKUPNO:`}
                      </td>
                      <td className="num font-semibold text-slate-900">
                        {fromCents(entry.totalCents, amountFormat, currency)}
                      </td>
                    </tr>
                  );
                }

                const row = entry.row;
                const disabledRow = row.isEditable && !row.isSelected;
                const varianceState = rowVarianceState(row);
                const overrun = varianceState === "overrun";
                const underrun = varianceState === "underrun";
                const rowClass = [
                  levelBgClass(row),
                  selectedRowClass(row),
                  disabledRow ? "text-slate-500" : "",
                  overrun ? "outline outline-1 outline-emerald-300" : "",
                  underrun ? "bg-yellow-50/90" : "",
                  focusedCategoryId === row.cost_sheet_item_id ? "ring-2 ring-accent-400" : ""
                ]
                  .filter(Boolean)
                  .join(" ");
                const categoryRowRef =
                  row.level === 1 || (row.level === 2 && row.categoryId === row.cost_sheet_item_id)
                    ? (node: HTMLTableRowElement | null) => {
                        const key =
                          row.level === 1 ? row.cost_sheet_item_id : row.categoryId ?? row.cost_sheet_item_id;
                        categoryRowRefs.current[key] = node;
                      }
                    : undefined;

                return (
                  <tr key={row.cost_sheet_item_id} className={rowClass} ref={categoryRowRef}>
                    {visibleColumns.length > 0 ? (
                      visibleColumns.map((column) => (
                        <td
                          key={`${row.cost_sheet_item_id}-${column.key}`}
                          className={
                            column.align === "right"
                              ? `num ${
                                  column.key === "amount"
                                    ? overrun
                                      ? "text-emerald-800"
                                      : underrun
                                        ? "text-red-700"
                                        : ""
                                    : ""
                                }`
                              : undefined
                          }
                          style={getColumnStyle(column.key)}
                        >
                          {renderRowCell(row, column.key)}
                        </td>
                      ))
                    ) : (
                      <td className="small text-slate-500">
                        U edit modu uključi barem jedan stupac za prikaz tablice.
                      </td>
                    )}
                  </tr>
                );
              })}
              {visibleTableRows.length === 0 ? <EmptyTableStateRow colSpan={visibleColumnCount} /> : null}
            </tbody>
            <tfoot>
              <tr>
                {amountColumnVisible && visibleColumnCount === 1 ? (
                  <td className="num font-semibold text-slate-900">
                    {fromCents(situationTotalCents, amountFormat, currency)}
                  </td>
                ) : amountColumnVisible ? (
                  <>
                    <td colSpan={Math.max(visibleColumnCount - 1, 1)} className="num font-semibold text-slate-900">
                      Ukupno situacija
                    </td>
                    <td className="num font-semibold text-slate-900">
                      {fromCents(situationTotalCents, amountFormat, currency)}
                    </td>
                  </>
                ) : (
                  <td colSpan={visibleColumnCount} className="num font-semibold text-slate-900">
                    Ukupno situacija
                  </td>
                )}
              </tr>
            </tfoot>
          </table>
        </div>
      </article>

      <article id="construction-book" className="construction-book-panel">
        <div className="construction-book-header">
          <div>
            <h3 className="section-title">Građevinska knjiga</h3>
            <p className="section-subtitle">
              Dokaznice mjera za stavke koje imaju izvedenu količinu u ovoj situaciji.
            </p>
          </div>
          <div className="construction-book-actions">
            <a
              className="button secondary w-full sm:w-auto"
              href={`/api/situations/${certificateId}/construction-book/export`}
            >
              Export građevinske knjige (Excel)
            </a>
            <button
              type="button"
              className="w-full sm:w-auto"
              disabled={isConstructionBookSaving || constructionBookSetupRequired}
              onClick={() => void saveConstructionBook()}
            >
              {isConstructionBookSaving ? "Spremam..." : "Spremi građevinsku knjigu"}
            </button>
          </div>
        </div>

        {constructionBookError ? <p className="danger mt-2">{constructionBookError}</p> : null}
        {constructionBookMessage ? <p className="small mt-2 text-emerald-700">{constructionBookMessage}</p> : null}

        {constructionBookRows.length > 0 ? (
          <div className="construction-book-layout">
            <aside className="construction-book-sidebar">
              <div className="construction-book-sidebar-head">
                <div>
                  <p className="construction-book-label">Stavke ove situacije</p>
                  <p className="construction-book-count">{constructionBookRows.length} stavki za dokaznicu</p>
                </div>
                {constructionBookDirty ? (
                  <span className="construction-book-status is-dirty">
                    Nespremno
                  </span>
                ) : (
                  <span className="construction-book-status is-saved">
                    Spremljeno
                  </span>
                )}
              </div>
              <div className="construction-book-item-list">
                {constructionBookRows.map((row) => {
                  const selected = row.cost_sheet_item_id === activeConstructionRow?.cost_sheet_item_id;
                  const total = (constructionBookEntries[row.cost_sheet_item_id] ?? []).reduce(
                    (acc, line) => acc + calculateProofLineQuantity(line),
                    0
                  );
                  return (
                    <button
                      key={row.cost_sheet_item_id}
                      type="button"
                      className={`construction-book-item ${selected ? "is-active" : ""}`}
                      onClick={() => setActiveConstructionItemId(row.cost_sheet_item_id)}
                    >
                      <span className="construction-book-item-title">
                        {`${row.code ? `${row.code} ` : ""}${row.sub_label ? `${row.sub_label.toUpperCase()}) ` : ""}${row.description}`.trim()}
                      </span>
                      <span className="construction-book-item-meta">
                        <span>Ova PS: {formatQuantity(row.currentSituationDelta)} {row.unit}</span>
                        {total > 0 ? <span>Dokaznica: {formatQuantity(total)} {row.unit}</span> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>

            {activeConstructionRow ? (
              <div className="construction-book-workspace">
                <div className="construction-book-detail-head">
                  <div className="min-w-0">
                    <p className="construction-book-detail-code">
                      {activeConstructionRow.code ? activeConstructionRow.code : activeConstructionRow.sub_label ? activeConstructionRow.sub_label.toUpperCase() : "Stavka"}
                    </p>
                    <h4 className="construction-book-detail-title">
                      {`${activeConstructionRow.sub_label ? `${activeConstructionRow.sub_label.toUpperCase()}) ` : ""}${activeConstructionRow.description}`.trim()}
                    </h4>
                  </div>
                  <div className="construction-book-detail-actions">
                    <button
                      type="button"
                      className="secondary w-full sm:w-auto"
                      onClick={() => addConstructionBookLine(activeConstructionRow.cost_sheet_item_id)}
                    >
                      Dodaj red
                    </button>
                    <button
                      type="button"
                      className="secondary w-full sm:w-auto"
                      onClick={() => addConstructionBookLines(activeConstructionRow.cost_sheet_item_id, 5)}
                    >
                      Dodaj 5 redova
                    </button>
                    <button
                      type="button"
                      className="secondary w-full sm:w-auto"
                      onClick={() => applyConstructionTotalToSituation(activeConstructionRow)}
                    >
                      Primijeni u stavku
                    </button>
                  </div>
                </div>

                <div className="construction-book-metrics">
                  <article>
                    <span>Količina ove situacije</span>
                    <strong>{formatQuantity(activeConstructionRow.currentSituationDelta)} {activeConstructionRow.unit}</strong>
                  </article>
                  <article>
                    <span>Ukupno dokaznica</span>
                    <strong>{formatQuantity(activeConstructionTotal)} {activeConstructionRow.unit}</strong>
                  </article>
                  <article>
                    <span>Razlika</span>
                    <strong>
                      {formatQuantity(activeConstructionTotal - activeConstructionRow.currentSituationDelta)} {activeConstructionRow.unit}
                    </strong>
                  </article>
                </div>

                <div className="construction-book-proof-shell">
                  <div className="construction-book-proof-help">
                    Svaka brojčana ćelija može biti broj ili izraz poput 5+5. Ukupno reda računa se kao Broj x Duljina x Širina x Visina.
                  </div>
                  <div className="construction-book-proof-scroll">
                    <table className="construction-book-proof-table">
                      <thead>
                        <tr>
                          <th>Opis dokaznice</th>
                          <th className="text-right">Broj</th>
                          <th className="text-right">Duljina</th>
                          <th className="text-right">Širina</th>
                          <th className="text-right">Visina</th>
                          <th className="text-right">Ukupno</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeConstructionLines.map((line) => {
                          const quantity = calculateProofLineQuantity(line);
                          return (
                            <tr key={line.id}>
                              <td>
                                <input
                                  value={line.description}
                                  placeholder="npr. Zid prizemlje, prostorija 01"
                                  onChange={(e) =>
                                    updateConstructionBookLine(
                                      activeConstructionRow.cost_sheet_item_id,
                                      line.id,
                                      { description: e.target.value }
                                    )
                                  }
                                />
                              </td>
                              <td>
                                <input
                                  className="text-right"
                                  value={line.count}
                                  placeholder="1"
                                  onChange={(e) =>
                                    updateConstructionBookLine(
                                      activeConstructionRow.cost_sheet_item_id,
                                      line.id,
                                      { count: e.target.value }
                                    )
                                  }
                                />
                              </td>
                              <td>
                                <input
                                  className="text-right"
                                  value={line.length}
                                  placeholder="0,00"
                                  onChange={(e) =>
                                    updateConstructionBookLine(
                                      activeConstructionRow.cost_sheet_item_id,
                                      line.id,
                                      { length: e.target.value }
                                    )
                                  }
                                />
                              </td>
                              <td>
                                <input
                                  className="text-right"
                                  value={line.width}
                                  placeholder="0,00"
                                  onChange={(e) =>
                                    updateConstructionBookLine(
                                      activeConstructionRow.cost_sheet_item_id,
                                      line.id,
                                      { width: e.target.value }
                                    )
                                  }
                                />
                              </td>
                              <td>
                                <input
                                  className="text-right"
                                  value={line.height}
                                  placeholder="0,00"
                                  onChange={(e) =>
                                    updateConstructionBookLine(
                                      activeConstructionRow.cost_sheet_item_id,
                                      line.id,
                                      { height: e.target.value }
                                    )
                                  }
                                />
                              </td>
                              <td className="num construction-book-proof-total">
                                {formatQuantity(quantity)}
                              </td>
                              <td className="text-right">
                                <button
                                  type="button"
                                  className="secondary construction-book-remove-btn"
                                  onClick={() =>
                                    removeConstructionBookLine(
                                      activeConstructionRow.cost_sheet_item_id,
                                      line.id
                                    )
                                  }
                                >
                                  Ukloni
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={5} className="text-right font-semibold text-slate-900">
                            Ukupno dokaznica
                          </td>
                          <td className="num construction-book-proof-total">
                            {formatQuantity(activeConstructionTotal)}
                          </td>
                          <td></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="small mt-3">
            Nema stavki s količinom u ovoj situaciji. Odaberi stavku i unesi izvedenu količinu pa će se pojaviti ovdje.
          </p>
        )}
      </article>

      <div className="editor-summary-bar">
        <div className="row-between">
          <div className="row">
            <span className="helper-chip">Ukupno: {fromCents(situationTotalCents, amountFormat, currency)}</span>
            <span className="helper-chip">Odabrano: {selectedCount}</span>
            <span className="helper-chip">Napredak: {progressPct.toFixed(1)}%</span>
            <span className={`helper-chip ${hasUnsavedChanges ? "!border-amber-200 !text-amber-700" : "!border-emerald-200 !text-emerald-700"}`}>
              {hasUnsavedChanges ? "Nespremljene promjene" : "Sve spremljeno"}
            </span>
          </div>
          <div className="row">
            {message ? <span className="small text-emerald-600">{message}</span> : null}
            {!isReadOnly ? (
              isFinal ? (
                <button type="button" onClick={() => requestSave("final")} disabled={isSaving}>
                  {isSaving ? "Spremam..." : "Spremi izmjene"}
                </button>
              ) : (
                <>
                  <button type="button" className="secondary" onClick={() => requestSave("draft")} disabled={isSaving}>
                    {isSaving ? "Spremam..." : "Spremi draft"}
                  </button>
                  <button type="button" onClick={() => requestSave("final")} disabled={isSaving}>
                    Zaključi
                  </button>
                </>
              )
            ) : null}
          </div>
        </div>
      </div>

      <ReviewSaveDialog
        open={reviewTarget !== null}
        title="Provjeri promjene na situaciji"
        subtitle="Ručni save sada ide kroz sažetak količina, statusa i iznosa prije potvrde."
        confirmLabel={reviewTarget === "final" ? "Potvrdi final" : "Potvrdi spremanje"}
        items={reviewItems}
        busy={isSaving}
        onCancel={() => setReviewTarget(null)}
        onConfirm={() => {
          const target = reviewTarget;
          setReviewTarget(null);
          if (!target) return;
          void save(target);
        }}
      />

      <article className="card space-y-3">
        <div>
          <h3 className="section-title">Pomoć za unos</h3>
          <p className="section-subtitle">Kako zadržati fokus na stvarno važnim stavkama u situaciji.</p>
        </div>
        <div className="guide-grid">
          <article className="guide-card">
            <p className="page-focus-title">Filteri</p>
            <p className="mt-1 text-sm text-slate-700">
              Koristi `Samo prekoračenja` i `Samo ispod plana` kad želiš riješiti odstupanja bez šuma.
            </p>
          </article>
          <article className="guide-card">
            <p className="page-focus-title">Odabir</p>
            <p className="mt-1 text-sm text-slate-700">
              Odaberi samo redove koje stvarno obračunavaš. Time tablica ostaje lakša za čitanje i provjeru.
            </p>
          </article>
          <article className="guide-card">
            <p className="page-focus-title">Sticky sažetak</p>
            <p className="mt-1 text-sm text-slate-700">
              Sažetak pri dnu drži ukupno, napredak i save akcije stalno vidljivima tijekom skrolanja.
            </p>
          </article>
        </div>
      </article>
    </section>
  );
}
