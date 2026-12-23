const legacyLabels: Record<string, string> = {
  alat: "Tools",
  gorivo: "Fuel",
  materijal: "Materials",
  najam: "Rental",
  ostalo: "Other",
  prijevoz: "Transport"
};

export function expenseCategoryLabel(value: string) {
  return Object.hasOwn(legacyLabels, value.toLowerCase()) ? legacyLabels[value.toLowerCase()] : value;
}

export function expenseCategoryValue(label: string) {
  const match = Object.entries(legacyLabels).find(([, english]) => english.toLowerCase() === label.trim().toLowerCase());
  return match?.[0] ?? label;
}
