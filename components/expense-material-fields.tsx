"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ExpenseArmatureCalculator } from "@/components/expense-armature-calculator";

export type ExpenseMaterialOption = {
  id: string;
  name: string;
  unit: string | null;
  unit_price: number | string | null;
  icon_key?: string | null;
  is_active?: boolean | null;
};

function toNumber(value: number | string | null | undefined) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function ExpenseMaterialFields({
  materials,
  defaultMaterialId = "",
  defaultQuantity = "",
  currency = "EUR"
}: {
  materials: ExpenseMaterialOption[];
  defaultMaterialId?: string | null;
  defaultQuantity?: string | number | null;
  currency?: string;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [materialId, setMaterialId] = useState(String(defaultMaterialId ?? ""));
  const [quantity, setQuantity] = useState(String(defaultQuantity ?? ""));
  const selected = useMemo(
    () => materials.find((material) => material.id === materialId) ?? null,
    [materialId, materials]
  );
  const unitPrice = toNumber(selected?.unit_price);
  const quantityNumber = toNumber(quantity.replace(",", "."));
  const total = selected && quantityNumber > 0 ? unitPrice * quantityNumber : 0;

  useEffect(() => {
    if (!selected || total <= 0) return;
    const form = rootRef.current?.closest("form");
    const amountInput = form?.querySelector<HTMLInputElement>('input[name="amount"]') ?? null;
    const categoryInput =
      form?.querySelector<HTMLInputElement | HTMLSelectElement>('[name="category"]') ?? null;
    if (amountInput && (!amountInput.value || Number(amountInput.value) <= 0)) {
      amountInput.value = total.toFixed(2);
    }
    if (categoryInput && (!categoryInput.value || categoryInput.value === "ostalo")) {
      categoryInput.value = "materijal";
    }
  }, [selected, total]);

  return (
    <div ref={rootRef} className="contents">
      <label className="field">
        <span>Materijal iz kataloga</span>
        <select
          name="material_catalog_id"
          value={materialId}
          onChange={(event) => setMaterialId(event.target.value)}
        >
          <option value="">Bez odabira materijala</option>
          {materials.map((material) => (
            <option key={material.id} value={material.id}>
              {material.name} ({toNumber(material.unit_price).toFixed(2)} {currency}/{material.unit ?? "kom"})
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Količina materijala</span>
        <input
          name="material_quantity"
          type="number"
          min="0"
          step="0.001"
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          placeholder={selected ? selected.unit ?? "kom" : "opcionalno"}
        />
        {selected && total > 0 ? (
          <p className="field-hint">
            Procjena: {total.toFixed(2)} {currency} za {quantityNumber} {selected.unit ?? "kom"}.
          </p>
        ) : null}
      </label>
      {selected?.icon_key === "steel" ? (
        <div className="md:col-span-2">
          <ExpenseArmatureCalculator materials={materials} fixedPriceMaterialId={selected.id} currency={currency} />
        </div>
      ) : null}
    </div>
  );
}
