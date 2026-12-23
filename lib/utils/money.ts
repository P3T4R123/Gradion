export type AmountFormat = "hr" | "us";

type FormatNumberOptions = {
  format?: AmountFormat | null | undefined;
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
  fallback?: string;
};

type FormatMoneyOptions = FormatNumberOptions & {
  currency?: string | null | undefined;
  withCurrency?: boolean;
};

function toNumber(value: number | string | null | undefined) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const cleaned = value.trim().replace(/\s+/g, "").replace(",", ".");
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function normalizeAmountFormat(value: unknown): AmountFormat {
  return String(value ?? "").trim().toLowerCase() === "us" ? "us" : "hr";
}

export function amountFormatLabel(format: AmountFormat) {
  return format === "us" ? "10,891.48" : "10.891,48";
}

export function amountFormatLocale(format: AmountFormat) {
  return format === "us" ? "en-US" : "hr-HR";
}

export function formatAmount(
  value: number | string | null | undefined,
  options: FormatNumberOptions = {}
) {
  const numeric = toNumber(value);
  if (numeric === null) return options.fallback ?? "-";

  const format = normalizeAmountFormat(options.format);
  const minimumFractionDigits = options.minimumFractionDigits ?? 2;
  const maximumFractionDigits = options.maximumFractionDigits ?? minimumFractionDigits;
  return new Intl.NumberFormat(amountFormatLocale(format), {
    minimumFractionDigits,
    maximumFractionDigits
  }).format(numeric);
}

export function formatMoney(
  value: number | string | null | undefined,
  options: FormatMoneyOptions = {}
) {
  const formatted = formatAmount(value, options);
  if (!options.withCurrency && options.withCurrency !== undefined) return formatted;

  const currency = String(options.currency ?? "EUR").trim().toUpperCase() || "EUR";
  if (formatted === (options.fallback ?? "-")) return formatted;
  return `${formatted} ${currency}`;
}

export function formatMoneyFromCents(
  cents: number | string | null | undefined,
  options: Omit<FormatMoneyOptions, "fallback"> & { fallback?: string } = {}
) {
  const numeric = toNumber(cents);
  if (numeric === null) return options.fallback ?? "-";
  return formatMoney(numeric / 100, options);
}
