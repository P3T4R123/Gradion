export type CostSheetHeaderTemplate = {
  sheet_name: string;
  project_code: string;
  status: "draft" | "final";
  currency: "EUR";
};

export type CostSheetLineTemplate = {
  line_no: number;
  item_type: "category" | "section" | "item" | "subitem";
  code: string;
  parent_code: string;
  sub_label: string;
  description: string;
  unit: string;
  quantity: number;
  unit_price: number;
  note: string;
};

export const templateHeader: CostSheetHeaderTemplate[] = [
  {
    sheet_name: "Bill of quantities example",
    project_code: "PROJEKT-001",
    status: "draft",
    currency: "EUR"
  }
];

export const templateLines: CostSheetLineTemplate[] = [
  {
    line_no: 1,
    item_type: "category",
    code: "1.",
    parent_code: "",
    sub_label: "",
    description: "PREPARATORY WORKS, DISMANTLING, DEMOLITIONS AND OTHER WORKS",
    unit: "-",
    quantity: 0,
    unit_price: 0,
    note: ""
  },
  {
    line_no: 2,
    item_type: "section",
    code: "1.1",
    parent_code: "1.",
    sub_label: "",
    description: "PRIPREMNI RADOVI",
    unit: "-",
    quantity: 0,
    unit_price: 0,
    note: ""
  },
  {
    line_no: 3,
    item_type: "item",
    code: "1.1.1",
    parent_code: "1.1",
    sub_label: "",
    description:
      "Construction site organization with construction site fence, construction site board and all necessary elements.",
    unit: "kom",
    quantity: 1,
    unit_price: 1250,
    note: "Example of a main item"
  },
  {
    line_no: 4,
    item_type: "subitem",
    code: "",
    parent_code: "1.1.1",
    sub_label: "a",
    description: "Fencing and signs",
    unit: "kom",
    quantity: 1,
    unit_price: 450,
    note: ""
  },
  {
    line_no: 5,
    item_type: "subitem",
    code: "",
    parent_code: "1.1.1",
    sub_label: "b",
    description: "Site cabin and portable toilet",
    unit: "kom",
    quantity: 1,
    unit_price: 800,
    note: ""
  },
  {
    line_no: 6,
    item_type: "item",
    code: "3.2",
    parent_code: "1.",
    sub_label: "",
    description: "Example of a flexible item code (not necessarily 1.1.2).",
    unit: "m3",
    quantity: 5.63,
    unit_price: 162.9,
    note: ""
  }
];

export function escapeCsvCell(value: unknown) {
  const text = String(value ?? "");
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function rowsToCsv<T extends Record<string, unknown>>(rows: T[]) {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const headerLine = headers.map(escapeCsvCell).join(",");
  const dataLines = rows.map((row) =>
    headers.map((key) => escapeCsvCell(row[key])).join(",")
  );
  return [headerLine, ...dataLines].join("\n");
}
