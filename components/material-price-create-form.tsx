"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MATERIAL_ICON_OPTIONS, type MaterialIconKey } from "@/lib/material-icons";
import { MATERIAL_UNITS } from "@/lib/material-units";

type CreateAction = (formData: FormData) => Promise<{ ok: boolean }>;

function parseNet(value: string) {
  const normalized = value.replace(/\s+/g, "").replace(",", ".");
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

const UNIT_LABELS: Record<string, string> = {
  kom: "kom - a piece",
  m: "m - metar",
  cm: "cm - centimetar",
  m2: "m2 - cetvorni metar",
  m3: "m3 - kubni metar",
  VR: "VR - vreca",
  kg: "kg - kilogram",
  t: "t - tona",
  l: "l - litra",
  sat: "sat - sat rada",
  dan: "day - working day"
};

export function MaterialPriceCreateForm({
  defaultCurrency,
  supplierOptions,
  createAction
}: {
  defaultCurrency: string;
  supplierOptions: string[];
  createAction: CreateAction;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [netPrice, setNetPrice] = useState("");
  const [unit, setUnit] = useState("kom");
  const [piecesUnit, setPiecesUnit] = useState("kom");
  const [selectedIconKey, setSelectedIconKey] = useState<MaterialIconKey>("generic");
  const [sourceUrl, setSourceUrl] = useState("");

  const vat = useMemo(() => parseNet(netPrice) * 0.25, [netPrice]);
  const gross = useMemo(() => parseNet(netPrice) + vat, [netPrice, vat]);
  const selectedIcon = useMemo(
    () => MATERIAL_ICON_OPTIONS.find((option) => option.key === selectedIconKey) ?? MATERIAL_ICON_OPTIONS[0],
    [selectedIconKey]
  );
  const trimmedName = name.trim();
  const nameIsValid = trimmedName.length >= 2;
  const showNameError = nameTouched && trimmedName.length > 0 && !nameIsValid;

  function resetForm() {
    formRef.current?.reset();
    setName("");
    setNameTouched(false);
    setNetPrice("");
    setUnit("kom");
    setPiecesUnit("kom");
    setSelectedIconKey("generic");
    setSourceUrl("");
  }

  async function submitCreate(formData: FormData) {
    setNameTouched(true);
    if (!nameIsValid) return;

    const payload = new FormData();
    formData.forEach((value, key) => payload.append(key, value));
    const rawSource = String(payload.get("source_url") ?? "").trim();
    if (rawSource.length > 0 && !/^https?:\/\//i.test(rawSource)) {
      payload.set("source_url", `https://${rawSource}`);
    }

    const result = await createAction(payload);
    if (result?.ok) {
      resetForm();
    }
    router.refresh();
  }

  return (
    <section className="material-create-shell">
      <div className="material-create-header">
        <span className="material-create-badge">Catalog of materials</span>
        <h3 className="material-create-title">New material</h3>
        <p className="material-create-subtitle">Enter <strong>net price without VAT</strong>- VAT (25%) and the gross amount are calculated automatically.
        </p>
      </div>

      <form ref={formRef} action={submitCreate} className="material-create-card">
        <div className="material-create-label">Basic information</div>
        <div className="material-create-grid-2">
          <label className={`material-create-field ${showNameError ? "is-error" : nameIsValid ? "is-valid" : ""}`}>
            <span>Name of the material</span>
            <input
              name="name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (!nameTouched) setNameTouched(true);
              }}
              placeholder="eg small brick"
              required
            />
            <small className={`material-create-hint ${showNameError ? "is-error" : ""}`}>
              {showNameError ? "The name must have at least 2 characters." : ""}
            </small>
          </label>
          <label className="material-create-field">
            <span>Unit of measure</span>
            <span className="material-select-wrap">
              <select
                name="unit"
                value={unit}
                onChange={(event) => {
                  const next = event.target.value;
                  setUnit(next);
                  if (!piecesUnit || piecesUnit === unit) setPiecesUnit(next);
                }}
              >
                {MATERIAL_UNITS.map((option) => (
                  <option key={`unit-${option.value}`} value={option.value}>
                    {UNIT_LABELS[option.value] ?? option.label}
                  </option>
                ))}
              </select>
            </span>
          </label>
        </div>

        <div className="material-create-field">
          <span>Material category</span>
          <input type="hidden" name="icon_key" value={selectedIconKey} />
          <div className="material-icon-picker">
            {MATERIAL_ICON_OPTIONS.map((option) => (
              <button
                key={`icon-${option.key}`}
                type="button"
                title={option.label}
                aria-label={option.label}
                onClick={() => setSelectedIconKey(option.key)}
                className={`material-icon-button ${selectedIconKey === option.key ? "is-active" : ""}`}
              >
                {option.emoji}
              </button>
            ))}
          </div>
          <div className="material-selected-label">
            <span className="material-selected-icon">{selectedIcon.emoji}</span>
            <span className="material-selected-text">{selectedIcon.label}</span>
            <span className="material-selected-check">selected</span>
          </div>
        </div>

        <div className="material-divider" />

        <div className="material-create-label">Pricing</div>
        <label className="material-create-field">
          <span>Price without VAT ({defaultCurrency})</span>
          <span className="material-input-prefix">
            <span className="material-prefix">{defaultCurrency}</span>
            <input
              name="unit_price"
              type="number"
              min="0"
              step="0.01"
              value={netPrice}
              onChange={(event) => setNetPrice(event.target.value)}
              placeholder="0.00"
              required
            />
          </span>
        </label>

        <div className="material-price-block">
          <p className="material-price-top-label">Total price including VAT</p>
          <div className="material-price-main">
            <span className="material-price-amount">{gross.toFixed(2)}</span>
            <span className="material-price-currency">{defaultCurrency}</span>
          </div>
          <div className="material-price-row">
            <div className="material-price-item">
              <span className="material-price-item-label">Net (without VAT)</span>
              <span className="material-price-item-value">{parseNet(netPrice).toFixed(2)}</span>
            </div>
            <div className="material-price-item is-tax">
              <span className="material-price-item-label">VAT 25%</span>
              <span className="material-price-item-value">{vat.toFixed(2)}</span>
            </div>
          </div>
        </div>

        <div className="material-divider" />

        <div className="material-create-label">Details</div>
        <div className="material-create-grid-2">
          <label className="material-create-field">
            <span>Pieces per unit</span>
            <input name="pieces_per_unit" type="number" min="0" step="0.001" placeholder="eg 420" />
          </label>
          <label className="material-create-field">
            <span>Unit for pc/JM</span>
            <span className="material-select-wrap">
              <select
                name="pieces_unit"
                value={piecesUnit}
                onChange={(event) => setPiecesUnit(event.target.value)}
              >
                {MATERIAL_UNITS.map((option) => (
                  <option key={`pieces-${option.value}`} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </span>
          </label>
        </div>

        <div className="material-divider" />

        <div className="material-create-label">Supplier</div>
        <div className="material-create-grid-2">
          <label className="material-create-field">
            <span>Existing supplier</span>
            <span className="material-select-wrap">
              <select name="supplier_select" defaultValue="">
                <option value="">-- no selection --</option>
                {supplierOptions.map((supplier) => (
                  <option key={`supplier-${supplier}`} value={supplier}>
                    {supplier}
                  </option>
                ))}
              </select>
            </span>
          </label>
          <label className="material-create-field">
            <span>New supplier</span>
            <input name="supplier_custom" placeholder="Entries if not on the list" />
          </label>
        </div>

        <div className="material-divider" />

        <div className="material-create-label">Other</div>
        <div className="material-create-grid-1">
          <label className="material-create-field">
            <span>Source URL</span>
            <span className="material-input-prefix">
              <span className="material-prefix">https://</span>
              <input
                name="source_url"
                type="text"
                value={sourceUrl}
                onChange={(event) => setSourceUrl(event.target.value)}
                placeholder="https://supplier.example/"
              />
            </span>
          </label>
        </div>
        <div className="material-create-grid-1">
          <label className="material-create-field">
            <span>Remark</span>
            <textarea name="note" placeholder="eg standard price for this quarter, seasonal discount..." />
          </label>
        </div>

        <div className="material-button-row">
          <button type="submit" className="material-btn-primary">
            <span className="material-btn-icon">✦</span>Add material
          </button>
          <button type="button" className="material-btn-secondary" onClick={resetForm}>Undo
          </button>
          <div className="material-progress-dots">
            <span className="dot is-active" />
            <span className="dot" />
            <span className="dot" />
          </div>
        </div>
      </form>
    </section>
  );
}
