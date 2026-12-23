import { expenseCategoryLabel } from "@/lib/expense-category-label";
import { receiptDownloadUrl } from "@/lib/receipt-download";
import { createExpense, createExpenseCategory } from "@/app/actions";
import { ExpenseCategoryAdmin } from "@/components/expense-category-admin";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { ExpenseQuickCreateForm } from "@/components/expense-quick-create-form";
import { getPublicAppSettings } from "@/lib/app-settings";
import { getCurrentRole } from "@/lib/auth";
import { formatDateHR } from "@/lib/date-format";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils/money";

function todayISO() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date.toISOString().slice(0, 10);
}

export default async function ExpensesPage() {
  const role = await getCurrentRole();
  const settings = await getPublicAppSettings();
  const supabase = await createClient();

  const [
    { data: projects },
    { data: expenses },
    { data: materialRows },
    { data: expenseCategoryRows }
  ] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name")
      .order("name", { ascending: true }),
    supabase
      .from("expenses")
      .select("id, project_id, scope, amount, category, description, date, image_url, projects(name)")
      .order("date", { ascending: false })
      .is("deleted_at", null)
      .limit(30),
    supabase
      .from("material_price_catalog")
      .select("id, name, icon_key, unit, unit_price, is_active")
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("expense_categories")
      .select("id, name")
      .order("name", { ascending: true })
  ]);

  const expenseRows = expenses ?? [];
  const managedCategories = expenseCategoryRows ?? [];
  const categoryMap = new Map<string, string>();
  for (const category of managedCategories.map((item) => item.name)) {
    const trimmed = String(category ?? "").trim();
    if (!trimmed || trimmed === "Nova kategorija" || trimmed === "__new__") continue;
    const key = trimmed.toLocaleLowerCase("hr");
    if (!categoryMap.has(key)) {
      categoryMap.set(key, trimmed);
    }
  }
  const categoryOptions = Array.from(categoryMap.values()).sort((a, b) => a.localeCompare(b, "hr"));
  const money = (value: number, fractionDigits = 2) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits
    });

  return (
    <section className="mx-auto w-full max-w-5xl space-y-5">
      <ExpenseQuickCreateForm
        action={createExpense}
        createCategoryAction={role === "admin" || role === "voditelj" ? createExpenseCategory : undefined}
        today={todayISO()}
        projects={projects ?? []}
        materials={(materialRows ?? []).map((material) => ({
          id: material.id,
          name: material.name,
          icon_key: material.icon_key,
          unit: material.unit,
          unit_price: material.unit_price,
          is_active: material.is_active
        }))}
        categories={categoryOptions}
        currency={settings.default_currency}
      />

      {role === "admin" || role === "voditelj" ? (
        <article className="card">
          <ExpenseCategoryAdmin categories={managedCategories} />
        </article>
      ) : null}

      <article className="card">
        <div className="mb-4">
          <h3 className="section-title">Last expenses</h3>
          <p className="section-subtitle">Most recently saved entries.</p>
        </div>
        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Project</th>
                <th>Category</th>
                <th>Description</th>
                <th className="text-right">Amount</th>
                <th>Invoice</th>
              </tr>
            </thead>
            <tbody>
              {expenseRows.map((item) => (
                <tr key={item.id}>
                  <td>{formatDateHR(item.date)}</td>
                  <td className="font-medium text-slate-900">
                    {item.scope === "overhead"
                      ? "Overhead"
                      : ((item.projects as { name?: string } | null)?.name ?? "-")}
                  </td>
                  <td>{expenseCategoryLabel(item.category)}</td>
                  <td className="max-w-[360px] truncate">{item.description || "-"}</td>
                  <td className="num">{money(Number(item.amount), 2)}</td>
                  <td>
                    {item.image_url ? (
                      <a href={receiptDownloadUrl(item.image_url)} target="_blank" rel="noreferrer" className="font-medium">Open it
                      </a>
                    ) : (
                      "-"
                    )}
                  </td>
                </tr>
              ))}
              {expenseRows.length === 0 ? <EmptyTableStateRow colSpan={6} /> : null}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
