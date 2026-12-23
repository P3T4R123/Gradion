export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function formatCurrency(value: number) {
  return new Intl.NumberFormat("hr-HR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatDateShort(value: string | null | undefined) {
  if (!value) return "bez datuma";
  return new Intl.DateTimeFormat("hr-HR", {
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(value));
}

export function formatDateLong(value: string | null | undefined) {
  if (!value) return "bez datuma";
  return new Intl.DateTimeFormat("hr-HR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}
