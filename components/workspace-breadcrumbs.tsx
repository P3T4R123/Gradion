"use client";

import Link from "next/link";
import { getWorkspaceBreadcrumbs } from "@/lib/workspace-context";
import { usePathname } from "next/navigation";
import { Fragment } from "react";

export function WorkspaceBreadcrumbs() {
  const pathname = usePathname();
  const items = getWorkspaceBreadcrumbs(pathname);

  return (
    <nav aria-label="Breadcrumbs" className="workspace-breadcrumbs">
      {items.map((item, index) => (
        <Fragment key={`${item.label}-${index}`}>
          {index > 0 ? <span className="workspace-breadcrumb-separator">/</span> : null}
          {item.href ? (
            <Link href={item.href} className="workspace-breadcrumb-link">
              {item.label}
            </Link>
          ) : (
            <span className="workspace-breadcrumb-current">{item.label}</span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}
