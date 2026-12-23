"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const MODULE_TABS = [
  { href: "/cost-sheets", label: "Bills of quantities", key: "cost-sheets" },
  { href: "/cost-sheets/estimates", label: "Estimated cost", key: "estimates" },
  { href: "/cost-sheets/bom", label: "BOM", key: "bom" },
  { href: "/material-prices", label: "Material prices", key: "materials" },
  { href: "/cost-sheets/progress", label: "Unfinished items", key: "progress" }
] as const;

function isActiveTab(pathname: string, key: (typeof MODULE_TABS)[number]["key"]) {
  if (key === "cost-sheets") {
    return (
      pathname === "/cost-sheets" ||
      (pathname.startsWith("/cost-sheets/") &&
        !pathname.startsWith("/cost-sheets/estimates") &&
        !pathname.startsWith("/cost-sheets/bom") &&
        !pathname.startsWith("/cost-sheets/progress"))
    );
  }

  if (key === "estimates") {
    return pathname === "/cost-sheets/estimates" || pathname.startsWith("/cost-sheets/estimates/");
  }

  if (key === "bom") {
    return pathname === "/cost-sheets/bom" || pathname.startsWith("/cost-sheets/bom/");
  }

  if (key === "materials") {
    return pathname === "/material-prices" || pathname.startsWith("/material-prices/");
  }

  return pathname === "/cost-sheets/progress" || pathname.startsWith("/cost-sheets/progress/");
}

export function CostSheetsModuleTabs() {
  const pathname = usePathname();

  return (
    <nav className="section-tabs" aria-label="Bill of quantities subtabs">
      {MODULE_TABS.map((tab) => {
        const active = isActiveTab(pathname, tab.key);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`section-tab ${active ? "section-tab-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
