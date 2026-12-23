"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import {
  materialIconEmoji,
  materialIconLabel,
  materialIconOrder,
  normalizeMaterialIconKey
} from "@/lib/material-icons";
import { formatAmount, formatMoney, type AmountFormat } from "@/lib/utils/money";

type ItemType = "category" | "section" | "item" | "subitem";

type EstimateRow = {
  id: string;
  itemType: ItemType;
  isLeaf: boolean;
  displayCode: string;
  description: string;
  unit: string;
  plannedQty: number;
  unitPrice: number;
  plannedAmount: number;
  materialCatalogId: string;
  materialQuantity: number;
  materialUnitPrice: number;
  materialCost: number;
  laborCost: number;
  predictedTotalCost: number;
  predictedMargin: number;
  note: string;
};

type MaterialOption = {
  id: string;
  name: string;
  icon: string;
  unit: string;
  unitPrice: number;
  isActive: boolean;
};

type ColumnKey =
  | "code"
  | "description"
  | "unit"
  | "planned_qty"
  | "unit_price"
  | "planned_amount"
  | "material"
  | "material_qty"
  | "material_unit_price"
  | "material_cost"
  | "labor_cost"
  | "predicted_total"
  | "predicted_margin"
  | "note";

type ColumnWidthState = Record<ColumnKey, number>;
type ColumnVisibilityState = Record<ColumnKey, boolean>;
type RowEditState = {
  materialCatalogId: string;
  materialQuantityInput: string;
  laborCostInput: string;
  note: string;
};
type AutosaveState = "idle" | "pending" | "saving" | "saved" | "error";
type AutosaveItemPayload = {
  itemId: string;
  materialCatalogId: string | null;
  materialQuantity: number | null;
  laborCost: number;
  note: string | null;
};

const LAYOUT_STORAGE_KEY = "gbm.estimates.column-widths.v1";
const VISIBILITY_STORAGE_KEY = "gbm.estimates.column-visibility.v1";
const AUTOSAVE_DELAY_MS = 800;

const NON_HIDEABLE_COLUMNS: ColumnKey[] = ["code", "description"];

const COLUMN_DEFS: Array<{
  key: ColumnKey;
  label: string;
  minWidth: number;
  maxWidth: number;
  defaultWidth: number;
  rightAlign?: boolean;
}> = [
  { key: "code", label: "R.B.", minWidth: 88, maxWidth: 180, defaultWidth: 100 },
  { key: "description", label: "Opis stavke", minWidth: 280, maxWidth: 980, defaultWidth: 520 },
  { key: "unit", label: "JM", minWidth: 80, maxWidth: 180, defaultWidth: 92 },
  { key: "planned_qty", label: "Plan kolicina", minWidth: 120, maxWidth: 260, defaultWidth: 140, rightAlign: true },
  { key: "unit_price", label: "Jed. cijena", minWidth: 120, maxWidth: 260, defaultWidth: 136, rightAlign: true },
  { key: "planned_amount", label: "Plan prihod", minWidth: 130, maxWidth: 300, defaultWidth: 150, rightAlign: true },
  { key: "material", label: "Materijal", minWidth: 220, maxWidth: 560, defaultWidth: 280 },
  { key: "material_qty", label: "Kol. materijala", minWidth: 135, maxWidth: 300, defaultWidth: 150, rightAlign: true },
  { key: "material_unit_price", label: "Cijena mat./JM", minWidth: 135, maxWidth: 300, defaultWidth: 150, rightAlign: true },
  {
    key: "material_cost",
    label: "Trosak materijala (auto)",
    minWidth: 160,
    maxWidth: 340,
    defaultWidth: 180,
    rightAlign: true
  },
  { key: "labor_cost", label: "Trosak radnika", minWidth: 130, maxWidth: 300, defaultWidth: 150, rightAlign: true },
  { key: "predicted_total", label: "Ukupni predv. trosak", minWidth: 160, maxWidth: 340, defaultWidth: 186, rightAlign: true },
  { key: "predicted_margin", label: "Predv. marza", minWidth: 140, maxWidth: 300, defaultWidth: 160, rightAlign: true },
  { key: "note", label: "Napomena", minWidth: 180, maxWidth: 420, defaultWidth: 220 }
];

function defaultColumnWidths(): ColumnWidthState {
  return Object.fromEntries(
    COLUMN_DEFS.map((column) => [column.key, column.defaultWidth])
  ) as ColumnWidthState;
}

function defaultColumnVisibility(): ColumnVisibilityState {
  return Object.fromEntries(COLUMN_DEFS.map((column) => [column.key, true])) as ColumnVisibilityState;
}

function normalizeColumnWidths(raw: unknown): ColumnWidthState {
  const defaults = defaultColumnWidths();
  if (!raw || typeof raw !== "object") return defaults;
  const source = raw as Record<string, unknown>;
  const next = { ...defaults };
  for (const column of COLUMN_DEFS) {
    const widthRaw = Number(source[column.key]);
    if (!Number.isFinite(widthRaw)) continue;
    next[column.key] = Math.max(column.minWidth, Math.min(column.maxWidth, widthRaw));
  }
  return next;
}

function normalizeColumnVisibility(raw: unknown): ColumnVisibilityState {
  const defaults = defaultColumnVisibility();
  if (!raw || typeof raw !== "object") return defaults;
  const source = raw as Record<string, unknown>;
  const next = { ...defaults };
  for (const column of COLUMN_DEFS) {
    if (source[column.key] === true || source[column.key] === false) {
      next[column.key] = source[column.key] as boolean;
    }
  }
  for (const key of NON_HIDEABLE_COLUMNS) {
    next[key] = true;
  }
  return next;
}

function levelPadding(itemType: ItemType) {
  if (itemType === "category") return "pl-1";
  if (itemType === "section") return "pl-6";
  if (itemType === "subitem") return "pl-14";
  return "pl-10";
}

function rowColorClass(itemType: ItemType) {
  if (itemType === "category") return "cost-row-category";
  if (itemType === "section") return "cost-row-section";
  if (itemType === "subitem") return "cost-row-subitem";
  return "cost-row-item";
}

function toNonNegativeNumber(raw: string) {
  const normalized = String(raw ?? "").trim().replace(",", ".");
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function round3(value: number) {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function CostSheetEstimatesTable({
  projectId,
  costSheetId,
  rows,
  materialCatalog,
  amountFormat,
  currency
}: {
  projectId: string;
  costSheetId: string;
  rows: EstimateRow[];
  materialCatalog: MaterialOption[];
  amountFormat: AmountFormat;
  currency: string;
}) {
  const [layoutEditMode, setLayoutEditMode] = useState(false);
  const [columnWidths, setColumnWidths] = useState<ColumnWidthState>(() => defaultColumnWidths());
  const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>(() =>
    defaultColumnVisibility()
  );
  const rowDefaultsById = useMemo(() => {
    const next: Record<string, RowEditState> = {};
    for (const row of rows) {
      if (!row.isLeaf) continue;
      next[row.id] = {
        materialCatalogId: row.materialCatalogId,
        materialQuantityInput: row.materialQuantity.toFixed(3),
        laborCostInput: row.laborCost.toFixed(2),
        note: row.note
      };
    }
    return next;
  }, [rows]);
  const [rowEdits, setRowEdits] = useState<Record<string, RowEditState>>({});
  const [autosaveState, setAutosaveState] = useState<AutosaveState>("idle");
  const [autosaveMessage, setAutosaveMessage] = useState("Autosave nakon svake promjene je ukljucen.");
  const saveTimerRef = useRef<number | null>(null);
  const inFlightHashRef = useRef<string | null>(null);
  const lastSavedHashRef = useRef<string | null>(null);
  const latestPayloadRef = useRef<AutosaveItemPayload[]>([]);
  const latestHashRef = useRef("");

  useEffect(() => {
    setRowEdits(rowDefaultsById);
  }, [rowDefaultsById]);

  useEffect(() => {
    try {
      const storedWidths = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
      const storedVisibility = window.localStorage.getItem(VISIBILITY_STORAGE_KEY);
      if (storedWidths) {
        setColumnWidths(normalizeColumnWidths(JSON.parse(storedWidths)));
      }
      if (storedVisibility) {
        setColumnVisibility(normalizeColumnVisibility(JSON.parse(storedVisibility)));
      }
    } catch {
      setColumnWidths(defaultColumnWidths());
      setColumnVisibility(defaultColumnVisibility());
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(columnWidths));
  }, [columnWidths]);

  useEffect(() => {
    window.localStorage.setItem(VISIBILITY_STORAGE_KEY, JSON.stringify(columnVisibility));
  }, [columnVisibility]);

  const materialCatalogById = useMemo(() => {
    return new Map(materialCatalog.map((item) => [item.id, item]));
  }, [materialCatalog]);
  const groupedMaterialCatalog = useMemo(() => {
    const sorted = [...materialCatalog].sort((a, b) => {
      const iconRank = materialIconOrder(a.icon) - materialIconOrder(b.icon);
      if (iconRank !== 0) return iconRank;

      const activeRank = Number(b.isActive) - Number(a.isActive);
      if (activeRank !== 0) return activeRank;

      return a.name.localeCompare(b.name, "hr");
    });

    const groups = new Map<
      string,
      { key: string; label: string; items: MaterialOption[] }
    >();
    for (const material of sorted) {
      const key = normalizeMaterialIconKey(material.icon);
      const current = groups.get(key) ?? {
        key,
        label: `${materialIconEmoji(key)} ${materialIconLabel(key)}`,
        items: []
      };
      current.items.push(material);
      groups.set(key, current);
    }
    return Array.from(groups.values()).sort((a, b) => materialIconOrder(a.key) - materialIconOrder(b.key));
  }, [materialCatalog]);

  const visibleColumns = useMemo(
    () => COLUMN_DEFS.filter((column) => columnVisibility[column.key]),
    [columnVisibility]
  );
  const leafRows = useMemo(() => rows.filter((row) => row.isLeaf), [rows]);
  const savedPayload = useMemo<AutosaveItemPayload[]>(
    () =>
      leafRows
        .map((row) => {
          const draft = rowDefaultsById[row.id];
          if (!draft) return null;
          const materialCatalogId = String(draft.materialCatalogId ?? "").trim() || null;
          return {
            itemId: row.id,
            materialCatalogId,
            materialQuantity: materialCatalogId ? round3(toNonNegativeNumber(draft.materialQuantityInput)) : null,
            laborCost: round2(toNonNegativeNumber(draft.laborCostInput)),
            note: String(draft.note ?? "").trim() || null
          };
        })
        .filter((item): item is AutosaveItemPayload => item !== null),
    [leafRows, rowDefaultsById]
  );
  const autosavePayload = useMemo<AutosaveItemPayload[]>(
    () =>
      leafRows
        .map((row) => {
          const draft = rowEdits[row.id] ?? rowDefaultsById[row.id];
          if (!draft) return null;
          const materialCatalogId = String(draft.materialCatalogId ?? "").trim() || null;
          return {
            itemId: row.id,
            materialCatalogId,
            materialQuantity: materialCatalogId ? round3(toNonNegativeNumber(draft.materialQuantityInput)) : null,
            laborCost: round2(toNonNegativeNumber(draft.laborCostInput)),
            note: String(draft.note ?? "").trim() || null
          };
        })
        .filter((item): item is AutosaveItemPayload => item !== null),
    [leafRows, rowEdits, rowDefaultsById]
  );
  const savedHash = useMemo(() => JSON.stringify(savedPayload), [savedPayload]);
  const autosaveHash = useMemo(() => JSON.stringify(autosavePayload), [autosavePayload]);

  const tableMinWidth = useMemo(
    () => visibleColumns.reduce((acc, column) => acc + columnWidths[column.key], 0),
    [visibleColumns, columnWidths]
  );

  const money = (value: number) =>
    formatMoney(value, {
      format: amountFormat,
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  const qty = (value: number, fractionDigits = 2) =>
    formatAmount(value, {
      format: amountFormat,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits
    });

  function styleForColumn(key: ColumnKey): CSSProperties {
    return {
      width: `${columnWidths[key]}px`,
      minWidth: `${columnWidths[key]}px`
    };
  }

  function updateColumnWidth(key: ColumnKey, value: number) {
    const def = COLUMN_DEFS.find((column) => column.key === key);
    if (!def) return;
    const next = Math.max(def.minWidth, Math.min(def.maxWidth, value));
    setColumnWidths((prev) => ({ ...prev, [key]: next }));
  }

  function toggleColumnVisibility(key: ColumnKey) {
    if (NON_HIDEABLE_COLUMNS.includes(key)) return;
    setColumnVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function resetLayout() {
    setColumnWidths(defaultColumnWidths());
    setColumnVisibility(defaultColumnVisibility());
  }

  function updateRowEdit(rowId: string, patch: Partial<RowEditState>) {
    setRowEdits((prev) => {
      const base = prev[rowId] ?? rowDefaultsById[rowId];
      if (!base) return prev;
      return {
        ...prev,
        [rowId]: {
          ...base,
          ...patch
        }
      };
    });
  }

  const persistAutosave = useCallback(
    async (payload: AutosaveItemPayload[], hash: string) => {
      if (!costSheetId) return;

      inFlightHashRef.current = hash;
      setAutosaveState("saving");
      setAutosaveMessage("Autosave spremanje u tijeku...");

      try {
        const response = await fetch("/api/cost-sheets/estimates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId,
            costSheetId,
            items: payload
          })
        });

        const result = (await response.json().catch(() => null)) as { error?: string } | null;
        if (!response.ok) {
          throw new Error(String(result?.error ?? "Autosave nije uspio."));
        }

        lastSavedHashRef.current = hash;
        setAutosaveState("saved");
        setAutosaveMessage("Autosave spremljen.");
      } catch (error) {
        const message = error instanceof Error ? error.message : "Autosave nije uspio.";
        setAutosaveState("error");
        setAutosaveMessage(message);
      } finally {
        inFlightHashRef.current = null;
        if (latestHashRef.current !== hash && latestHashRef.current !== lastSavedHashRef.current) {
          if (saveTimerRef.current) {
            window.clearTimeout(saveTimerRef.current);
          }
          setAutosaveState("pending");
          setAutosaveMessage("Promjene cekaju autosave...");
          saveTimerRef.current = window.setTimeout(() => {
            saveTimerRef.current = null;
            if (inFlightHashRef.current) return;
            void persistAutosave(latestPayloadRef.current, latestHashRef.current);
          }, AUTOSAVE_DELAY_MS);
        }
      }
    },
    [costSheetId, projectId]
  );

  useEffect(() => {
    latestPayloadRef.current = autosavePayload;
    latestHashRef.current = autosaveHash;
  }, [autosavePayload, autosaveHash]);

  useEffect(() => {
    lastSavedHashRef.current = savedHash;
    inFlightHashRef.current = null;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    setAutosaveState("idle");
    setAutosaveMessage("Autosave nakon svake promjene je ukljucen.");
  }, [costSheetId, savedHash]);

  useEffect(() => {
    if (!costSheetId || autosavePayload.length === 0) return;
    if (autosaveHash === lastSavedHashRef.current || autosaveHash === inFlightHashRef.current) return;

    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }

    setAutosaveState("pending");
    setAutosaveMessage("Promjene cekaju autosave...");

    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      if (inFlightHashRef.current) return;
      void persistAutosave(autosavePayload, autosaveHash);
    }, AUTOSAVE_DELAY_MS);

    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [autosaveHash, autosavePayload, costSheetId, persistAutosave]);

  useEffect(
    () => () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    },
    []
  );

  const autosaveToneClass =
    autosaveState === "error"
      ? "text-red-700"
      : autosaveState === "saved"
      ? "text-emerald-700"
      : autosaveState === "pending" || autosaveState === "saving"
      ? "text-amber-700"
      : "";

  return (
    <div className="min-w-0 space-y-3">
      <div className="row-between">
        <div className="flex flex-wrap items-center gap-2">
          <p className="small">Boje redova su uskladene s editorom troskovnika.</p>
          <p className={`small ${autosaveToneClass}`}>{autosaveMessage}</p>
        </div>
        <button
          type="button"
          className="secondary"
          onClick={() => setLayoutEditMode((prev) => !prev)}
        >
          {layoutEditMode ? "Zatvori edit tablice" : "Edit tablice"}
        </button>
      </div>

      {layoutEditMode ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="row-between items-start">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">Prikaz i sirine stupaca</h4>
              <p className="small">Postavke su lokalne i pamte se u ovom browseru.</p>
            </div>
            <button type="button" className="secondary" onClick={resetLayout}>
              Reset
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <h5 className="mb-2 text-sm font-semibold text-slate-900">Prikaz stupaca</h5>
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {COLUMN_DEFS.map((column) => {
                const isLocked = NON_HIDEABLE_COLUMNS.includes(column.key);
                return (
                  <label
                    key={`visibility-${column.key}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2"
                  >
                    <span className="text-sm text-slate-800">{column.label}</span>
                    <span className="flex items-center gap-2">
                      {isLocked ? <span className="small">obavezno</span> : null}
                      <input
                        type="checkbox"
                        checked={columnVisibility[column.key]}
                        disabled={isLocked}
                        onChange={() => toggleColumnVisibility(column.key)}
                      />
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {COLUMN_DEFS.map((column) => (
              <div key={column.key} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="row-between">
                  <span className="text-sm font-medium text-slate-800">{column.label}</span>
                  <span className="small">{columnWidths[column.key]}px</span>
                </div>
                <input
                  type="range"
                  min={column.minWidth}
                  max={column.maxWidth}
                  step={4}
                  value={columnWidths[column.key]}
                  onChange={(event) => updateColumnWidth(column.key, Number(event.target.value))}
                />
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="table-wrap max-w-full">
        <table className="app-table" style={{ minWidth: `${Math.max(tableMinWidth, 820)}px` }}>
          <thead>
            <tr>
              {visibleColumns.map((column) => (
                <th
                  key={`head-${column.key}`}
                  style={styleForColumn(column.key)}
                  className={column.rightAlign ? "text-right" : undefined}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              if (!row.isLeaf) {
                return (
                  <tr key={row.id} className={rowColorClass(row.itemType)}>
                    {visibleColumns.map((column) => {
                      if (column.key === "code") {
                        return (
                          <td key={`${row.id}-code`} style={styleForColumn("code")} className="font-semibold text-slate-900">
                            {row.displayCode}
                          </td>
                        );
                      }
                      if (column.key === "description") {
                        return (
                          <td
                            key={`${row.id}-description`}
                            style={styleForColumn("description")}
                            className="font-semibold text-slate-900"
                          >
                            <div className={levelPadding(row.itemType)}>{row.description}</div>
                          </td>
                        );
                      }
                      return <td key={`${row.id}-${column.key}`} style={styleForColumn(column.key)} />;
                    })}
                  </tr>
                );
              }

              const rowDraft = rowEdits[row.id] ?? rowDefaultsById[row.id];
              if (!rowDraft) return null;

              const selectedMaterialId = rowDraft.materialCatalogId;
              const linkedMaterial = selectedMaterialId
                ? materialCatalogById.get(selectedMaterialId)
                : undefined;
              const isMaterialLinked = Boolean(selectedMaterialId && linkedMaterial);
              const linkedMaterialMissing = Boolean(selectedMaterialId) && !linkedMaterial;
              const materialUnitPrice = linkedMaterial?.unitPrice ?? 0;
              const materialQuantity = round3(toNonNegativeNumber(rowDraft.materialQuantityInput));
              const materialCost = isMaterialLinked ? round2(materialQuantity * materialUnitPrice) : 0;
              const laborCost = round2(toNonNegativeNumber(rowDraft.laborCostInput));
              const predictedTotalCost = round2(materialCost + laborCost);
              const predictedMargin = round2(row.plannedAmount - predictedTotalCost);

              return (
                <tr key={row.id} className={rowColorClass(row.itemType)}>
                  {visibleColumns.map((column) => {
                    if (column.key === "code") {
                      return (
                        <td key={`${row.id}-code`} style={styleForColumn("code")}>
                          {row.displayCode}
                          <input type="hidden" name="item_id" value={row.id} />
                          {!columnVisibility.material ? (
                            <input
                              type="hidden"
                              name={`material_catalog_${row.id}`}
                              value={selectedMaterialId}
                            />
                          ) : null}
                          {!columnVisibility.material_qty ? (
                            <input
                              type="hidden"
                              name={`material_qty_${row.id}`}
                              value={rowDraft.materialQuantityInput}
                            />
                          ) : null}
                          {!columnVisibility.labor_cost ? (
                            <input
                              type="hidden"
                              name={`labor_cost_${row.id}`}
                              value={rowDraft.laborCostInput}
                            />
                          ) : null}
                          {!columnVisibility.note ? (
                            <input type="hidden" name={`note_${row.id}`} value={rowDraft.note} />
                          ) : null}
                        </td>
                      );
                    }
                    if (column.key === "description") {
                      return (
                        <td
                          key={`${row.id}-description`}
                          style={styleForColumn("description")}
                          className="font-medium text-slate-900"
                        >
                          <div className={levelPadding(row.itemType)}>{row.description}</div>
                        </td>
                      );
                    }
                    if (column.key === "unit") {
                      return <td key={`${row.id}-unit`} style={styleForColumn("unit")}>{row.unit}</td>;
                    }
                    if (column.key === "planned_qty") {
                      return (
                        <td key={`${row.id}-planned_qty`} style={styleForColumn("planned_qty")} className="num">
                          {qty(row.plannedQty)}
                        </td>
                      );
                    }
                    if (column.key === "unit_price") {
                      return (
                        <td key={`${row.id}-unit_price`} style={styleForColumn("unit_price")} className="num">
                          {money(row.unitPrice)}
                        </td>
                      );
                    }
                    if (column.key === "planned_amount") {
                      return (
                        <td key={`${row.id}-planned_amount`} style={styleForColumn("planned_amount")} className="num">
                          {money(row.plannedAmount)}
                        </td>
                      );
                    }
                    if (column.key === "material") {
                      return (
                        <td key={`${row.id}-material`} style={styleForColumn("material")}>
                          <select
                            name={`material_catalog_${row.id}`}
                            value={selectedMaterialId}
                            onChange={(event) =>
                              updateRowEdit(row.id, { materialCatalogId: event.target.value })
                            }
                          >
                            <option value="">- bez povezivanja -</option>
                            {groupedMaterialCatalog.map((group) => (
                              <optgroup key={`group-${group.key}`} label={group.label}>
                                {group.items.map((material) => (
                                  <option key={material.id} value={material.id}>
                                    {materialIconEmoji(material.icon)} {material.name} ({material.unit || "kom"}) -{" "}
                                    {money(material.unitPrice)}
                                    {!material.isActive ? " [neaktivan]" : ""}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                            {linkedMaterialMissing ? (
                              <option value={selectedMaterialId}>
                                Nepostojeci materijal ({selectedMaterialId})
                              </option>
                            ) : null}
                          </select>
                        </td>
                      );
                    }
                    if (column.key === "material_qty") {
                      return (
                        <td key={`${row.id}-material_qty`} style={styleForColumn("material_qty")} className="num">
                          <input
                            name={`material_qty_${row.id}`}
                            type="number"
                            min="0"
                            step="0.001"
                            value={rowDraft.materialQuantityInput}
                            onChange={(event) =>
                              updateRowEdit(row.id, { materialQuantityInput: event.target.value })
                            }
                          />
                        </td>
                      );
                    }
                    if (column.key === "material_unit_price") {
                      return (
                        <td
                          key={`${row.id}-material_unit_price`}
                          style={styleForColumn("material_unit_price")}
                          className="num"
                        >
                          {isMaterialLinked ? money(materialUnitPrice) : "-"}
                        </td>
                      );
                    }
                    if (column.key === "material_cost") {
                      return (
                        <td key={`${row.id}-material_cost`} style={styleForColumn("material_cost")} className="num">
                          <span className="font-semibold text-slate-900">
                            {isMaterialLinked ? money(materialCost) : "-"}
                          </span>
                        </td>
                      );
                    }
                    if (column.key === "labor_cost") {
                      return (
                        <td key={`${row.id}-labor_cost`} style={styleForColumn("labor_cost")} className="num">
                          <input
                            name={`labor_cost_${row.id}`}
                            type="number"
                            min="0"
                            step="0.01"
                            value={rowDraft.laborCostInput}
                            onChange={(event) =>
                              updateRowEdit(row.id, { laborCostInput: event.target.value })
                            }
                          />
                        </td>
                      );
                    }
                    if (column.key === "predicted_total") {
                      return (
                        <td
                          key={`${row.id}-predicted_total`}
                          style={styleForColumn("predicted_total")}
                          className="num font-semibold text-slate-900"
                        >
                          {money(predictedTotalCost)}
                        </td>
                      );
                    }
                    if (column.key === "predicted_margin") {
                      return (
                        <td
                          key={`${row.id}-predicted_margin`}
                          style={styleForColumn("predicted_margin")}
                          className={`num font-semibold ${
                            predictedMargin >= 0 ? "text-emerald-700" : "text-red-700"
                          }`}
                        >
                          {money(predictedMargin)}
                        </td>
                      );
                    }
                    return (
                      <td key={`${row.id}-note`} style={styleForColumn("note")}>
                        <input
                          name={`note_${row.id}`}
                          value={rowDraft.note}
                          onChange={(event) => updateRowEdit(row.id, { note: event.target.value })}
                          placeholder="opcionalno"
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {rows.length === 0 ? <EmptyTableStateRow colSpan={Math.max(visibleColumns.length, 1)} /> : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
