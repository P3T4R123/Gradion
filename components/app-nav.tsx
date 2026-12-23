"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { type FeatureKey, type FeatureToggles } from "@/lib/features";
import { type MemberPermissions, type PermissionKey } from "@/lib/permissions";

type IconProps = { className?: string };

function ChartIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="M3 3v18h18" />
      <path d="M7 15l4-4 3 3 4-6" />
    </svg>
  );
}

function FolderIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
    </svg>
  );
}

function ReceiptIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="M6 3h12v18l-2.5-1.5L13 21l-2.5-1.5L8 21l-2-1.5V3z" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </svg>
  );
}

function ArrowUpIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="M7 17L17 7" />
      <path d="M8 7h9v9" />
    </svg>
  );
}

function UsersIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="M16 19a4 4 0 0 0-8 0" />
      <circle cx="12" cy="10" r="3" />
      <path d="M5 19a3 3 0 0 1 3-3M19 19a3 3 0 0 0-3-3" />
    </svg>
  );
}

function ClockIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6l4 2" />
    </svg>
  );
}

function DocumentIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="M7 3h8l4 4v14H7z" />
      <path d="M15 3v4h4M9 12h8M9 16h8M9 8h3" />
    </svg>
  );
}

function BellIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="M6 9a6 6 0 1 1 12 0v5l2 2H4l2-2V9z" />
      <path d="M10 18a2 2 0 0 0 4 0" />
    </svg>
  );
}

function SparklesIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z" />
      <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
    </svg>
  );
}

function DownloadIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="M12 4v10" />
      <path d="M8 10l4 4 4-4" />
      <path d="M5 20h14" />
    </svg>
  );
}

function GearIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M10 2.5h4l.5 2.2 1.4.6 1.9-1.2 2.8 2.8-1.2 1.9.6 1.4 2.2.5v4l-2.2.5-.6 1.4 1.2 1.9-2.8 2.8-1.9-1.2-1.4.6-.5 2.2h-4l-.5-2.2-1.4-.6-1.9 1.2-2.8-2.8 1.2-1.9-.6-1.4-2.2-.5v-4l2.2-.5.6-1.4-1.2-1.9 2.8-2.8 1.9 1.2 1.4-.6.5-2.2Z" />
      <circle cx="12" cy="12.5" r="3" />
    </svg>
  );
}

function ChevronDownIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function TruckIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="M3 7h11v9H3z" />
      <path d="M14 10h4l3 3v3h-7z" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="18" cy="18" r="2" />
    </svg>
  );
}

type NavItem = {
  href: string;
  label: string;
  icon: (props: IconProps) => React.JSX.Element;
  permissionKey: PermissionKey;
  featureKey?: FeatureKey;
  adminOnly?: boolean;
  strictAdminOnly?: boolean;
  matchPrefixes?: string[];
  group: "today" | "projects" | "field" | "finance" | "control";
  subItems?: Array<{
    href: string;
    label: string;
    matchPrefixes?: string[];
    exact?: boolean;
  }>;
};

function matchesRoute(
  pathname: string,
  href: string,
  matchPrefixes?: string[],
  options?: { exact?: boolean },
) {
  if (options?.exact) {
    return pathname === href;
  }

  if (pathname === href || pathname.startsWith(`${href}/`)) {
    return true;
  }

  return (matchPrefixes ?? []).some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

const items: NavItem[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: ChartIcon,
    permissionKey: "dashboard",
    featureKey: "dashboard",
    group: "today",
  },
  {
    href: "/notifications",
    label: "Notifications",
    icon: BellIcon,
    permissionKey: "notifications",
    featureKey: "notifications",
    group: "today",
  },
  {
    href: "/projects",
    label: "Projects",
    icon: FolderIcon,
    permissionKey: "projects",
    featureKey: "projects",
    group: "projects",
  },
  {
    href: "/cost-sheets",
    label: "Bills of quantities",
    icon: DocumentIcon,
    permissionKey: "cost_sheets",
    featureKey: "cost_sheets",
    adminOnly: true,
    matchPrefixes: ["/cost-sheets", "/material-prices"],
    group: "projects",
    subItems: [
      {
        href: "/cost-sheets",
        label: "All bills of quantities",
        exact: true,
      },
      {
        href: "/cost-sheets/estimates",
        label: "Estimated cost",
        matchPrefixes: ["/cost-sheets/estimates"],
      },
      {
        href: "/material-prices",
        label: "Material prices",
        matchPrefixes: ["/material-prices"],
      },
      {
        href: "/cost-sheets/progress",
        label: "Unfinished items",
        matchPrefixes: ["/cost-sheets/progress"],
      },
    ],
  },
  {
    href: "/situations",
    label: "Progress certificates",
    icon: ReceiptIcon,
    permissionKey: "situations",
    featureKey: "situations",
    adminOnly: true,
    group: "projects",
  },
  {
    href: "/expenses",
    label: "Expenses",
    icon: ReceiptIcon,
    permissionKey: "expenses",
    featureKey: "expenses",
    group: "field",
  },
  {
    href: "/receipts",
    label: "Invoices",
    icon: DocumentIcon,
    permissionKey: "receipts",
    featureKey: "receipts",
    adminOnly: true,
    group: "projects",
  },
  {
    href: "/assets",
    label: "Assets",
    icon: TruckIcon,
    permissionKey: "projects",
    featureKey: "projects",
    group: "field",
  },
  {
    href: "/workers",
    label: "Team",
    icon: UsersIcon,
    permissionKey: "workers",
    featureKey: "workers",
    group: "field",
  },
  {
    href: "/work-logs",
    label: "Time logs",
    icon: ClockIcon,
    permissionKey: "work_logs",
    featureKey: "work_logs",
    group: "field",
  },
  {
    href: "/income",
    label: "Income",
    icon: ArrowUpIcon,
    permissionKey: "income",
    featureKey: "income",
    group: "finance",
  },
  {
    href: "/change-orders",
    label: "Change orders",
    icon: FolderIcon,
    permissionKey: "change_orders",
    featureKey: "change_orders",
    adminOnly: true,
    group: "projects",
  },
  {
    href: "/alerts",
    label: "Alerts",
    icon: BellIcon,
    permissionKey: "alerts",
    featureKey: "alerts",
    adminOnly: true,
    group: "control",
  },
  {
    href: "/audit",
    label: "Audit log",
    icon: DocumentIcon,
    permissionKey: "audit",
    featureKey: "audit",
    strictAdminOnly: true,
    group: "control",
  },
  {
    href: "/export",
    label: "Export",
    icon: DownloadIcon,
    permissionKey: "export",
    featureKey: "export",
    matchPrefixes: ["/accounting-export"],
    group: "finance",
  },
  {
    href: "/settings",
    label: "Settings",
    icon: GearIcon,
    permissionKey: "settings",
    strictAdminOnly: true,
    group: "control",
  },
];

const navGroups: Array<{
  id: NavItem["group"];
  label: string;
}> = [
  { id: "today", label: "Today" },
  { id: "projects", label: "Project workflow" },
  { id: "field", label: "Operations" },
  { id: "finance", label: "Finance" },
  { id: "control", label: "Administration" },
];

export function AppNav({
  role,
  permissions,
  featureToggles,
  onNavigate,
}: {
  role: string;
  permissions?: MemberPermissions;
  featureToggles: FeatureToggles;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});

  const visibleItems = useMemo(
    () =>
      items.filter((item) => {
        if (item.featureKey && !featureToggles[item.featureKey]) return false;
        if (item.strictAdminOnly && role !== "admin") return false;
        if (item.adminOnly && role !== "admin" && role !== "voditelj") {
          return false;
        }
        if (role === "admin") return true;
        if (!permissions) return true;
        return Boolean(permissions[item.permissionKey]);
      }),
    [featureToggles, permissions, role],
  );

  const groupedItems = useMemo(
    () =>
      navGroups
        .map((group) => ({
          ...group,
          items: visibleItems.filter((item) => item.group === group.id),
        }))
        .filter((group) => group.items.length > 0),
    [visibleItems],
  );

  const notificationsVisible = visibleItems.some(
    (item) => item.href === "/notifications",
  );

  useEffect(() => {
    const autoExpanded = visibleItems.reduce<Record<string, boolean>>((acc, item) => {
      if (!item.subItems?.length) return acc;
      if (matchesRoute(pathname, item.href, item.matchPrefixes)) {
        acc[item.href] = true;
      }
      return acc;
    }, {});

    setExpandedItems((current) => ({ ...current, ...autoExpanded }));
  }, [pathname, visibleItems]);

  useEffect(() => {
    if (!notificationsVisible) {
      setUnreadNotifications(0);
      return;
    }

    let active = true;
    async function loadUnread() {
      try {
        const response = await fetch("/api/notifications", {
          cache: "no-store",
        });
        if (!response.ok) return;
        const payload = (await response.json()) as { unread?: number };
        if (!active) return;
        setUnreadNotifications(Number(payload.unread ?? 0));
      } catch {
        // ignore polling failures
      }
    }

    loadUnread();
    const timer = window.setInterval(loadUnread, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [notificationsVisible]);

  return (
    <nav className="nav" aria-label="Main navigation">
      {groupedItems.map((group) => (
        <section key={group.id} className="sidebar-nav-group">
          <p className="sidebar-nav-group-label">{group.label}</p>
          <div className="sidebar-nav-group-items">
            {group.items.map((item) => {
              const active = matchesRoute(pathname, item.href, item.matchPrefixes);
              const Icon = item.icon;
              const subItems = item.subItems ?? [];
              const isExpanded = subItems.length > 0 ? expandedItems[item.href] ?? active : false;

              return (
                <div key={item.href}>
                  {subItems.length > 0 ? (
                    <button
                      type="button"
                      className={`nav-link nav-link-expand ${active ? "active" : ""}`}
                      onClick={() =>
                        setExpandedItems((current) => ({
                          ...current,
                          [item.href]: !(current[item.href] ?? active),
                        }))
                      }
                      aria-expanded={isExpanded}
                      aria-controls={`sidebar-subnav-${item.href.replaceAll("/", "-")}`}
                    >
                      <span className="nav-link-main">
                        <Icon className="nav-icon" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <ChevronDownIcon
                        className={`sidebar-expand-icon ${isExpanded ? "is-open" : ""}`}
                      />
                    </button>
                  ) : (
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      className={`nav-link ${active ? "active" : ""}`}
                      aria-current={active ? "page" : undefined}
                    >
                      <Icon className="nav-icon" />
                      <span className="truncate">{item.label}</span>
                      {item.href === "/notifications" && unreadNotifications > 0 ? (
                        <span className="sidebar-count-pill">
                          {unreadNotifications > 99 ? "99+" : unreadNotifications}
                        </span>
                      ) : null}
                    </Link>
                  )}

                  {subItems.length > 0 && isExpanded ? (
                    <div
                      id={`sidebar-subnav-${item.href.replaceAll("/", "-")}`}
                      className="sidebar-subnav"
                    >
                      {subItems.map((subItem) => {
                        const subActive = matchesRoute(
                          pathname,
                          subItem.href,
                          subItem.matchPrefixes,
                          { exact: subItem.exact },
                        );

                        return (
                          <Link
                            key={subItem.href}
                            href={subItem.href}
                            onClick={onNavigate}
                            className={`sidebar-subnav-item ${subActive ? "sidebar-subnav-item-active" : ""}`}
                            aria-current={subActive ? "page" : undefined}
                          >
                            {subItem.label}
                          </Link>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </nav>
  );
}
