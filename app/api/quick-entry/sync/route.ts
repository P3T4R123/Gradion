import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { writeAuditLog } from "@/lib/audit";
import { resolveWorkTime } from "@/lib/work-time";

export const runtime = "nodejs";

type QueueItem =
  | {
      id: string;
      type: "expense";
      payload: {
        scope?: string;
        project_id?: string;
        amount?: number;
        category?: string;
        description?: string;
        date?: string;
        material_catalog_id?: string;
        material_quantity?: number;
      };
    }
  | {
      id: string;
      type: "work_log_bulk";
      payload: {
        project_id?: string;
        worker_ids?: string[];
        hours?: number;
        start_time?: string;
        end_time?: string;
        date?: string;
        note?: string;
      };
    };

function isISODate(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function toAmount(value: unknown) {
  const num = Number(value ?? 0);
  return Number.isFinite(num) ? num : 0;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  const role = profile?.role ?? "radnik";

  let body: { items?: QueueItem[] } | null = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const items = Array.isArray(body?.items) ? body.items.slice(0, 100) : [];
  if (items.length === 0) {
    return NextResponse.json({ ok: true, processed: [], failed: [] });
  }

  const processed: string[] = [];
  const failed: Array<{ id: string; reason: string }> = [];

  for (const item of items) {
    try {
      if (!item?.id || !item.type) {
        throw new Error("Bad queue record.");
      }

      if (item.type === "expense") {
        const scope = String(item.payload.scope ?? "project").trim() === "overhead" ? "overhead" : "project";
        const projectId = String(item.payload.project_id ?? "").trim();
        const normalizedProjectId = scope === "project" ? projectId : null;
        const amount = Math.max(0, toAmount(item.payload.amount));
        const category = String(item.payload.category ?? "ostalo").trim() || "ostalo";
        const description = String(item.payload.description ?? "").trim();
        const date = String(item.payload.date ?? "").trim();
        const materialCatalogId = String(item.payload.material_catalog_id ?? "").trim() || null;
        const materialQuantity = toAmount(item.payload.material_quantity);
        if ((scope === "project" && !normalizedProjectId) || amount <= 0 || !isISODate(date)) {
          throw new Error("Incorrect cost information.");
        }

        const insertPayload: {
          project_id: string | null;
          scope: "project" | "overhead";
          amount: number;
          category: string;
          description: string | null;
          date: string;
          created_by: string;
          material_catalog_id?: string | null;
          material_quantity?: number | null;
        } = {
          project_id: normalizedProjectId,
          scope,
          amount,
          category,
          description: description || null,
          date,
          created_by: user.id
        };
        if (materialCatalogId) {
          insertPayload.material_catalog_id = materialCatalogId;
        }
        if (materialQuantity > 0) {
          insertPayload.material_quantity = materialQuantity;
        }

        const { error } = await supabase.from("expenses").insert(insertPayload);
        if (error) throw new Error(error.message);

        await writeAuditLog({
          userId: user.id,
          entity: "expense",
          action: "offline_sync_create",
          payload: { project_id: normalizedProjectId, scope, amount, date }
        });
        processed.push(item.id);
        continue;
      }

      if (item.type === "work_log_bulk") {
        if (role !== "admin" && role !== "voditelj") {
          throw new Error("You do not have the right to enter hourly rates.");
        }

        const projectId = String(item.payload.project_id ?? "").trim();
        const date = String(item.payload.date ?? "").trim();
        const time = resolveWorkTime(item.payload);
        const { hours } = time;
        const note = String(item.payload.note ?? "").trim() || null;
        const workerIds = Array.isArray(item.payload.worker_ids)
          ? Array.from(
              new Set(
                item.payload.worker_ids
                  .map((value) => String(value ?? "").trim())
                  .filter(Boolean)
              )
            )
          : [];

        if (!projectId || !isISODate(date) || hours <= 0 || workerIds.length === 0) {
          throw new Error("Incorrect hourly rate data.");
        }

        const { error } = await supabase.from("work_logs").insert(
          workerIds.map((workerId) => ({
            project_id: projectId,
            worker_id: workerId,
            ...time,
            date,
            note
          }))
        );
        if (error) throw new Error(error.message);

        await writeAuditLog({
          userId: user.id,
          entity: "work_log",
          action: "offline_sync_bulk_create",
          payload: { project_id: projectId, worker_count: workerIds.length, hours, date }
        });
        processed.push(item.id);
        continue;
      }

      throw new Error("Nepoznat tip queue zapisa.");
    } catch (err) {
      failed.push({
        id: String(item?.id ?? ""),
        reason: err instanceof Error ? err.message : "Sync error."
      });
    }
  }

  return NextResponse.json({
    ok: true,
    processed,
    failed
  });
}
