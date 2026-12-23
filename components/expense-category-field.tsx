"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { TOAST_COOKIE_NAME } from "@/lib/toast-constants";

type Props = {
  categories: string[];
  defaultValue?: string;
  label?: string;
  createCategoryAction?: (formData: FormData) => Promise<void>;
};

function clearServerToastCookie() {
  document.cookie = `${TOAST_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
}

export function ExpenseCategoryField({
  categories,
  defaultValue = "materijal",
  label = "Kategorija",
  createCategoryAction
}: Props) {
  const router = useRouter();
  const unique = useMemo(() => {
    const map = new Map<string, string>();
    for (const raw of categories) {
      const value = raw.trim();
      if (!value || value === "Nova kategorija" || value === "__new__") continue;
      const key = value.toLocaleLowerCase("hr");
      if (!map.has(key)) {
        map.set(key, value);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, "hr"));
  }, [categories]);

  const hasDefault = unique.includes(defaultValue);
  const [selected, setSelected] = useState<string>(
    hasDefault ? defaultValue : unique[0] ?? defaultValue
  );
  const [options, setOptions] = useState<string[]>(unique);
  const [modalOpen, setModalOpen] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [savingCategory, setSavingCategory] = useState(false);
  const [categoryError, setCategoryError] = useState("");

  useEffect(() => {
    setOptions(unique);
    setSelected((current) => {
      if (unique.some((item) => item.toLocaleLowerCase("hr") === current.toLocaleLowerCase("hr"))) {
        return current;
      }
      return unique.includes(defaultValue) ? defaultValue : unique[0] ?? defaultValue;
    });
  }, [defaultValue, unique]);

  async function saveCategory() {
    const value = newCategory.trim();
    if (!value || value === "Nova kategorija" || value === "__new__") return;
    const key = value.toLocaleLowerCase("hr");

    setSavingCategory(true);
    setCategoryError("");
    try {
      if (createCategoryAction) {
        const formData = new FormData();
        formData.set("name", value);
        await createCategoryAction(formData);
        clearServerToastCookie();
        window.dispatchEvent(new CustomEvent("gbm:toast", { detail: { message: "Kategorija je dodana." } }));
        router.refresh();
      }

      setOptions((prev) => {
        if (prev.some((item) => item.toLocaleLowerCase("hr") === key)) return prev;
        return [...prev, value].sort((a, b) => a.localeCompare(b, "hr"));
      });
      setSelected(value);
      setNewCategory("");
      setModalOpen(false);
    } catch (err) {
      setCategoryError(
        err instanceof Error && err.message
          ? `Dodavanje nije uspjelo: ${err.message}`
          : "Dodavanje kategorije nije uspjelo."
      );
    } finally {
      setSavingCategory(false);
    }
  }

  function saveCategoryLocally() {
    const value = newCategory.trim();
    if (!value || value === "Nova kategorija" || value === "__new__") return;
    const key = value.toLocaleLowerCase("hr");
    setOptions((prev) => {
      if (prev.some((item) => item.toLocaleLowerCase("hr") === key)) return prev;
      return [...prev, value].sort((a, b) => a.localeCompare(b, "hr"));
    });
    setSelected(value);
    setNewCategory("");
    setModalOpen(false);
  }

  return (
    <>
      <label className="field">
        <span>{label}</span>
        <div className="flex gap-2">
          <select
            name="category"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            {options.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="secondary whitespace-nowrap"
            onClick={() => setModalOpen(true)}
          >
            Dodaj kategoriju
          </button>
        </div>
      </label>

      {modalOpen ? (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label="Dodaj kategoriju">
          <button
            type="button"
            className="lightbox-backdrop"
            aria-label="Zatvori"
            onClick={() => setModalOpen(false)}
          />
          <div className="lightbox-content card max-w-md">
            <div className="grid gap-3">
              <div>
                <h4 className="section-title">Dodaj kategoriju</h4>
                <p className="section-subtitle">Unesi naziv i odmah je odaberi za ovaj trošak.</p>
              </div>
              <input
                autoFocus
                placeholder="Npr. prijevoz, usluga, najam..."
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void (createCategoryAction ? saveCategory() : saveCategoryLocally());
                  }
                }}
              />
              {categoryError ? <p className="field-inline-error">{categoryError}</p> : null}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setModalOpen(false)}
                >
                  Odustani
                </button>
                <button
                  type="button"
                  disabled={savingCategory}
                  onClick={() => void (createCategoryAction ? saveCategory() : saveCategoryLocally())}
                >
                  {savingCategory ? "Dodajem..." : "Dodaj"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
