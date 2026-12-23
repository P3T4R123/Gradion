"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ExpenseCategoryField } from "@/components/expense-category-field";
import { ExpenseMaterialFields, type ExpenseMaterialOption } from "@/components/expense-material-fields";
import { TOAST_COOKIE_NAME } from "@/lib/toast-constants";

type Project = { id: string; name: string };

function clearServerToastCookie() {
  document.cookie = `${TOAST_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
}

export function ExpenseQuickCreateForm({
  action,
  createCategoryAction,
  projects,
  materials,
  categories,
  currency,
  today
}: {
  action: (formData: FormData) => Promise<void>;
  createCategoryAction?: (formData: FormData) => Promise<void>;
  projects: Project[];
  materials: ExpenseMaterialOption[];
  categories: string[];
  currency: string;
  today: string;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [resetKey, setResetKey] = useState(0);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const form = event.currentTarget;
    const formData = new FormData(form);
    const scope = String(formData.get("scope") ?? "project");
    const projectId = String(formData.get("project_id") ?? "").trim();
    const amount = Number(String(formData.get("amount") ?? "0").replace(",", "."));
    const materialId = String(formData.get("material_catalog_id") ?? "").trim();
    const materialQuantity = Number(String(formData.get("material_quantity") ?? "0").replace(",", "."));
    const date = String(formData.get("date") ?? "").trim();

    if (scope === "project" && !projectId) {
      setError("Odaberi projekt ili prebaci na opći trošak.");
      return;
    }
    if ((!Number.isFinite(amount) || amount <= 0) && (!materialId || !Number.isFinite(materialQuantity) || materialQuantity <= 0)) {
      setError("Upiši iznos ili odaberi materijal s količinom.");
      return;
    }
    if (!date) {
      setError("Datum je obavezan.");
      return;
    }

    setPending(true);
    setError("");
    try {
      await action(formData);
      formRef.current?.reset();
      setResetKey((value) => value + 1);
      clearServerToastCookie();
      window.dispatchEvent(new CustomEvent("gbm:toast", { detail: { message: "Trošak je spremljen." } }));
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? `Spremanje nije uspjelo: ${err.message}`
          : "Spremanje nije uspjelo. Provjeri podatke i pokušaj ponovno."
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="form-shell">
      <div>
        <h2 className="section-title">Brzi unos troškova</h2>
        <p className="section-subtitle">Unesi samo ono što treba. Nakon spremanja forma se odmah čisti.</p>
      </div>

      <div className="form-grid" key={resetKey}>
        <label className="field">
          <span>Tip troška</span>
          <select name="scope" defaultValue="project">
            <option value="project">Projektni trošak</option>
            <option value="overhead">Opći trošak</option>
          </select>
        </label>

        <label className="field">
          <span>Projekt</span>
          <select name="project_id">
            <option value="">Nije vezano uz projekt</option>
            {projects.map((project) => (
              <option value={project.id} key={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Iznos ({currency})</span>
          <input name="amount" type="number" min="0" step="0.01" />
        </label>

        <label className="field">
          <span>Datum</span>
          <input name="date" type="date" defaultValue={today} required />
        </label>

        <ExpenseCategoryField
          categories={categories}
          defaultValue={categories.includes("Materijal") ? "Materijal" : "materijal"}
          createCategoryAction={createCategoryAction}
        />

        <ExpenseMaterialFields materials={materials} currency={currency} />
      </div>

      <label className="field">
        <span>Opis</span>
        <textarea name="description" placeholder="Npr. 20 kom fi 8 i 12 mreža Q257" />
      </label>

      <label className="field">
        <span>Slika računa</span>
        <input name="receipt" type="file" accept="image/*,.pdf" />
      </label>

      {error ? <p className="field-inline-error">{error}</p> : null}

      <button type="submit" disabled={pending} className={pending ? "opacity-70" : ""}>
        {pending ? "Spremam..." : "Spremi trošak"}
      </button>
    </form>
  );
}
