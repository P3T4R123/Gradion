import { formatDate, formatDateShort } from "@/lib/utils/date";

export function formatDateHR(value: string | Date | null | undefined) {
  return formatDate(value);
}

export function formatDateShortHR(value: string | Date | null | undefined) {
  return formatDateShort(value);
}
