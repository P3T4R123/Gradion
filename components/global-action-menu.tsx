"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { type FeatureToggles } from "@/lib/features";
import { type MemberPermissions } from "@/lib/permissions";

type ActionItem = {
  label: string;
  description: string;
  href: string;
  permission: keyof MemberPermissions;
  feature: keyof FeatureToggles;
  managerOnly?: boolean;
};

const actions: ActionItem[] = [
  {
    label: "New project",
    description: "Set up the client, contract and tax regime",
    href: "/projects?new=1",
    permission: "projects",
    feature: "projects",
    managerOnly: true,
  },
  {
    label: "New bill of quantities",
    description: "Start from a project or import an existing document",
    href: "/cost-sheets?new=1",
    permission: "cost_sheets",
    feature: "cost_sheets",
    managerOnly: true,
  },
  {
    label: "New progress certificate",
    description: "Calculate the currently derived quantities",
    href: "/situations?new=1",
    permission: "situations",
    feature: "situations",
    managerOnly: true,
  },
  {
    label: "Cost or hours",
    description: "Quick field entry in a few steps",
    href: "/quick-entry",
    permission: "quick_entry",
    feature: "quick_entry",
  },
];

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function GlobalActionMenu({
  role,
  permissions,
  featureToggles,
}: {
  role: string;
  permissions: MemberPermissions;
  featureToggles: FeatureToggles;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const visibleActions = actions.filter((item) => {
    if (!featureToggles[item.feature]) return false;
    if (item.managerOnly && role !== "admin" && role !== "voditelj") return false;
    if (role === "admin") return true;
    return Boolean(permissions[item.permission]);
  });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (visibleActions.length === 0) return null;

  return (
    <div ref={rootRef} className="global-action-root">
      <button
        type="button"
        className="global-action-trigger"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <PlusIcon className="h-4 w-4" />
        <span>New action</span>
      </button>
      {open ? (
        <div className="global-action-menu" role="group" aria-label="New action">
          <p className="global-action-title">What do you want to do?</p>
          {visibleActions.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="global-action-item"
              onClick={() => setOpen(false)}
            >
              <span className="global-action-item-label">{item.label}</span>
              <span className="global-action-item-description">
                {item.description}
              </span>
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
