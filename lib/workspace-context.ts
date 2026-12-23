export type WorkspaceAction = {
  href: string;
  label: string;
};

export type WorkspaceBreadcrumb = {
  href?: string;
  label: string;
};

export type WorkspaceContext = {
  group: string;
  title: string;
  subtitle: string;
  focus: string;
  actions: WorkspaceAction[];
};

type WorkspaceMatcher = WorkspaceContext & {
  matches: (pathname: string) => boolean;
};

const WORKSPACE_MATCHERS: WorkspaceMatcher[] = [
  {
    matches: (pathname) => pathname.startsWith("/dashboard"),
    group: "Today",
    title: "Dashboard",
    subtitle: "Overview of priorities, alerts and key financial signals.",
    focus: "Main Action: Open the next problem or task that requires a reaction today.",
    actions: [
      { href: "/work-logs", label: "Time logs" },
      { href: "/projects", label: "Projects" },
      { href: "/alerts", label: "Alerts" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/notifications"),
    group: "Today",
    title: "Notifications",
    subtitle: "A unique inbox for reminders, blockers and operational messages.",
    focus: "Main action: clear the inbox to zero or open only really relevant items.",
    actions: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/alerts", label: "Alerts" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/search"),
    group: "Today",
    title: "Search",
    subtitle: "Quickly find modules, projects and data without going through the navigation.",
    focus: "Main action: searches by real names of projects, people and documents.",
    actions: [
      { href: "/projects", label: "Projects" },
      { href: "/cost-sheets", label: "Bills of quantities" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/projects/") && pathname.includes("/overview"),
    group: "Site",
    title: "Project overview",
    subtitle: "Everything related to the project in one place: documents, billing, cost and progress.",
    focus: "Main action: check what is late and open the next operational step from this page.",
    actions: [
      { href: "/projects", label: "All projects" },
      { href: "#documents", label: "Documents" },
      { href: "#finance", label: "Finance" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/projects"),
    group: "Site",
    title: "Projects",
    subtitle: "Creation, filtering and quick operational control per project.",
    focus: "Main action: find a project or open quick-add for a new record.",
    actions: [
      { href: "/projects#quick-add", label: "Add quickly" },
      { href: "/work-logs", label: "Time logs" },
      { href: "/dashboard", label: "Back to dashboard" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/cost-sheets/") && pathname.includes("/versions"),
    group: "Documents",
    title: "Versions of bills of quantities",
    subtitle: "Comparison of changes and rollback of previous versions.",
    focus: "Main action: compare changes before rollback or finalization.",
    actions: [
      { href: "/cost-sheets", label: "List of bills of quantities" },
      { href: "#versions", label: "Versions" }
    ]
  },
  {
    matches: (pathname) =>
      pathname.startsWith("/material-prices") ||
      pathname.startsWith("/cost-sheets/estimates") ||
      pathname.startsWith("/cost-sheets/progress"),
    group: "Documents",
    title: "Auxiliary tools of the bill of quantities",
    subtitle: "Materials, estimates and ancillary reviews related to bills of quantities.",
    focus: "Main Action: Use the helper to support the editor, not as a separate workflow without context.",
    actions: [
      { href: "/cost-sheets", label: "Bills of quantities" },
      { href: "/material-prices", label: "Materials" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/cost-sheets/"),
    group: "Documents",
    title: "Bill of quantities editor",
    subtitle: "Faster entry of items, validation and work with larger tables without losing context.",
    focus: "Main action: add or paste items, check total and save changes.",
    actions: [
      { href: "#editor-summary", label: "Summary" },
      { href: "#editor-table", label: "Table" },
      { href: "/cost-sheets", label: "Back" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/cost-sheets"),
    group: "Documents",
    title: "Bills of quantities",
    subtitle: "Creation, import and management of bills of quantities per project.",
    focus: "Main action: quickly open an existing bill of quantities or import a new one from Excel/CSV.",
    actions: [
      { href: "/cost-sheets#quick-add", label: "New bill of quantities" },
      { href: "/cost-sheets#import", label: "Import" },
      { href: "/material-prices", label: "Materials" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/situations/"),
    group: "Documents",
    title: "Progress certificate editor",
    subtitle: "Calculation of derived quantities with recapitulation, deviations and billing status.",
    focus: "Main action: enter the output, check the deviations and conclude the progress certificate when it is ready.",
    actions: [
      { href: "#editor-summary", label: "Summary" },
      { href: "#editor-table", label: "Table" },
      { href: "#construction-book", label: "Construction log" },
      { href: "#comments", label: "Comments" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/situations"),
    group: "Documents",
    title: "Progress certificates",
    subtitle: "Creation, filtering and tracking of billing by progress certificate.",
    focus: "Main action: create a new progress certificate or open an existing one to continue input.",
    actions: [
      { href: "/situations#quick-add", label: "New progress certificate" },
      { href: "/situations#list", label: "List" },
      { href: "/receipts", label: "Invoices" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/quick-entry"),
    group: "Today",
    title: "Quick entry",
    subtitle: "The shortest way to enter field costs and hours without opening multiple modules.",
    focus: "Main action: choose a project and enter a record in a few steps, online or offline.",
    actions: [
      { href: "#expense-form", label: "Expense" },
      { href: "#hours-form", label: "Time logs" },
      { href: "/work-logs", label: "All hourly rates" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/expenses"),
    group: "Finance",
    title: "Expenses",
    subtitle: "Operating costs, categories and connection to projects.",
    focus: "Main action: find a cost or enter a new one without changing the work context.",
    actions: [
      { href: "/quick-entry", label: "Quick entry" },
      { href: "/projects", label: "Projects" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/income"),
    group: "Finance",
    title: "Income",
    subtitle: "Monitoring of collections, payments and overall realization.",
    focus: "Main action: check what has been charged and what still needs to be converted into an invoice/revenue.",
    actions: [
      { href: "/receipts", label: "Invoices" },
      { href: "/dashboard", label: "Back to dashboard" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/receipts"),
    group: "Finance",
    title: "Invoices",
    subtitle: "Separate reviews of outgoing invoices and incoming expense accounts.",
    focus: "Main action: tracks the outgoing invoice from progress certificate to collection.",
    actions: [
      { href: "/situations", label: "Progress certificates" },
      { href: "/income", label: "Income" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/workers"),
    group: "Site",
    title: "Workers",
    subtitle: "People, hourly rates and schedule by project.",
    focus: "Main action: check available workers and update team per project.",
    actions: [
      { href: "/work-logs", label: "Time logs" },
      { href: "/projects", label: "Projects" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/work-logs"),
    group: "Site",
    title: "Time logs",
    subtitle: "Daily entry, review and control of hourly rates per project.",
    focus: "Main action: close the missing time sheets before the end of the day.",
    actions: [
      { href: "/quick-entry", label: "Quick entry" },
      { href: "/workers", label: "Workers" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/assets"),
    group: "Site",
    title: "Property and equipment",
    subtitle: "Tools, vehicles, materials and equipment in one place.",
    focus: "Main action: find a resource and check where it is, how much it is worth and who it is assigned to.",
    actions: [
      { href: "/assets", label: "Property overview" },
      { href: "/projects", label: "Projects" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/change-orders"),
    group: "Documents",
    title: "Change orders",
    subtitle: "Contract changes, statuses and impact on value plan.",
    focus: "Main Action: Confirm changes affecting the plan and further billing.",
    actions: [
      { href: "/projects", label: "Projects" },
      { href: "/situations", label: "Progress certificates" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/alerts"),
    group: "Control",
    title: "Alerts",
    subtitle: "A place for blockers, delays, overruns and risky signals.",
    focus: "Main Action: Resolve the most critical alert before continuing the day's work.",
    actions: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/notifications", label: "Inbox" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/audit"),
    group: "Control",
    title: "Audit log",
    subtitle: "Who changed what and when, without digging through modules.",
    focus: "Main action: check the last change before rollback or correction.",
    actions: [
      { href: "/settings", label: "Settings" },
      { href: "/projects", label: "Projects" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/ai"),
    group: "Control",
    title: "AI Assistant",
    subtitle: "Summaries, recommendations and risk signaling from business data.",
    focus: "Main Action: Use AI for the next step, not for generic data review.",
    actions: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/alerts", label: "Alerts" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/export"),
    group: "Finance",
    title: "Export and reports",
    subtitle: "Data export, job history and file preparation for further processing.",
    focus: "Main action: export only what is really needed for the next process.",
    actions: [
      { href: "/export#accounting", label: "Accounting package" },
      { href: "/dashboard", label: "Dashboard" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/accounting-export"),
    group: "Finance",
    title: "Accounting",
    subtitle: "Monthly packages, ZIP export and preparation for accounting.",
    focus: "Main action: generate only verified package for period closing.",
    actions: [
      { href: "/export", label: "Other exports" },
      { href: "/receipts", label: "Invoices" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/settings"),
    group: "Settings",
    title: "Settings",
    subtitle: "User control, rights, branding and feature toggles.",
    focus: "Main action: change only settings that have a clear operational reason.",
    actions: [
      { href: "/audit", label: "Audit log" },
      { href: "/dashboard", label: "Dashboard" }
    ]
  },
  {
    matches: () => true,
    group: "Workspace",
    title: "Application",
    subtitle: "Workspace for projects, finance and field operations.",
    focus: "Main action: open the module you need for the next specific step.",
    actions: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/projects", label: "Projects" }
    ]
  }
];

export function getWorkspaceContext(pathname: string): WorkspaceContext {
  return WORKSPACE_MATCHERS.find((item) => item.matches(pathname))!;
}

const SEGMENT_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  notifications: "Notifications",
  search: "Search",
  projects: "Projects",
  overview: "Cockpit",
  timeline: "Timeline",
  "cost-sheets": "Bills of quantities",
  estimates: "Estimated cost",
  progress: "Incomplete items",
  versions: "Versions",
  "material-prices": "Material prices",
  situations: "Progress certificates",
  receipts: "Invoices",
  preview: "Preview",
  expenses: "Costs",
  income: "Income",
  workers: "Workers",
  "work-logs": "Time logs",
  assets: "Assets",
  vehicles: "Vehicles",
  tools: "Tools",
  materials: "Materijali",
  equipment: "Oprema",
  "quick-entry": "Quick entry",
  alerts: "Alerts",
  audit: "Audit log",
  ai: "AI Assistant",
  export: "Export",
  "accounting-export": "Accounting",
  settings: "Settings",
  "change-orders": "Change orders"
};

function isRecordLikeSegment(segment: string) {
  return /^[0-9a-f-]{8,}$/i.test(segment);
}

function dynamicSegmentLabel(previousSegment: string | undefined) {
  if (previousSegment === "projects") return "Projekt";
  if (previousSegment === "cost-sheets") return "Bill of quantities";
  if (previousSegment === "situations") return "Progress certificate";
  if (previousSegment === "receipts") return "Invoice";
  if (previousSegment === "assets") return "Category";
  return "Detalj";
}

export function getWorkspaceBreadcrumbs(pathname: string): WorkspaceBreadcrumb[] {
  const cleanPath = pathname.split("?")[0] ?? pathname;
  const segments = cleanPath.split("/").filter(Boolean);

  if (segments.length === 0) {
    return [{ label: "Dashboard" }];
  }

  const items: WorkspaceBreadcrumb[] = [];
  let builtPath = "";

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]!;
    builtPath += `/${segment}`;

    const label = isRecordLikeSegment(segment)
      ? dynamicSegmentLabel(segments[index - 1])
      : SEGMENT_LABELS[segment] ?? segment.replace(/-/g, " ");

    const isRecordSegment = isRecordLikeSegment(segment);
    items.push({
      label,
      href:
        index === segments.length - 1 || isRecordSegment
          ? undefined
          : builtPath
    });
  }

  return items;
}

export function getRoleLabel(role: string) {
  if (role === "admin") return "Admin";
  if (role === "voditelj") return "Voditelj";
  return "Radnik";
}
