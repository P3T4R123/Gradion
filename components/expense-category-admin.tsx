import {
  createExpenseCategory,
  deleteExpenseCategory,
  updateExpenseCategory
} from "@/app/actions";

type ExpenseCategory = {
  id: string;
  name: string;
};

export function ExpenseCategoryAdmin({ categories }: { categories: ExpenseCategory[] }) {
  return (
    <details className="details-shell">
      <summary>Edit expense categories</summary>
      <div className="mt-3 grid gap-3">
        <form action={createExpenseCategory} className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-[1fr_auto]">
          <label className="field">
            <span>New category</span>
            <input name="name" placeholder="eg rent, transport, service..." required />
          </label>
          <div className="flex items-end">
            <button type="submit">Add</button>
          </div>
        </form>

        <div className="grid gap-2">
          {categories.length === 0 ? (
            <p className="small">There are no saved categories yet.</p>
          ) : null}
          {categories.map((category) => (
            <div
              key={category.id}
              className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 md:grid-cols-[1fr_auto]"
            >
              <form action={updateExpenseCategory} className="grid gap-2 md:grid-cols-[1fr_auto]">
                <input type="hidden" name="id" value={category.id} />
                <input type="hidden" name="previous_name" value={category.name} />
                <label className="field">
                  <span>Name</span>
                  <input name="name" defaultValue={category.name} required />
                </label>
                <div className="flex items-end">
                  <button type="submit" className="secondary">Save
                  </button>
                </div>
              </form>
              <form action={deleteExpenseCategory} className="flex items-end">
                <input type="hidden" name="id" value={category.id} />
                <button type="submit" className="secondary">Delete
                </button>
              </form>
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}
