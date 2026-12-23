"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type FeatureToggles } from "@/lib/features";
import { type MemberPermissions } from "@/lib/permissions";

export function MobileQuickActions({
  role,
  permissions,
  featureToggles,
}: {
  role: string;
  permissions: MemberPermissions;
  featureToggles: FeatureToggles;
}) {
  const pathname = usePathname();
  const canManage = role === "admin" || role === "voditelj";
  const canUse = (
    permission: keyof MemberPermissions,
    feature: keyof FeatureToggles,
  ) => featureToggles[feature] && (role === "admin" || permissions[permission]);

  const items = [
    canUse("projects", "projects")
      ? { href: "/projects", label: "Projects", icon: ProjectsIcon }
      : null,
    canManage && canUse("situations", "situations")
      ? { href: "/situations", label: "Progress certificates", icon: SituationsIcon }
      : canUse("work_logs", "work_logs")
        ? { href: "/work-logs", label: "Time logs", icon: HoursIcon }
        : null,
  ].filter(
    (
      item,
    ): item is { href: string; label: string; icon: IconComponent } => item !== null,
  );

  return (
    <nav className="mobile-quick-actions lg:hidden" aria-label="Quick actions">
      <div
        className="grid gap-2"
        style={{
          gridTemplateColumns: `repeat(${Math.max(items.length, 1)}, minmax(0, 1fr))`,
        }}
      >
        {items.map((item) => (
          <MobileNavigationItem
            key={item.href}
            href={item.href}
            label={item.label}
            icon={item.icon}
            active={pathname === item.href || pathname.startsWith(`${item.href}/`)}
          />
        ))}
      </div>
    </nav>
  );
}

type IconComponent = ({ className }: { className?: string }) => React.JSX.Element;

function MobileNavigationItem({
  href,
  label,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  icon: IconComponent;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      className={`mobile-quick-action ${active ? "is-active" : ""}`}
      aria-current={active ? "page" : undefined}
    >
      <Icon className="mobile-quick-action-icon" />
      <span>{label}</span>
    </Link>
  );
}

function ProjectsIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <path d="M4 20V8l8-4 8 4v12" />
      <path d="M9 20v-5h6v5M8 10h.01M16 10h.01" />
    </svg>
  );
}

function SituationsIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <path d="M7 3h8l3 3v15H6V3h1Z" />
      <path d="M14 3v4h4M9 12h6M9 16h6" />
    </svg>
  );
}

function HoursIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}
