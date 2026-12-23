import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  formatEstimateSaveErrorMessage,
  parseEstimateAmount,
  parseEstimateQuantity,
  saveCostSheetEstimateDrafts,
  type CostSheetEstimateDraft
} from "@/lib/cost-sheets/estimates";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type EstimateSaveRequest = {
  projectId?: string;
  costSheetId?: string;
  items?: Array<{
    itemId?: string;
    materialCatalogId?: string | null;
    materialQuantity?: number | string | null;
    laborCost?: number | string | null;
    note?: string | null;
  }>;
};

async function getAuthorizedUser() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    return { supabase, user: null, role: null };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  return { supabase, user, role: profile?.role ?? null };
}

function normalizeDrafts(items: EstimateSaveRequest["items"]): CostSheetEstimateDraft[] {
  if (!Array.isArray(items)) return [];

  return items
    .map((item) => {
      const materialCatalogId = String(item?.materialCatalogId ?? "").trim() || null;
      return {
        itemId: String(item?.itemId ?? "").trim(),
        materialCatalogId,
        materialQuantity: materialCatalogId ? parseEstimateQuantity(item?.materialQuantity) : null,
        laborCost: parseEstimateAmount(item?.laborCost),
        note: String(item?.note ?? "").trim() || null
      };
    })
    .filter((item) => item.itemId);
}

export async function POST(request: Request) {
  const { supabase, user, role } = await getAuthorizedUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (role !== "admin" && role !== "voditelj") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: EstimateSaveRequest | null = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const projectId = String(body?.projectId ?? "").trim();
  const costSheetId = String(body?.costSheetId ?? "").trim();
  const items = normalizeDrafts(body?.items);

  if (!costSheetId || items.length === 0) {
    return NextResponse.json(
      { error: "Nedostaje troskovnik ili stavke za spremanje." },
      { status: 400 }
    );
  }

  try {
    const result = await saveCostSheetEstimateDrafts({
      supabase,
      userId: user.id,
      projectId,
      costSheetId,
      items
    });

    revalidatePath("/cost-sheets/estimates");
    revalidatePath("/material-prices");
    revalidatePath("/dashboard");
    revalidatePath("/projects");

    return NextResponse.json({
      ok: true,
      rowsSaved: result.rowsSaved,
      linkedMaterials: result.linkedMaterials
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : formatEstimateSaveErrorMessage("Nepoznata greska.");
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
