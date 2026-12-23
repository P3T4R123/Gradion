import Link from "next/link";
import { createAssetItem } from "@/app/(protected)/assets/actions";
import { ActionModalButton } from "@/components/action-modal-button";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { ASSET_CATEGORIES } from "@/lib/assets-categories";
import { getPublicAppSettings } from "@/lib/app-settings";
import { getCurrentRole } from "@/lib/auth";
import { formatDateHR } from "@/lib/date-format";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/utils/money";

function formatAssetCode(index: number) {
  return `A-${String(index + 1).padStart(3, "0")}`;
}

export default async function AssetsPage(
  props: {
    searchParams?: Promise<{ category?: string; q?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const settings = await getPublicAppSettings();
  const role = await getCurrentRole();
  const supabase = await createClient();
  const canManage = role === "admin" || role === "voditelj";
  const activeCategory =
    ASSET_CATEGORIES.some((category) => category.slug === searchParams?.category)
      ? String(searchParams?.category)
      : "all";
  const query = String(searchParams?.q ?? "").trim().toLowerCase();

  const [{ data: projects }, { data: rows, error }] = await Promise.all([
    supabase.from("projects").select("id, name").order("name", { ascending: true }),
    supabase
      .from("asset_items")
      .select(
        "id, category, project_id, name, unit, quantity, unit_price, status, purchase_date, created_at, projects(name)",
      )
      .order("created_at", { ascending: false }),
  ]);

  const allRows = rows ?? [];
  const filteredRows = allRows.filter((row) => {
    const categoryMatch =
      activeCategory === "all" ? true : row.category === activeCategory;
    const text = [
      row.name,
      row.category,
      row.unit,
      (row.projects as { name?: string } | null)?.name,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    const queryMatch = query ? text.includes(query) : true;
    return categoryMatch && queryMatch;
  });

  const byCategory = new Map(
    ASSET_CATEGORIES.map((category) => [
      category.slug,
      { count: 0, totalValue: 0 },
    ]),
  );

  for (const row of allRows) {
    const bucket = byCategory.get(row.category);
    if (!bucket) continue;
    bucket.count += 1;
    bucket.totalValue += Number(row.quantity ?? 0) * Number(row.unit_price ?? 0);
  }

  const totalAssetValue = allRows.reduce(
    (acc, row) => acc + Number(row.quantity ?? 0) * Number(row.unit_price ?? 0),
    0,
  );
  const availableCount = allRows.filter((row) => row.status === "inactive").length;
  const inUseCount = allRows.filter((row) => row.status === "active").length;
  const serviceCount = allRows.filter((row) => row.status === "damaged").length;

  const money = (value: number) =>
    formatMoney(value, {
      format: settings.amount_format,
      currency: settings.default_currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  return (
    <section className="space-y-6">
      <PageHeader
        title="Assets"
        description="Vehicles, tools, materials, equipment and PPE in one place."
        meta={["Property records", "Tracking by category"]}
        actions={
          canManage ? (
            <ActionModalButton
              label="Add property"
              title="Add property"
              subtitle="Add a new asset item and immediately place it in the appropriate category."
              eyebrow="Quick add"
            >
              <form
                action={createAssetItem}
                className="form-shell quick-add-form-shell !border-0 !bg-transparent !p-0 !shadow-none"
              >
                <section className="quick-add-section">
                  <label className="field">
                    <span>Category</span>
                    <select
                      name="category"
                      defaultValue={activeCategory === "all" ? "" : activeCategory}
                      required
                    >
                      <option value="" disabled>Choose a category
                      </option>
                      {ASSET_CATEGORIES.map((category) => (
                        <option key={category.slug} value={category.slug}>
                          {category.title}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="field">
                    <span>Project (optional)</span>
                    <select name="project_id" defaultValue="">
                      <option value="">No project</option>
                      {(projects ?? []).map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="field md:col-span-2">
                    <span>The name of the item</span>
                    <input
                      name="name"
                      required
                      placeholder="For example Mercedes Sprinter 316 CDI"
                    />
                  </label>

                  <label className="field">
                    <span>Status</span>
                    <select name="status" defaultValue="active">
                      <option value="active">In use</option>
                      <option value="inactive">Available</option>
                      <option value="sold">Sold</option>
                      <option value="damaged">In maintenance</option>
                    </select>
                  </label>

                  <label className="field">
                    <span>Unit of measure</span>
                    <input name="unit" defaultValue="kom" />
                  </label>

                  <label className="field">
                    <span>Amount</span>
                    <input
                      name="quantity"
                      type="number"
                      step="0.01"
                      min="0"
                      defaultValue="1"
                      required
                    />
                  </label>

                  <label className="field">
                    <span>Price per unit ({settings.default_currency})</span>
                    <input
                      name="unit_price"
                      type="number"
                      step="0.01"
                      min="0"
                      defaultValue="0"
                      required
                    />
                  </label>

                  <label className="field">
                    <span>Date of acquisition</span>
                    <input name="purchase_date" type="date" />
                  </label>

                  <label className="field md:col-span-2">
                    <span>Remark</span>
                    <textarea
                      name="note"
                      rows={4}
                      placeholder="Service, charge, serial number or additional note"
                    />
                  </label>
                </section>

                <div className="quick-add-form-footer">
                  <p className="quick-add-form-note">The item will immediately appear in the property record and in the appropriate category.
                  </p>
                  <button type="submit">Save item</button>
                </div>
              </form>
            </ActionModalButton>
          ) : null
        }
      />

      {error ? (
        <article className="card border-red-200 bg-red-50 text-red-700">The property table is not available. Start DB migration for `asset_items`.
        </article>
      ) : null}

      <div className="stat-grid stat-grid-4">
        <article className="stat-card">
          <p className="stat-label">Total value</p>
          <p className="stat-value">{money(totalAssetValue)}</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Total items</p>
          <p className="stat-value">{allRows.length}</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">Available</p>
          <p className="stat-value">{availableCount}</p>
        </article>
        <article className="stat-card">
          <p className="stat-label">In maintenance</p>
          <p className="stat-value">{serviceCount}</p>
        </article>
      </div>

      <div className="asset-category-strip">
        <Link
          href="/assets"
          className={`asset-category-card ${activeCategory === "all" ? "is-active" : ""}`}
        >
          <span className="asset-category-title">All</span>
          <strong className="asset-category-count">{allRows.length}items</strong>
          <span className="asset-category-value">{money(totalAssetValue)}</span>
        </Link>
        {ASSET_CATEGORIES.map((category) => {
          const summary = byCategory.get(category.slug) ?? {
            count: 0,
            totalValue: 0,
          };

          return (
            <Link
              key={category.slug}
              href={`/assets?category=${category.slug}`}
              className={`asset-category-card ${activeCategory === category.slug ? "is-active" : ""}`}
            >
              <span className="asset-category-title">{category.title}</span>
              <strong className="asset-category-count">
                {summary.count}items
              </strong>
              <span className="asset-category-value">
                {money(summary.totalValue)}
              </span>
            </Link>
          );
        })}
      </div>

      <article className="card">
        <div className="table-card-header">
          <div>
            <h2 className="section-title">Property overview</h2>
            <p className="section-subtitle">
              {activeCategory === "all"
                ? "All items of property and equipment."
                : ASSET_CATEGORIES.find((category) => category.slug === activeCategory)
                    ?.subtitle}
            </p>
          </div>
          <form className="table-search-form" method="get">
            {activeCategory !== "all" ? (
              <input type="hidden" name="category" value={activeCategory} />
            ) : null}
            <input
              type="search"
              name="q"
              defaultValue={searchParams?.q ?? ""}
              placeholder="Search..."
              aria-label="Search property"
            />
          </form>
        </div>

        <div className="table-wrap">
          <table className="app-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Category</th>
                <th className="text-right">Qty</th>
                <th className="text-right">Eat. price</th>
                <th className="text-right">In total</th>
                <th>Project</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row, index) => (
                <tr key={row.id}>
                  <td className="font-mono text-xs text-slate-500">
                    {formatAssetCode(index)}
                  </td>
                  <td className="font-medium">{row.name}</td>
                  <td className="text-sm text-slate-500">
                    {ASSET_CATEGORIES.find((category) => category.slug === row.category)
                      ?.title ?? row.category}
                  </td>
                  <td className="num">
                    {Number(row.quantity ?? 0).toLocaleString("en-GB", {
                      minimumFractionDigits: 0,
                      maximumFractionDigits: 2,
                    })}{" "}
                    {row.unit ?? ""}
                  </td>
                  <td className="num">{money(Number(row.unit_price ?? 0))}</td>
                  <td className="num">
                    {money(Number(row.quantity ?? 0) * Number(row.unit_price ?? 0))}
                  </td>
                  <td className="text-sm text-slate-500">
                    {(row.projects as { name?: string } | null)?.name ?? "—"}
                  </td>
                  <td>
                    <StatusBadge status={row.status} />
                  </td>
                  <td>
                    <Link
                      href={`/assets/${row.category}`}
                      className="button secondary !min-h-0 !px-3 !py-1.5 !text-xs"
                    >Open it
                    </Link>
                  </td>
                </tr>
              ))}
              {filteredRows.length === 0 ? (
                <EmptyTableStateRow colSpan={9} />
              ) : null}
            </tbody>
          </table>
        </div>
      </article>

      <article className="card">
        <div className="row-between">
          <div>
            <h2 className="section-title">Breakdown by status</h2>
            <p className="section-subtitle">A quick overview of how many items are in use, available or on service.
            </p>
          </div>
        </div>
        <div className="stat-grid stat-grid-3">
          <article className="stat-card">
            <p className="stat-label">In use</p>
            <p className="stat-value">{inUseCount}</p>
          </article>
          <article className="stat-card">
            <p className="stat-label">Available</p>
            <p className="stat-value">{availableCount}</p>
          </article>
          <article className="stat-card">
            <p className="stat-label">In maintenance</p>
            <p className="stat-value">{serviceCount}</p>
          </article>
        </div>
      </article>
    </section>
  );
}
