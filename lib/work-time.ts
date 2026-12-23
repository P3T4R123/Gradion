const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function normalizeWorkTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const time = value.length === 8 && value.endsWith(":00") ? value.slice(0, 5) : value;
  return TIME_PATTERN.test(time) ? time : null;
}

export function getWorkDuration(start: unknown, end: unknown) {
  const startTime = normalizeWorkTime(start);
  const endTime = normalizeWorkTime(end);
  if (!startTime || !endTime) return null;
  const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const difference = toMinutes(endTime) - toMinutes(startTime);
  if (difference === 0) return null;
  const minutes = difference < 0 ? difference + 24 * 60 : difference;
  return { minutes, hours: Math.round((minutes / 60) * 100) / 100, overnight: difference < 0 };
}

export function formatWorkDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 ? `${hours} h` : "", rest > 0 ? `${rest} min` : ""].filter(Boolean).join(" ") || "0 min";
}

/** Recalculate on the server; never trust a submitted hours total for a time range. */
export function resolveWorkTime(input: { start_time?: unknown; end_time?: unknown; hours?: unknown }) {
  const hasRange = Boolean(input.start_time || input.end_time);
  if (hasRange) {
    const start_time = normalizeWorkTime(input.start_time);
    const end_time = normalizeWorkTime(input.end_time);
    const duration = getWorkDuration(start_time, end_time);
    if (!duration) throw new Error("Odaberi različito vrijeme početka i kraja rada.");
    return { start_time, end_time, hours: duration.hours };
  }
  const hours = Number(String(input.hours ?? "").replace(",", "."));
  if (!Number.isFinite(hours) || hours <= 0) throw new Error("Unesi valjan broj radnih sati.");
  return { start_time: null, end_time: null, hours };
}

export function workTimeFromForm(formData: FormData) {
  return resolveWorkTime({
    start_time: formData.get("start_time"),
    end_time: formData.get("end_time"),
    hours: formData.get("hours"),
  });
}
