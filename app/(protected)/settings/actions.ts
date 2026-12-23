"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireStrictAdmin, requireUser } from "@/lib/auth";
import { FEATURE_KEYS, normalizeFeatureToggles } from "@/lib/features";
import { normalizeAmountFormat } from "@/lib/utils/money";
import { setSuccessToast } from "@/lib/toast";
import {
  PERMISSION_KEYS,
  defaultPermissionsForRole,
  isPermissionTemplateKey,
  normalizeRole,
  permissionsFromTemplate,
  type PermissionKey
} from "@/lib/permissions";
import { writeAuditLog } from "@/lib/audit";

function clean(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

export async function updateAppSettings(formData: FormData) {
  const user = await requireUser();
  await requireStrictAdmin();
  const supabase = await createClient();

  const appName = "Gradion";
  const companyName = clean(formData.get("company_name")) || appName;
  const companyAddress = clean(formData.get("company_address")) || null;
  const companyOib = clean(formData.get("company_oib")) || null;
  const defaultCurrency = clean(formData.get("default_currency")).toUpperCase() || "EUR";
  const amountFormat = normalizeAmountFormat(clean(formData.get("amount_format")));
  const featureToggles = normalizeFeatureToggles(
    Object.fromEntries(
      FEATURE_KEYS.map((key) => [key, clean(formData.get(`feature_${key}`)) === "on"])
    )
  );
  const invoicePrefix = clean(formData.get("invoice_prefix")).toUpperCase() || "INV";
  const reminderEnabled = clean(formData.get("reminder_enabled")) === "on";
  const reminderUpcomingDaysRaw = Number(formData.get("reminder_upcoming_days") ?? 3);
  const reminderUpcomingDays = Math.max(1, Math.min(30, Number.isFinite(reminderUpcomingDaysRaw) ? reminderUpcomingDaysRaw : 3));
  const sidebarThemeRaw = clean(formData.get("sidebar_theme")).toLowerCase();
  const sidebarTheme =
    sidebarThemeRaw === "emerald" ||
    sidebarThemeRaw === "slate" ||
    sidebarThemeRaw === "amber"
      ? sidebarThemeRaw
      : "blue";

  let { error: settingsError } = await supabase.from("app_settings").upsert(
    {
      id: true,
      app_name: appName,
      company_name: companyName,
      company_address: companyAddress,
      company_oib: companyOib,
      default_currency: defaultCurrency,
      amount_format: amountFormat,
      feature_toggles: featureToggles,
      invoice_prefix: invoicePrefix,
      reminder_enabled: reminderEnabled,
      reminder_upcoming_days: reminderUpcomingDays,
      sidebar_theme: sidebarTheme,
      updated_by: user.id,
      updated_at: new Date().toISOString()
    },
    { onConflict: "id" }
  );

  if (settingsError && settingsError.message.toLowerCase().includes("sidebar_theme")) {
    const fallback = await supabase.from("app_settings").upsert(
      {
        id: true,
        app_name: appName,
        company_name: companyName,
        company_address: companyAddress,
        company_oib: companyOib,
        default_currency: defaultCurrency,
        amount_format: amountFormat,
        feature_toggles: featureToggles,
        invoice_prefix: invoicePrefix,
        reminder_enabled: reminderEnabled,
        reminder_upcoming_days: reminderUpcomingDays,
        updated_by: user.id,
        updated_at: new Date().toISOString()
      },
      { onConflict: "id" }
    );
    settingsError = fallback.error;
  }

  if (settingsError) {
    redirect(`/settings?error=${encodeURIComponent(settingsError.message)}`);
  }

  await writeAuditLog({
    userId: user.id,
    entity: "app_settings",
    action: "update",
    payload: {
      app_name: appName,
      company_name: companyName,
      default_currency: defaultCurrency,
      amount_format: amountFormat,
      feature_keys_enabled: FEATURE_KEYS.filter((key) => featureToggles[key]).length,
      sidebar_theme: sidebarTheme
    }
  });

  const cookieStore = await cookies();
  cookieStore.set("amount_format", amountFormat, {
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365
  });
  cookieStore.set("sidebar_theme", sidebarTheme, {
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365
  });

  await setSuccessToast("Postavke su spremljene.");
  revalidatePath("/", "layout");
  revalidatePath("/login");
  revalidatePath("/dashboard");
  revalidatePath("/settings");
}

export async function createMemberLogin(formData: FormData) {
  const user = await requireUser();
  await requireStrictAdmin();
  const supabase = await createClient();

  const email = clean(formData.get("email")).toLowerCase();
  const password = clean(formData.get("password"));
  const role = normalizeRole(clean(formData.get("role")));

  if (!email || !password) return;

  let createdUserId = "";
  try {
    const adminClient = createAdminClient();
    const { data: created, error } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true
    });

    if (error || !created.user) {
      redirect(`/settings?error=${encodeURIComponent(error?.message ?? "Neuspjelo kreiranje korisnika.")}`);
    }
    createdUserId = created.user.id;
  } catch (err) {
    redirect(
      `/settings?error=${encodeURIComponent(
        err instanceof Error ? err.message : "Nedostaje service role key za kreiranje korisnika."
      )}`
    );
  }

  await supabase.from("profiles").update({ role, is_active: true }).eq("id", createdUserId);

  const defaults = defaultPermissionsForRole(role);
  if (!createdUserId) {
    redirect("/settings?error=Neuspjelo+kreiranje+korisnika.");
  }
  await supabase.from("member_permissions").upsert(
    {
      user_id: createdUserId,
      ...defaults,
      updated_by: user.id,
      updated_at: new Date().toISOString()
    },
    { onConflict: "user_id" }
  );

  await writeAuditLog({
    userId: user.id,
    entity: "member",
    entityId: createdUserId,
    action: "create",
    payload: { email, role }
  });

  await setSuccessToast("Novi član je kreiran.");
  revalidatePath("/settings");
}

export async function updateMemberAccess(formData: FormData) {
  const user = await requireUser();
  await requireStrictAdmin();
  const supabase = await createClient();

  const memberId = clean(formData.get("member_id"));
  const mode = clean(formData.get("mode"));
  const templateRaw = clean(formData.get("template_key"));
  const roleInput = normalizeRole(clean(formData.get("role")));
  const isActive = clean(formData.get("is_active")) === "on";
  if (!memberId) return;
  if (memberId === user.id && !isActive) {
    redirect("/settings?error=Ne+mozes+deaktivirati+svoj+korisnicki+racun.");
  }

  let role = roleInput;
  let permissions = {} as Record<PermissionKey, boolean>;

  if (mode === "template") {
    if (!isPermissionTemplateKey(templateRaw)) {
      redirect("/settings?error=Odaberi+validan+template+za+prava.");
    }
    const template = permissionsFromTemplate(templateRaw);
    role = template.role;
    permissions = { ...template.permissions };
  } else {
    for (const key of PERMISSION_KEYS) {
      permissions[key] = clean(formData.get(`perm_${key}`)) === "on";
    }
  }

  if (role === "admin") {
    for (const key of PERMISSION_KEYS) permissions[key] = true;
  }
  if (role !== "admin") {
    permissions.settings = false;
  }

  await supabase
    .from("profiles")
    .update({ role, is_active: isActive })
    .eq("id", memberId);

  await supabase.from("member_permissions").upsert(
    {
      user_id: memberId,
      ...permissions,
      updated_by: user.id,
      updated_at: new Date().toISOString()
    },
    { onConflict: "user_id" }
  );

  await writeAuditLog({
    userId: user.id,
    entity: "member",
    entityId: memberId,
    action: "permissions_update",
    payload: {
      role,
      is_active: isActive,
      mode: mode || "save",
      template: mode === "template" ? templateRaw : null
    }
  });

  await setSuccessToast(mode === "template" ? "Template prava je primijenjen." : "Prava člana su spremljena.");
  revalidatePath("/settings");
}

export async function setMemberTemporaryPassword(formData: FormData) {
  const user = await requireUser();
  await requireStrictAdmin();

  const memberId = clean(formData.get("member_id"));
  const password = clean(formData.get("password"));
  if (!memberId || !password) return;
  if (password.length < 8) {
    redirect("/settings?error=Lozinka+mora+imati+najmanje+8+znakova.");
  }

  let passwordUpdated = false;
  try {
    const adminClient = createAdminClient();
    const { error } = await adminClient.auth.admin.updateUserById(memberId, { password });
    if (error) {
      redirect(`/settings?error=${encodeURIComponent(error.message || "Neuspjelo postavljanje lozinke.")}`);
    }
    passwordUpdated = true;
  } catch (err) {
    redirect(
      `/settings?error=${encodeURIComponent(
        err instanceof Error ? err.message : "Nedostaje service role key za promjenu lozinke."
      )}`
    );
  }

  if (!passwordUpdated) return;

  await writeAuditLog({
    userId: user.id,
    entity: "member",
    entityId: memberId,
    action: "password_reset",
    payload: { temporary: true }
  });

  await setSuccessToast("Privremena lozinka je postavljena.");
  revalidatePath("/settings");
}
