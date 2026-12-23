export const uiGlossary = {
  save: "Spremi",
  saveChanges: "Spremi izmjene",
  expenseSingular: "Trošak",
  expensePlural: "Troškovi",
  receiptSingular: "Račun",
  receiptPlural: "Računi",
  emptyTable: "Nema podataka za prikaz."
} as const;

export type GlossaryKey = keyof typeof uiGlossary;

export function term(key: GlossaryKey) {
  return uiGlossary[key];
}
