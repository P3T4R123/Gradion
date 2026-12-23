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
    label: "Interior renovation",
    description: "Apartments, offices, and light interior works.",
    rows: [
      { item_type: "category", code: "1.", description: "Preparatory work", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "1.1", description: "Protect premises and equipment", unit: "lump sum", quantity: 1, unit_price: 0 },
      { item_type: "item", code: "1.2", description: "Dismantling and removal", unit: "lump sum", quantity: 1, unit_price: 0 },
      { item_type: "category", code: "2.", description: "Construction work", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.1", description: "Drywall work", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.2", description: "Masonry and repairs", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "category", code: "3.", description: "Final works", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "3.1", description: "Painting and decorating", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "3.2", description: "Flooring", unit: "m2", quantity: 0, unit_price: 0 }
    ]
  },
  {
    key: "facade_envelope",
    label: "Facade and envelope",
    description: "Thermal envelope, sheet metal, finishing of the facade.",
    rows: [
      { item_type: "category", code: "1.", description: "Scaffolding and preparation", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "1.1", description: "Installation and rental of scaffolding", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "1.2", description: "Surface preparation", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "category", code: "2.", description: "Facade system", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.1", description: "Thermal insulation", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.2", description: "Reinforcement layer and mesh", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.3", description: "Decorative render finish", unit: "m2", quantity: 0, unit_price: 0 },
      { item_type: "category", code: "3.", description: "Sheet metal details", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "3.1", description: "Skirtings, eaves and gutters", unit: "m", quantity: 0, unit_price: 0 }
    ]
  },
  {
    key: "installation_mep",
    label: "Building services",
    description: "Electricity, water, drainage and auxiliary installation works.",
    rows: [
      { item_type: "category", code: "1.", description: "Preparation and routing", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "1.1", description: "Cleaning and preparation of routes", unit: "m", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "1.2", description: "Drilling and passages", unit: "kom", quantity: 0, unit_price: 0 },
      { item_type: "category", code: "2.", description: "Electrical installation", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.1", description: "Cable and pipe installation", unit: "m", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.2", description: "Installation of sockets and switches", unit: "kom", quantity: 0, unit_price: 0 },
      { item_type: "category", code: "3.", description: "Plumbing and drainage", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "3.1", description: "Pipework distribution", unit: "m", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "3.2", description: "Installation of sanitary equipment", unit: "kom", quantity: 0, unit_price: 0 }
    ]
  },
  {
    key: "site_works",
    label: "Exterior and earthworks",
    description: "Ground preparation, excavations, buffer and final exterior surfaces.",
    rows: [
      { item_type: "category", code: "1.", description: "Preparation of construction plan", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "1.1", description: "Staking and preparation", unit: "lump sum", quantity: 1, unit_price: 0 },
      { item_type: "item", code: "1.2", description: "Cleaning and removal of excess", unit: "m3", quantity: 0, unit_price: 0 },
      { item_type: "category", code: "2.", description: "Earthworks", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.1", description: "Excavation and grading", unit: "m3", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "2.2", description: "Backfill and subbase", unit: "m3", quantity: 0, unit_price: 0 },
      { item_type: "category", code: "3.", description: "Exterior surface finishes", unit: "-", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "3.1", description: "Concrete curbs", unit: "m", quantity: 0, unit_price: 0 },
      { item_type: "item", code: "3.2", description: "Pavers or asphalt", unit: "m2", quantity: 0, unit_price: 0 }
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
