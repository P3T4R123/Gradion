export type CostSheetTemplateKey =
  | "renovation_interior"
  | "facade_envelope"
  | "installation_mep"
  | "site_works";

type CostSheetTemplateRow = {
  item_type: "category" | "item";
  code: string;
  description: string;
  unit: string;
  quantity: number;
  unit_price: number;
};

type CostSheetTemplateDefinition = {
  key: CostSheetTemplateKey;
  label: string;
  description: string;
  rows: CostSheetTemplateRow[];
};

const TEMPLATE_DEFINITIONS: CostSheetTemplateDefinition[] = [
  {
    key: "renovation_interior",
    label: "Renovacija interijera",
    description: "Stanovi, uredski prostori i lagani unutarnji radovi.",
    rows: [
      { item_type: "category", code: "1.", description: "Pripremni radovi", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "1.1", description: "Zastita prostora i opreme", unit: "paušal", quantity: 1, unit_price: 0 },
      { item_type: "item", code: "1.2", description: "Demontaza i odvoz", unit: "paušal", quantity: 1, unit_price: 0 },
      { item_type: "category", code: "2.", description: "Gradjevinski radovi", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.1", description: "Gips kartonski radovi", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.2", description: "Zidarski i sanacijski radovi", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "category", code: "3.", description: "Zavrsni radovi", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "3.1", description: "Soboslikarski radovi", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "3.2", description: "Podopolagacki radovi", unit: "m2", quantity: 0, unit_price: 0 }
    ]
  },
  {
    key: "facade_envelope",
    label: "Fasada i ovojnica",
    description: "Toplinska ovojnica, limarija, zavrsna obrada fasade.",
    rows: [
      { item_type: "category", code: "1.", description: "Skela i priprema", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "1.1", description: "Montaža i najam skele", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "1.2", description: "Priprema podloge", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "category", code: "2.", description: "Fasadni sustav", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.1", description: "Toplinska izolacija", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.2", description: "Armaturni sloj i mrežica", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.3", description: "Zavrsna dekorativna zbuka", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "category", code: "3.", description: "Limarski detalji", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "3.1", description: "Opšavi, klupcice i okapnice", unit: "m", quantity: 0, unit_price: 0 }
    ]
  },
  {
    key: "installation_mep",
    label: "Instalacije",
    description: "Elektro, voda, odvodnja i pomoćni instalaterski radovi.",
    rows: [
      { item_type: "category", code: "1.", description: "Priprema i trasa", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "1.1", description: "Štemanje i priprema trasa", unit: "m", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "1.2", description: "Bušenja i prolazi", unit: "kom", quantity: 0, unit_price: 0 },
      { item_type: "category", code: "2.", description: "Elektro instalacije", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.1", description: "Polaganje kabela i cijevi", unit: "m", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.2", description: "Montaža utičnica i prekidača", unit: "kom", quantity: 0, unit_price: 0 },
      { item_type: "category", code: "3.", description: "Vodovod i odvodnja", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "3.1", description: "Razvod cijevi", unit: "m", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "3.2", description: "Montaža sanitarne opreme", unit: "kom", quantity: 0, unit_price: 0 }
    ]
  },
  {
    key: "site_works",
    label: "Vanjski i zemljani radovi",
    description: "Priprema terena, iskopi, tampon i završne vanjske površine.",
    rows: [
      { item_type: "category", code: "1.", description: "Priprema gradilista", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "1.1", description: "Iskolčenje i priprema", unit: "paušal", quantity: 1, unit_price: 0 },
      { item_type: "item", code: "1.2", description: "Čišćenje i odvoz viška", unit: "m3", quantity: 0, unit_price: 0 },
      { item_type: "category", code: "2.", description: "Zemljani radovi", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.1", description: "Iskop i planiranje", unit: "m3", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.2", description: "Nasipavanje i tampon", unit: "m3", quantity: 0, unit_price: 0 },
      { item_type: "category", code: "3.", description: "Zavrsne vanjske povrsine", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "3.1", description: "Betonski rubnjaci", unit: "m", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "3.2", description: "Oplocnici ili asfalt", unit: "m2", quantity: 0, unit_price: 0 }
    ]
  }
];

export function getCostSheetTemplateOptions() {
  return TEMPLATE_DEFINITIONS.map(({ key, label, description }) => ({
    key,
    label,
    description
  }));
}

export function isCostSheetTemplateKey(value: string): value is CostSheetTemplateKey {
  return TEMPLATE_DEFINITIONS.some((template) => template.key === value);
}

export function buildCostSheetTemplateItems(costSheetId: string, templateKey: CostSheetTemplateKey) {
  const template = TEMPLATE_DEFINITIONS.find((item) => item.key === templateKey);
  if (!template) return [];

  return template.rows.map((row, index) => ({
    id: crypto.randomUUID(),
    cost_sheet_id: costSheetId,
    position: index + 1,
    item_type: row.item_type,
    parent_item_id: null,
    sub_label: null,
    code: row.code,
    description: row.description,
    unit: row.unit,
    quantity: row.quantity,
    unit_price: row.unit_price
  }));
}
