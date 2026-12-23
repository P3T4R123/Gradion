"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Q_MESH_KG_PER_PIECE,
  REBAR_KG_PER_M,
  roundWeight,
  type QMeshType,
  type RebarDiameter
} from "@/lib/armature-calculator";
import type { ExpenseMaterialOption } from "@/components/expense-material-fields";

type ArmatureLine =
  | {
      id: string;
      kind: "rebar";
      diameter: RebarDiameter;
      pieces: string;
      lengthM: string;
    }
  | {
      id: string;
      kind: "mesh";
      meshType: QMeshType;
      pieces: string;
    };

const REBAR_DIAMETERS = Object.keys(REBAR_KG_PER_M).map(Number) as RebarDiameter[];
const MESH_TYPES = Object.keys(Q_MESH_KG_PER_PIECE) as QMeshType[];

function makeId() {
  return Math.random().toString(36).slice(2, 10);
}

function toNumber(value: string | number | null | undefined) {
  const parsed = Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

function materialUnitPrice(materials: ExpenseMaterialOption[], id: string) {
  return Number(materials.find((material) => material.id === id)?.unit_price ?? 0);
}

function lineWeight(line: ArmatureLine) {
  const pieces = Math.max(0, toNumber(line.pieces));
  if (line.kind === "rebar") {
    const lengthM = Math.max(0, toNumber(line.lengthM));
    return pieces * lengthM * REBAR_KG_PER_M[line.diameter];
  }
  return pieces * Q_MESH_KG_PER_PIECE[line.meshType];
}

function lineLabel(line: ArmatureLine) {
  const pieces = Math.max(0, toNumber(line.pieces));
  const kg = roundWeight(lineWeight(line));
  if (line.kind === "rebar") {
    return `${pieces} kom rebrasta šipka fi ${line.diameter}, ${toNumber(line.lengthM)} m (${kg} kg)`;
  }
  return `${pieces} kom mreža ${line.meshType} (${kg} kg)`;
}

export function ExpenseArmatureCalculator({
  materials,
  fixedPriceMaterialId,
  currency = "EUR"
}: {
  materials: ExpenseMaterialOption[];
  fixedPriceMaterialId?: string;
  currency?: string;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [enabled, setEnabled] = useState(Boolean(fixedPriceMaterialId));
  const [priceMaterialId, setPriceMaterialId] = useState("");
  const [lines, setLines] = useState<ArmatureLine[]>([
    { id: makeId(), kind: "rebar", diameter: 8, pieces: "", lengthM: "6" }
  ]);
  const effectivePriceMaterialId = fixedPriceMaterialId ?? priceMaterialId;
  const unitPrice = materialUnitPrice(materials, effectivePriceMaterialId);
  const totalKg = useMemo(() => roundWeight(lines.reduce((sum, line) => sum + lineWeight(line), 0)), [lines]);
  const totalAmount = totalKg * unitPrice;
  const description = useMemo(() => {
    const filled = lines.filter((line) => toNumber(line.pieces) > 0);
    if (filled.length === 0) return "";
    return `Armatura: ${filled.map(lineLabel).join("; ")}. Ukupno ${totalKg} kg.`;
  }, [lines, totalKg]);

  useEffect(() => {
    if (!enabled || totalKg <= 0 || unitPrice <= 0) return;
    const form = rootRef.current?.closest("form");
    const amountInput = form?.querySelector<HTMLInputElement>('input[name="amount"]') ?? null;
    const categoryInput =
      form?.querySelector<HTMLInputElement | HTMLSelectElement>('[name="category"]') ?? null;
    const descriptionInput =
      form?.querySelector<HTMLInputElement | HTMLTextAreaElement>('[name="description"]') ?? null;
    const materialInput = form?.querySelector<HTMLSelectElement>('select[name="material_catalog_id"]') ?? null;
    const quantityInput = form?.querySelector<HTMLInputElement>('input[name="material_quantity"]') ?? null;
    if (amountInput) amountInput.value = totalAmount.toFixed(2);
    if (categoryInput) categoryInput.value = "materijal";
    if (descriptionInput) descriptionInput.value = description;
    if (materialInput) {
      materialInput.value = effectivePriceMaterialId;
      materialInput.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (quantityInput) {
      quantityInput.value = String(totalKg);
      quantityInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }, [description, effectivePriceMaterialId, enabled, totalAmount, totalKg, unitPrice]);

  useEffect(() => {
    if (fixedPriceMaterialId) {
      setEnabled(true);
    }
  }, [fixedPriceMaterialId]);

  function updateLine(id: string, patch: Partial<ArmatureLine>) {
    setLines((current) =>
      current.map((line) => (line.id === id ? ({ ...line, ...patch } as ArmatureLine) : line))
    );
  }

  function addLine(kind: "rebar" | "mesh") {
    setLines((current) => [
      ...current,
      kind === "rebar"
        ? { id: makeId(), kind, diameter: 8, pieces: "", lengthM: "6" }
        : { id: makeId(), kind, meshType: "Q257", pieces: "" }
    ]);
  }

  return (
    <div ref={rootRef} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      {fixedPriceMaterialId ? (
        <p className="text-sm font-semibold text-slate-800">Kalkulator armature po kg</p>
      ) : (
        <label className="row w-fit text-sm font-semibold text-slate-800">
          <input
            type="checkbox"
            className="h-4 w-4 accent-accent-600"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
          />
          <span>Kalkulator armature po kg</span>
        </label>
      )}

      {enabled ? (
        <div className="mt-3 grid gap-3">
          {fixedPriceMaterialId ? null : (
            <label className="field">
              <span>Cijena armature iz kataloga</span>
              <select value={priceMaterialId} onChange={(event) => setPriceMaterialId(event.target.value)}>
                <option value="">Odaberi stavku s cijenom po kg</option>
                {materials.map((material) => (
                  <option key={`arm-${material.id}`} value={material.id}>
                    {material.name} ({Number(material.unit_price ?? 0).toFixed(2)} {currency}/{material.unit ?? "kg"})
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="grid gap-2">
            {lines.map((line) => (
              <div key={line.id} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-2 md:grid-cols-5">
                <label className="field">
                  <span>Tip</span>
                  <select
                    value={line.kind}
                    onChange={(event) => {
                      const kind = event.target.value === "mesh" ? "mesh" : "rebar";
                      updateLine(
                        line.id,
                        kind === "rebar"
                          ? { kind, diameter: 8, pieces: line.pieces, lengthM: "6" }
                          : { kind, meshType: "Q257", pieces: line.pieces }
                      );
                    }}
                  >
                    <option value="rebar">Rebrasta šipka</option>
                    <option value="mesh">Q mreža</option>
                  </select>
                </label>
                {line.kind === "rebar" ? (
                  <>
                    <label className="field">
                      <span>Fi</span>
                      <select
                        value={line.diameter}
                        onChange={(event) => updateLine(line.id, { diameter: Number(event.target.value) as RebarDiameter })}
                      >
                        {REBAR_DIAMETERS.map((diameter) => (
                          <option key={diameter} value={diameter}>
                            fi {diameter} ({REBAR_KG_PER_M[diameter]} kg/m)
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>Komada</span>
                      <input value={line.pieces} onChange={(event) => updateLine(line.id, { pieces: event.target.value })} />
                    </label>
                    <label className="field">
                      <span>Dužina/kom (m)</span>
                      <input value={line.lengthM} onChange={(event) => updateLine(line.id, { lengthM: event.target.value })} />
                    </label>
                  </>
                ) : (
                  <>
                    <label className="field md:col-span-2">
                      <span>Q mreža</span>
                      <select
                        value={line.meshType}
                        onChange={(event) => updateLine(line.id, { meshType: event.target.value as QMeshType })}
                      >
                        {MESH_TYPES.map((meshType) => (
                          <option key={meshType} value={meshType}>
                            {meshType} ({Q_MESH_KG_PER_PIECE[meshType]} kg/kom)
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>Komada</span>
                      <input value={line.pieces} onChange={(event) => updateLine(line.id, { pieces: event.target.value })} />
                    </label>
                  </>
                )}
                <div className="flex items-end justify-between gap-2">
                  <p className="small">{roundWeight(lineWeight(line))} kg</p>
                  {lines.length > 1 ? (
                    <button type="button" className="secondary !px-2.5 !py-1 text-xs" onClick={() => setLines((current) => current.filter((item) => item.id !== line.id))}>
                      Makni
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          <div className="row">
            <button type="button" className="secondary !px-3 !py-1.5 text-xs" onClick={() => addLine("rebar")}>
              Dodaj šipku
            </button>
            <button type="button" className="secondary !px-3 !py-1.5 text-xs" onClick={() => addLine("mesh")}>
              Dodaj Q mrežu
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800">
            <strong>Ukupno:</strong> {totalKg} kg
            {unitPrice > 0 ? ` × ${unitPrice.toFixed(2)} ${currency}/kg = ${totalAmount.toFixed(2)} ${currency}` : ""}
          </div>
        </div>
      ) : null}
    </div>
  );
}
