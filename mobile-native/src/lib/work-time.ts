export function getWorkDuration(start: string, end: string) {
  const pattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!pattern.test(start) || !pattern.test(end)) return null;
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const difference = minutes(end) - minutes(start);
  if (!difference) return null;
  const total = difference < 0 ? difference + 1440 : difference;
  return { minutes: total, hours: Math.round(total / 60 * 100) / 100, overnight: difference < 0 };
}

export function formatWorkDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} h` : "", rest ? `${rest} min` : ""].filter(Boolean).join(" ");
}
