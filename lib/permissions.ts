export const PERMISSION_KEYS = [
  "dashboard",
  "notifications",
  "search",
  "projects",
  "quick_entry",
  "cost_sheets",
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
  "settings"
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];
export const MEMBER_ROLES = ["admin", "voditelj", "radnik"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];
export const PERMISSION_TEMPLATE_KEYS = [
  "radnik_basic",
  "voditelj_teren",
  "voditelj_ured",
  "admin_full"
] as const;
export type PermissionTemplateKey = (typeof PERMISSION_TEMPLATE_KEYS)[number];

export type MemberPermissions = Record<PermissionKey, boolean>;

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  dashboard: "Dashboard",
  notifications: "Notifikacije",
  search: "Pretraga",
  projects: "Projekti",
  quick_entry: "Brzi unos",
  cost_sheets: "Troškovnici",
  situations: "Privremene situacije",
  change_orders: "Aneksi",
  alerts: "Upozorenja",
  audit: "Audit",
  expenses: "Troškovi",
  income: "Prihodi",
  workers: "Radnici",
  work_logs: "Radni sati",
  ai: "AI Assistant",
  accounting_export: "Knjigovodstvo",
  receipts: "Računi i fakture",
  export: "Export",
  settings: "Postavke"
};

export const PERMISSION_TEMPLATE_LABELS: Record<PermissionTemplateKey, string> = {
  radnik_basic: "Radnik - osnovno",
  voditelj_teren: "Voditelj - teren",
  voditelj_ured: "Voditelj - ured",
  admin_full: "Admin - puni pristup"
};

export function permissionColumnsSql() {
  return PERMISSION_KEYS.join(", ");
}

export function normalizeRole(role: string): MemberRole {
  if (role === "admin") return "admin";
  if (role === "voditelj") return "voditelj";
  return "radnik";
}

export function defaultPermissionsForRole(role: string): MemberPermissions {
  const base: MemberPermissions = {
    dashboard: true,
    notifications: true,
    search: true,
    projects: true,
    quick_entry: true,
    cost_sheets: false,
    situations: false,
    change_orders: false,
    alerts: false,
    audit: false,
    expenses: true,
    income: true,
    workers: true,
    work_logs: true,
    ai: false,
    accounting_export: false,
    receipts: false,
    export: true,
    settings: false
  };

  if (role === "voditelj") {
    return {
      ...base,
      cost_sheets: true,
      situations: true,
      change_orders: true,
      alerts: true,
      audit: false,
      ai: true,
      accounting_export: true,
      receipts: true
    };
  }

  if (role === "admin") {
    return Object.fromEntries(PERMISSION_KEYS.map((key) => [key, true])) as MemberPermissions;
  }

  return base;
}

export function isPermissionTemplateKey(value: string): value is PermissionTemplateKey {
  return (PERMISSION_TEMPLATE_KEYS as readonly string[]).includes(value);
}

export function permissionsFromTemplate(template: PermissionTemplateKey): {
  role: MemberRole;
  permissions: MemberPermissions;
} {
  if (template === "admin_full") {
    return {
      role: "admin",
      permissions: defaultPermissionsForRole("admin")
    };
  }

  if (template === "radnik_basic") {
    return {
      role: "radnik",
      permissions: defaultPermissionsForRole("radnik")
    };
  }

  if (template === "voditelj_teren") {
    const base = defaultPermissionsForRole("voditelj");
    return {
      role: "voditelj",
      permissions: {
        ...base,
        income: false,
        accounting_export: false,
        ai: false,
        audit: false
      }
    };
  }

  const base = defaultPermissionsForRole("voditelj");
  return {
    role: "voditelj",
    permissions: {
      ...base,
      quick_entry: false
    }
  };
}

export function mergePermissionsForRole(
  role: string,
  row: Partial<Record<PermissionKey, boolean>> | null | undefined
) {
  if (role === "admin") {
    return defaultPermissionsForRole("admin");
  }
  const defaults = defaultPermissionsForRole(role);
  const merged: MemberPermissions = { ...defaults };
  for (const key of PERMISSION_KEYS) {
    if (typeof row?.[key] === "boolean") {
      merged[key] = Boolean(row?.[key]);
    }
  }
  if (role !== "admin") {
    merged.settings = false;
    merged.audit = false;
  }
  return merged;
}

export function permissionForPath(pathname: string): PermissionKey | null {
  if (pathname.startsWith("/dashboard")) return "dashboard";
  if (pathname.startsWith("/notifications")) return "notifications";
  if (pathname.startsWith("/search")) return "search";
  if (pathname.startsWith("/projects")) return "projects";
  if (pathname.startsWith("/assets")) return "projects";
  if (pathname.startsWith("/quick-entry")) return "quick_entry";
  if (pathname.startsWith("/material-prices")) return "cost_sheets";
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
  if (pathname.startsWith("/settings")) return "settings";
  return null;
}
