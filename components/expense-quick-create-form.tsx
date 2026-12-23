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
      setError("Select a project or switch to overhead.");
      return;
    }
    if ((!Number.isFinite(amount) || amount <= 0) && (!materialId || !Number.isFinite(materialQuantity) || materialQuantity <= 0)) {
      setError("Enter the amount or select the material with the quantity.");
      return;
    }
    if (!date) {
      setError("The date is mandatory.");
      return;
    }

    setPending(true);
    setError("");
    try {
      await action(formData);
      formRef.current?.reset();
      setResetKey((value) => value + 1);
      clearServerToastCookie();
      window.dispatchEvent(new CustomEvent("gbm:toast", { detail: { message: "The cost is saved." } }));
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? `Failed to save: ${err.message}`
          : "Save failed. Check the data and try again."
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="form-shell">
      <div>
        <h2 className="section-title">Quick cost entry</h2>
        <p className="section-subtitle">Enter only what you need. After saving, the form is immediately cleaned.</p>
      </div>

      <div className="form-grid" key={resetKey}>
        <label className="field">
          <span>Expense type</span>
          <select name="scope" defaultValue="project">
            <option value="project">Project expense</option>
            <option value="overhead">Overhead</option>
          </select>
        </label>

        <label className="field">
          <span>Project</span>
          <select name="project_id">
            <option value="">No project</option>
            {projects.map((project) => (
              <option value={project.id} key={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Amount ({currency})</span>
          <input name="amount" type="number" min="0" step="0.01" />
        </label>

        <label className="field">
          <span>Date</span>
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
        <span>Description</span>
        <textarea name="description" placeholder="For example 20 pcs fi 8 and 12 networks Q257" />
      </label>

      <label className="field">
        <span>Account image</span>
        <input name="receipt" type="file" accept="image/*,.pdf" />
      </label>

      {error ? <p className="field-inline-error">{error}</p> : null}

      <button type="submit" disabled={pending} className={pending ? "opacity-70" : ""}>
        {pending ? "Saving..." : "Save the cost"}
      </button>
    </form>
  );
}
