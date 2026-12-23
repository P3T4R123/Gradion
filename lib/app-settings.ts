import { unstable_noStore as noStore } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  DEFAULT_FEATURE_TOGGLES,
  normalizeFeatureToggles,
  type FeatureToggles
} from "@/lib/features";
import { normalizeAmountFormat, type AmountFormat } from "@/lib/utils/money";

export type AppSettings = {
  app_name: string;
  company_name: string;
  company_address: string;
  company_oib: string;
  default_currency: string;
  amount_format: AmountFormat;
  feature_toggles: FeatureToggles;
  reverse_charge_project_ids: string[];
  invoice_prefix: string;
  reminder_enabled: boolean;
  reminder_upcoming_days: number;
  sidebar_theme: "blue" | "emerald" | "slate" | "amber";
};

const DEFAULT_APP_NAME = "Gradion";

function clean(value: string | undefined | null) {
  const next = String(value ?? "").trim();
  return next.length > 0 ? next : "";
}

function envDefaults(): AppSettings {
  const appName = DEFAULT_APP_NAME;
  return {
    app_name: appName,
    company_name: clean(process.env.COMPANY_NAME) || appName,
    company_address: clean(process.env.COMPANY_ADDRESS),
    company_oib: clean(process.env.COMPANY_OIB),
    default_currency: "EUR",
    amount_format: normalizeAmountFormat(process.env.NEXT_PUBLIC_AMOUNT_FORMAT),
    feature_toggles: { ...DEFAULT_FEATURE_TOGGLES },
    reverse_charge_project_ids: [],
    invoice_prefix: "INV",
    reminder_enabled: true,
    reminder_upcoming_days: 3,
    sidebar_theme: "blue"
  };
}

function normalizeReverseChargeProjectIds(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => String(item ?? "").trim())
    .filter(Boolean);
}

async function readAppSettings(): Promise<AppSettings> {
  const defaults = envDefaults();
  const url = clean(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anonKey = clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!url || !anonKey) return defaults;

  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("app_settings")
      .select(
        "app_name, company_name, company_address, company_oib, default_currency, amount_format, feature_toggles, invoice_prefix, reminder_enabled, reminder_upcoming_days, sidebar_theme"
      )
      .eq("id", true)
      .maybeSingle();

    if (!data) return defaults;

    return {
      app_name: DEFAULT_APP_NAME,
      company_name: clean(data.company_name) || defaults.company_name,
      company_address: clean(data.company_address),
      company_oib: clean(data.company_oib),
      default_currency: clean(data.default_currency).toUpperCase() || defaults.default_currency,
      amount_format: normalizeAmountFormat(data.amount_format),
      feature_toggles: normalizeFeatureToggles(data.feature_toggles),
      reverse_charge_project_ids: normalizeReverseChargeProjectIds(
        (data.feature_toggles as { reverse_charge_project_ids?: unknown } | null)?.reverse_charge_project_ids
      ),
      invoice_prefix: clean(data.invoice_prefix) || defaults.invoice_prefix,
      reminder_enabled: data.reminder_enabled ?? defaults.reminder_enabled,
      reminder_upcoming_days: Number(data.reminder_upcoming_days ?? defaults.reminder_upcoming_days),
      sidebar_theme:
        data.sidebar_theme === "emerald" ||
        data.sidebar_theme === "slate" ||
        data.sidebar_theme === "amber"
          ? data.sidebar_theme
          : defaults.sidebar_theme
    };
  } catch {
    return defaults;
  }
}

export async function getPublicAppSettings() {
  noStore();
  return readAppSettings();
}

export function getDefaultAppSettings() {
  return envDefaults();
}
