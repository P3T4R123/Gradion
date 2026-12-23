export const MATERIAL_UNITS = [
  { value: "kom", label: "kom" },
  { value: "m", label: "m" },
  { value: "cm", label: "cm" },
  { value: "m2", label: "m2" },
  { value: "m3", label: "m3" },
  { value: "VR", label: "VR (vreca)" },
  { value: "kg", label: "kg" },
  { value: "t", label: "t" },
  { value: "l", label: "l" },
  { value: "sat", label: "sat" },
  { value: "dan", label: "dan" }
] as const;

export type MaterialUnit = (typeof MATERIAL_UNITS)[number]["value"];

const UNIT_SET = new Set<string>(MATERIAL_UNITS.map((unit) => unit.value));

export function normalizeMaterialUnit(raw: string | null | undefined, fallback: MaterialUnit = "kom") {
  const value = String(raw ?? "").trim();
  if (UNIT_SET.has(value)) return value as MaterialUnit;
  return fallback;
}
