export type Role = "admin" | "voditelj" | "radnik";

export type TabKey = "home" | "projects" | "expense" | "hours" | "team";

export type Profile = {
  id: string;
  role: Role;
  is_active: boolean;
};

export type Project = {
  id: string;
  name: string;
  client: string | null;
  status: string;
  start_date: string | null;
  contract_value: number | null;
};

export type ProjectDocumentKind =
  | "project"
  | "cost_sheet"
  | "estimate"
  | "situation"
  | "situation_items"
  | "recap"
  | "unfinished"
  | "construction_book"
  | "invoice"
  | "legacy";

export type ProjectDocument = {
  id: string;
  project_id: string;
  kind: ProjectDocumentKind;
  title: string;
  subtitle: string;
  url: string;
  format: "PDF" | "XLSX" | "WEB";
};

export type ProjectFinancial = {
  projectId: string;
  plan: number;
  executedNet: number;
  invoiced: number;
  remainingToBill: number;
  executionPct: number;
  billedPct: number;
};

export type MobileFinancials = {
  plan: number;
  executedNet: number;
  invoiced: number;
  remainingToBill: number;
  executionPct: number;
  billedPct: number;
  projects: ProjectFinancial[];
};

export type UnfinishedItem = {
  id: string;
  project_id: string;
  project_name: string;
  sheet_name: string;
  display_code: string;
  description: string;
  unit: string;
  remaining_quantity: number;
  remaining_amount: number;
};

export type Worker = {
  id: string;
  name: string;
  hourly_rate: number | null;
  pay_basis?: 'hourly' | 'daily';
  daily_rate?: number;
  daily_mode?: 'full' | 'proportional';
  daily_hours?: number;
  is_active: boolean;
};

export type MaterialCatalogItem = {
  id: string;
  name: string;
  unit: string | null;
  unit_price: number | null;
  icon_key?: string | null;
  is_active: boolean;
};

export type ExpenseCategory = {
  id: string;
  name: string;
};

export type RelationName = {
  name: string;
} | null;

export type ExpenseRow = {
  id: string;
  project_id: string | null;
  scope: "project" | "overhead";
  amount: number;
  category: string;
  description: string | null;
  image_url: string | null;
  date: string;
  created_at: string;
  projects: RelationName;
};

export type WorkLogRow = {
  id: string;
  worker_id: string;
  project_id: string;
  hours: number;
  start_time?: string | null;
  end_time?: string | null;
  date: string;
  note: string | null;
  projects: RelationName;
  workers: RelationName;
};

export type PickedReceipt = {
  uri: string;
  fileName: string;
  mimeType: string;
};

export type ExpenseFormState = {
  scope: "project" | "overhead";
  projectId: string;
  amount: string;
  category: string;
  materialCatalogId: string;
  materialQuantity: string;
  description: string;
  date: string;
  receipt: PickedReceipt | null;
};

export type HoursFormState = {
  projectId: string;
  workerIds: string[];
  startTime: string;
  endTime: string;
  date: string;
  note: string;
};
