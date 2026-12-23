export const FEATURE_KEYS = [
  "grouped_navigation",
  "command_palette",
  "mobile_quick_actions",
  "dashboard",
  "notifications",
  "search",
  "projects",
  "quick_entry",
  "cost_sheets",
  "cost_sheet_progress",
  "situations",
  "change_orders",
  "alerts",
  "audit",
  "expenses",
  "income",
  "workers",
  "work_logs",
  "ai",
  "accounting_export",
  "receipts",
  "export",
  "project_timeline",
  "margin_simulator"
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type FeatureToggles = Record<FeatureKey, boolean>;

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  grouped_navigation: "Grupirana navigacija",
  command_palette: "Command palette (Ctrl+K)",
  mobile_quick_actions: "Mobile quick actions",
  dashboard: "Dashboard",
  notifications: "Notifications",
  search: "Search",
  projects: "Projects",
  quick_entry: "Quick entry",
  cost_sheets: "Bills of quantities",
  cost_sheet_progress: "Unfinished items",
  situations: "Progress certificates",
  change_orders: "Change orders",
  alerts: "Alerts",
  audit: "Audit log",
  expenses: "Expenses",
  income: "Income",
  workers: "Workers",
  work_logs: "Time logs",
  ai: "AI Assistant",
  accounting_export: "Accounting",
  receipts: "Invoices",
  export: "Export",
  project_timeline: "Project timeline",
  margin_simulator: "What-if margin simulator"
};

export const DEFAULT_FEATURE_TOGGLES: FeatureToggles = {
  grouped_navigation: true,
  command_palette: true,
  mobile_quick_actions: true,
  dashboard: true,
  notifications: true,
  search: true,
  projects: true,
  quick_entry: true,
  cost_sheets: true,
  cost_sheet_progress: true,
  situations: true,
  change_orders: true,
  alerts: true,
  audit: true,
  expenses: true,
  income: true,
  workers: true,
  work_logs: true,
  ai: true,
  accounting_export: true,
  receipts: true,
  export: true,
  project_timeline: true,
  margin_simulator: true
};

export const FEATURE_GROUPS: Array<{
  key: "ui" | "core" | "operations" | "finance" | "analytics";
  label: string;
  keys: FeatureKey[];
}> = [
  {
    key: "ui",
    label: "Interface and productivity",
    keys: ["grouped_navigation", "command_palette", "mobile_quick_actions"]
  },
  {
    key: "core",
    label: "Core modules",
    keys: ["dashboard", "notifications", "search", "projects", "quick_entry"]
  },
  {
    key: "operations",
    label: "Operational construction sites",
    keys: ["workers", "work_logs", "cost_sheets", "cost_sheet_progress", "situations", "change_orders", "project_timeline", "margin_simulator"]
  },
  {
    key: "finance",
    label: "Finance",
    keys: ["expenses", "income", "receipts", "accounting_export", "export"]
  },
  {
    key: "analytics",
    label: "Analytics and control",
    keys: ["alerts", "audit", "ai"]
  }
];

export function normalizeFeatureToggles(raw: unknown): FeatureToggles {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_FEATURE_TOGGLES };
  const source = raw as Record<string, unknown>;
  const next = { ...DEFAULT_FEATURE_TOGGLES };
  for (const key of FEATURE_KEYS) {
    if (typeof source[key] === "boolean") {
      next[key] = source[key] as boolean;
    }
  }
  return next;
}

export function featureForPath(pathname: string): FeatureKey | null {
  if (pathname.startsWith("/dashboard")) return "dashboard";
  if (pathname.startsWith("/notifications")) return "notifications";
  if (pathname.startsWith("/search")) return "search";
  if (pathname.startsWith("/projects/") && pathname.includes("/timeline")) return "project_timeline";
  if (pathname.startsWith("/projects")) return "projects";
  if (pathname.startsWith("/assets")) return "projects";
  if (pathname.startsWith("/quick-entry")) return "quick_entry";
  if (pathname.startsWith("/material-prices")) return "cost_sheets";
  if (pathname.startsWith("/cost-sheets/progress")) return "cost_sheet_progress";
  if (pathname.startsWith("/cost-sheets")) return "cost_sheets";
  if (pathname.startsWith("/situations")) return "situations";
  if (pathname.startsWith("/change-orders")) return "change_orders";
  if (pathname.startsWith("/alerts")) return "alerts";
  if (pathname.startsWith("/audit")) return "audit";
  if (pathname.startsWith("/expenses")) return "expenses";
  if (pathname.startsWith("/income")) return "income";
  if (pathname.startsWith("/workers")) return "workers";
  if (pathname.startsWith("/work-logs")) return "work_logs";
  if (pathname.startsWith("/ai")) return "ai";
  if (pathname.startsWith("/accounting-export")) return "accounting_export";
  if (pathname.startsWith("/receipts")) return "receipts";
  if (pathname.startsWith("/export")) return "export";
  return null;
}
