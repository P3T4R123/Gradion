"use client";

import { pushRecentWorkspaceItem } from "@/lib/workspace-client-state";
import { getWorkspaceContext } from "@/lib/workspace-context";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

export function RecentlyViewedTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!pathname) return;
    const context = getWorkspaceContext(pathname);
    const query = searchParams.toString();
    const href = query ? `${pathname}?${query}` : pathname;
    pushRecentWorkspaceItem({
      href,
      label: context.title,
      subtitle: context.subtitle
    });
  }, [pathname, searchParams]);

  return null;
}
