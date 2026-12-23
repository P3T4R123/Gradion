import Link from "next/link";
import { notFound } from "next/navigation";
import { CostSheetsModuleTabs } from "@/components/cost-sheets-module-tabs";
import { CostSheetEditor } from "@/components/cost-sheet-editor";
import { PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export default async function CostSheetEditorPage(
  props: {
    params: Promise<{ id: string }>;
  }
) {
  const params = await props.params;
  await requireAdmin();
  const supabase = await createClient();

  const { data: sheet } = await supabase
    .from("cost_sheets")
    .select("id, name, notes, status, project_id, projects(name)")
    .eq("id", params.id)
    .single();

  if (!sheet) {
    notFound();
  }

  const { data: items } = await supabase
    .from("cost_sheet_items")
    .select("id, position, item_type, parent_item_id, sub_label, code, description, unit, quantity, unit_price")
    .eq("cost_sheet_id", params.id)
    .is("deleted_at", null)
    .order("position", { ascending: true });

  return (
    <section className="space-y-4">
      <PageHeader
        eyebrow="Documents / bill of quantities editor"
        title={sheet.name}
        description={`Project: ${(sheet.projects as { name?: string } | null)?.name ?? "-"} . In this editor, the focus is on faster input, validation and easier work with larger tables.`}
        focusText="It uses a summary for quick control, an input table and a help section for keyboard shortcuts and pastes from Excel."
        meta={[
          `Status: ${sheet.status}`,
          `Items: ${(items ?? []).length}`,
          `Project: ${(sheet.projects as { name?: string } | null)?.name ?? "-"}`
        ]}
        tabs={[
          { href: "#editor-summary", label: "Summary" },
          { href: "#editor-table", label: "Table" },
          { href: "#editor-help", label: "Help" }
        ]}
        actions={
          <>
            <a href={`/api/cost-sheets/${sheet.id}/export?format=xlsx`} className="button secondary">
              Export XLSX
            </a>
            <Link href={`/cost-sheets/${sheet.id}/versions`} className="button secondary">
              Version compare
            </Link>
            <Link href="/cost-sheets" className="button secondary">Back to list
            </Link>
          </>
        }
      />

      <CostSheetsModuleTabs />

      <section className="guide-grid">
        <article className="guide-card">
          <p className="page-focus-title">Editing rows</p>
          <p className="mt-1 text-sm text-slate-700">
            Use Enter or the arrow keys to navigate. Keyboard shortcuts also let you insert or duplicate rows.
          </p>
        </article>
        <article className="guide-card">
          <p className="page-focus-title">Paste from Excel</p>
          <p className="mt-1 text-sm text-slate-700">If you already have multiple items, use the paste panel instead of manually entering each line.
          </p>
        </article>
        <article className="guide-card">
          <p className="page-focus-title">Summary</p>
          <p className="mt-1 text-sm text-slate-700">The total amount, errors and unsaved changes must be visible without scrolling to the top.
          </p>
        </article>
      </section>

      <div id="editor">
        <CostSheetEditor
          costSheetId={sheet.id}
          initialName={sheet.name}
          initialStatus={sheet.status === "final" ? "final" : "draft"}
          initialNotes={sheet.notes}
          projectName={(sheet.projects as { name?: string } | null)?.name ?? "-"}
          initialItems={(items ?? []).map((item) => ({
            id: item.id,
            position: item.position,
            item_type: (item.item_type as "category" | "section" | "item" | "subitem" | null) ?? "item",
            parent_item_id: item.parent_item_id,
            sub_label: item.sub_label,
            code: item.code,
            description: item.description,
            unit: item.unit,
            quantity: Number(item.quantity ?? 0),
            unit_price: Number(item.unit_price ?? 0)
          }))}
        />
      </div>
    </section>
  );
}
