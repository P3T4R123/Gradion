import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkApiRateLimit, pushNotification } from "@/lib/api-guard";
import { getPublicAppSettings } from "@/lib/app-settings";
import { writeAuditLog } from "@/lib/audit";

export const runtime = "nodejs";

function toDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function startOfTodayISO() {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now.toISOString();
}

function daysDiff(fromISO: string, toISO: string) {
  const ms = new Date(toISO).getTime() - new Date(fromISO).getTime();
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

export async function POST() {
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

  if (profile?.role !== "admin" && profile?.role !== "voditelj") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const limit = await checkApiRateLimit({
    userId: user.id,
    endpoint: "/api/invoice-reminders/run",
    maxRequests: 10,
    windowSeconds: 60
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
    );
  }

  const todayKey = toDateKey(new Date());
  const todayStartISO = startOfTodayISO();
  const settings = await getPublicAppSettings();
  if (!settings.reminder_enabled) {
    return NextResponse.json({ ok: true, disabled: true, message: "Reminder is turned off in settings." });
  }
  const upcomingDays = Math.max(1, Math.min(30, Number(settings.reminder_upcoming_days ?? 3)));
  const inThreeDays = new Date();
  inThreeDays.setDate(inThreeDays.getDate() + upcomingDays);
  const inThreeDaysKey = toDateKey(inThreeDays);

  const [{ data: invoices, error: invoiceError }, { data: recipients }] = await Promise.all([
    supabase
      .from("invoices")
      .select("id, invoice_no, project_id, due_date, amount, status, projects(name)")
      .eq("status", "issued")
      .not("due_date", "is", null)
      .lte("due_date", inThreeDaysKey),
    supabase
      .from("profiles")
      .select("id, role")
      .in("role", ["admin", "voditelj"])
  ]);

  if (invoiceError) {
    return NextResponse.json({ error: invoiceError.message }, { status: 500 });
  }

  const invoiceIds = (invoices ?? []).map((invoice) => invoice.id);
  const { data: existingLogs } =
    invoiceIds.length > 0
      ? await supabase
          .from("invoice_reminder_logs")
          .select("invoice_id, reminder_type")
          .in("invoice_id", invoiceIds)
          .gte("created_at", todayStartISO)
      : { data: [] as Array<{ invoice_id: string; reminder_type: "upcoming" | "overdue" }> };

  const existingLogSet = new Set(
    (existingLogs ?? []).map((log) => `${log.invoice_id}:${log.reminder_type}`)
  );

  const logRows: Array<{
    invoice_id: string;
    reminder_type: "upcoming" | "overdue";
    channel: string;
  }> = [];

  let sentCount = 0;
  const targetUsers = (recipients ?? []).map((row) => row.id);
  for (const invoice of invoices ?? []) {
    if (!invoice.due_date) continue;
    const delta = daysDiff(todayKey, invoice.due_date);
    const type: "upcoming" | "overdue" | null =
      delta < 0 ? "overdue" : delta <= upcomingDays ? "upcoming" : null;
    if (!type) continue;
    const dedupeKey = `${invoice.id}:${type}`;
    if (existingLogSet.has(dedupeKey)) continue;

    const projectName = Array.isArray(invoice.projects)
      ? (invoice.projects[0]?.name ?? "-")
      : ((invoice.projects as { name?: string } | null)?.name ?? "-");
    const dueLabel = invoice.due_date;
    const level = type === "overdue" ? "error" : "warning";
    const title =
      type === "overdue" ? "The invoice is due" : "The invoice is due soon";
    const message =
      type === "overdue"
        ? `Account ${invoice.invoice_no} ( ${projectName} ) is due ${dueLabel} .`
        : `Invoice ${invoice.invoice_no} ( ${projectName} ) is due ${dueLabel} .`;

    for (const targetUserId of targetUsers) {
      await pushNotification({
        userId: targetUserId,
        title,
        message,
        level,
        link: "/receipts",
        actorId: user.id
      });
      sentCount += 1;
    }

    logRows.push({
      invoice_id: invoice.id,
      reminder_type: type,
      channel: "in_app"
    });

    const webhookUrl = process.env.REMINDER_EMAIL_WEBHOOK_URL;
    if (webhookUrl) {
      try {
        await fetch(webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            invoice_id: invoice.id,
            invoice_no: invoice.invoice_no,
            project: projectName,
            due_date: invoice.due_date,
            amount: Number(invoice.amount ?? 0),
            reminder_type: type
          })
        });
        logRows.push({
          invoice_id: invoice.id,
          reminder_type: type,
          channel: "email"
        });
      } catch {
        // Keep scheduler resilient if email webhook is unreachable.
      }
    }
  }

  if (logRows.length > 0) {
    await supabase.from("invoice_reminder_logs").insert(logRows);
  }

  await writeAuditLog({
    userId: user.id,
    entity: "invoice_reminder",
    action: "run",
    payload: {
      invoices_checked: invoices?.length ?? 0,
      reminders_created: logRows.length,
      notifications_sent: sentCount
    }
  });

  return NextResponse.json({
    ok: true,
    checked: invoices?.length ?? 0,
    remindersCreated: logRows.length,
    notificationsSent: sentCount
  });
}
