"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type FeatureToggles } from "@/lib/features";
import { type MemberPermissions } from "@/lib/permissions";

type WorkflowStep = {
  label: string;
  shortLabel: string;
  href: string;
  match: string[];
  permission: keyof MemberPermissions;
  feature: keyof FeatureToggles;
};

const managerSteps: WorkflowStep[] = [
  {
    label: "Project",
    shortLabel: "Project",
    href: "/projects",
    match: ["/projects"],
    permission: "projects",
    feature: "projects",
  },
  {
    label: "Bill of quantities",
    shortLabel: "Plan",
    href: "/cost-sheets",
    match: ["/cost-sheets", "/material-prices", "/change-orders"],
    permission: "cost_sheets",
    feature: "cost_sheets",
  },
  {
    label: "Progress certificate",
    shortLabel: "Progress certificate",
    href: "/situations",
    match: ["/situations"],
    permission: "situations",
    feature: "situations",
  },
  {
    label: "Invoice",
    shortLabel: "Invoice",
    href: "/receipts#outgoing",
    match: ["/receipts"],
    permission: "receipts",
    feature: "receipts",
  },
  {
    label: "Payments",
    shortLabel: "Payments",
    href: "/income",
    match: ["/income"],
    permission: "income",
    feature: "income",
  },
];

const fieldSteps: WorkflowStep[] = [
  {
    label: "Select a project",
    shortLabel: "Project",
    href: "/projects",
    match: ["/projects"],
    permission: "projects",
    feature: "projects",
  },
  {
    label: "Quick entry",
    shortLabel: "Input",
    href: "/quick-entry",
    match: ["/quick-entry", "/expenses"],
    permission: "quick_entry",
    feature: "quick_entry",
  },
  {
    label: "Time logs",
    shortLabel: "Hours",
    href: "/work-logs",
    match: ["/work-logs"],
    permission: "work_logs",
    feature: "work_logs",
  },
];

function isStepActive(pathname: string, step: WorkflowStep) {
  return step.match.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function WorkflowRail({
  role,
  permissions,
  featureToggles,
}: {
  role: string;
  permissions: MemberPermissions;
  featureToggles: FeatureToggles;
}) {
  const pathname = usePathname();
  const source = role === "radnik" ? fieldSteps : managerSteps;
  const steps = source.filter((step) => {
    if (!featureToggles[step.feature]) return false;
    if (role === "admin") return true;
    return Boolean(permissions[step.permission]);
  });

  if (steps.length < 2) return null;

  const activeIndex = steps.findIndex((step) => isStepActive(pathname, step));

  return (
    <nav className="workflow-rail" aria-label="Workflow order">
      <div className="workflow-rail-heading">
        <span className="workflow-rail-kicker">
          {role === "radnik" ? "Daily routine" : "Project workflow"}
        </span>
        <span className="workflow-rail-help">Jump to a workflow stage</span>
      </div>
      <ol className="workflow-rail-list">
        {steps.map((step, index) => {
          const active = index === activeIndex;
          const prior = activeIndex >= 0 && index < activeIndex;
          return (
            <li key={step.href} className="workflow-rail-item">
              <Link
                href={step.href}
                className={`workflow-step ${active ? "is-active" : ""} ${
                  prior ? "is-prior" : ""
                }`}
                aria-current={active ? "step" : undefined}
              >
                <span className="workflow-step-number" aria-hidden="true">
                  {index + 1}
                </span>
                <span className="workflow-step-label">
                  <span className="hidden sm:inline">{step.label}</span>
                  <span className="sm:hidden">{step.shortLabel}</span>
                </span>
              </Link>
              {index < steps.length - 1 ? (
                <span className="workflow-step-connector" aria-hidden="true" />
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
