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
        eyebrow="Dokumenti / Editor troškovnika"
        title={sheet.name}
        description={`Projekt: ${(sheet.projects as { name?: string } | null)?.name ?? "-"}. U ovom editoru fokus je na bržem unosu, validaciji i lakšem radu s većim tablicama.`}
        focusText="Koristi sažetak za brzu kontrolu, tablicu za unos i help sekciju za tipkovničke prečace i paste iz Excela."
        meta={[
          `Status: ${sheet.status}`,
          `Stavki: ${(items ?? []).length}`,
          `Projekt: ${(sheet.projects as { name?: string } | null)?.name ?? "-"}`
        ]}
        tabs={[
          { href: "#editor-summary", label: "Sažetak" },
          { href: "#editor-table", label: "Tablica" },
          { href: "#editor-help", label: "Pomoć" }
        ]}
        actions={
          <>
            <a href={`/api/cost-sheets/${sheet.id}/export?format=xlsx`} className="button secondary">
              Export XLSX
            </a>
            <Link href={`/cost-sheets/${sheet.id}/versions`} className="button secondary">
              Version compare
            </Link>
            <Link href="/cost-sheets" className="button secondary">
              Natrag na listu
            </Link>
          </>
        }
      />

      <CostSheetsModuleTabs />

      <section className="guide-grid">
        <article className="guide-card">
          <p className="page-focus-title">Rad po redovima</p>
          <p className="mt-1 text-sm text-slate-700">
            U tablici radi Enter/strelice kretanje, a dodatni shortcuti ubrzavaju umetanje i duplikate.
          </p>
        </article>
        <article className="guide-card">
          <p className="page-focus-title">Paste iz Excela</p>
          <p className="mt-1 text-sm text-slate-700">
            Ako već imaš više stavki, koristi paste panel umjesto ručnog unosa svakog retka.
          </p>
        </article>
        <article className="guide-card">
          <p className="page-focus-title">Sažetak</p>
          <p className="mt-1 text-sm text-slate-700">
            Ukupan iznos, greške i nespremljene promjene moraju biti vidljivi bez skrolanja do vrha.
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
