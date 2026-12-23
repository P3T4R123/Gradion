export type MaterialIconKey =
  | "generic"
  | "brick"
  | "concrete"
  | "sand"
  | "steel"
  | "wood"
  | "insulation"
  | "paint"
  | "pipe"
  | "cable"
  | "roof"
  | "tile"
  | "glass";

export const MATERIAL_ICON_OPTIONS: Array<{
  key: MaterialIconKey;
  emoji: string;
  label: string;
}> = [
  { key: "generic", emoji: "📦", label: "Opci materijal" },
  { key: "brick", emoji: "🧱", label: "Cigla / blok" },
  { key: "concrete", emoji: "🏗️", label: "Beton" },
  { key: "sand", emoji: "🏜️", label: "Pijesak / agregat" },
  { key: "steel", emoji: "🔩", label: "Celik / armatura" },
  { key: "wood", emoji: "🪵", label: "Drvo" },
  { key: "insulation", emoji: "🧰", label: "Izolacija" },
  { key: "paint", emoji: "🎨", label: "Boja / premaz" },
  { key: "pipe", emoji: "🚰", label: "Cijevi" },
  { key: "cable", emoji: "🔌", label: "Kabel" },
  { key: "roof", emoji: "🏠", label: "Krovni materijal" },
  { key: "tile", emoji: "🧩", label: "Plocice / obloge" },
  { key: "glass", emoji: "🪟", label: "Staklo" }
];

const ICON_MAP = new Map(MATERIAL_ICON_OPTIONS.map((item) => [item.key, item]));
const ICON_ORDER = new Map(
  [...MATERIAL_ICON_OPTIONS]
    .sort((a, b) => a.label.localeCompare(b.label, "hr"))
    .map((item, index) => [item.key, index])
);

export function normalizeMaterialIconKey(raw: string | null | undefined): MaterialIconKey {
  const value = String(raw ?? "").trim().toLowerCase();
  if (ICON_MAP.has(value as MaterialIconKey)) {
    return value as MaterialIconKey;
  }
  return "generic";
}

export function materialIconEmoji(iconKey: string | null | undefined) {
  return ICON_MAP.get(normalizeMaterialIconKey(iconKey))?.emoji ?? "📦";
}

export function materialIconLabel(iconKey: string | null | undefined) {
  return ICON_MAP.get(normalizeMaterialIconKey(iconKey))?.label ?? "Opci materijal";
}

export function materialIconOrder(iconKey: string | null | undefined) {
  return ICON_ORDER.get(normalizeMaterialIconKey(iconKey)) ?? 999;
}
