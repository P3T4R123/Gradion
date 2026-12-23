export const uiGlossary = {
  save: "Save",
  saveChanges: "Save changes",
  expenseSingular: "Expense",
  expensePlural: "Expenses",
  receiptSingular: "Invoice",
  receiptPlural: "Invoices",
  emptyTable: "No records to display."
} as const;

export type GlossaryKey = keyof typeof uiGlossary;

export function term(key: GlossaryKey) {
  return uiGlossary[key];
}
