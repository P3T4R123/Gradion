"use client";

import Image from "next/image";
import { signOut } from "@/app/actions";
import { AppNav } from "@/components/app-nav";
import { CommandPalette } from "@/components/command-palette";
import { GlobalToast } from "@/components/global-toast";
import { GlobalActionMenu } from "@/components/global-action-menu";
import { MobileQuickActions } from "@/components/mobile-quick-actions";
import { MoneyFormatProvider } from "@/components/money-format-provider";
import { NotificationCenter } from "@/components/notification-center";
import { RecentlyViewedTracker } from "@/components/recently-viewed-tracker";
import { QuickAccessMenu } from "@/components/quick-access-menu";
import { WorkspaceBreadcrumbs } from "@/components/workspace-breadcrumbs";
import { type AppSettings } from "@/lib/app-settings";
import { type FeatureToggles } from "@/lib/features";
import { type MemberPermissions } from "@/lib/permissions";
import { type AmountFormat } from "@/lib/utils/money";
import { getRoleLabel } from "@/lib/workspace-context";
import { useEffect, useMemo, useState } from "react";

type Props = {
  role: string;
  permissions: MemberPermissions;
  email: string;
  appName: string;
  defaultCurrency: string;
  amountFormat: AmountFormat;
  featureToggles: FeatureToggles;
  sidebarTheme: AppSettings["sidebar_theme"];
  children: React.ReactNode;
};

function MenuIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

function LogOutIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="M14 8l4 4-4 4" />
      <path d="M18 12H9" />
      <path d="M10 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5" />
    </svg>
  );
}

function initialsFromEmail(email: string) {
  const local = String(email ?? "").split("@")[0] ?? "";
  const parts = local
    .replace(/[._-]+/g, " ")
    .split(" ")
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return (parts[0]?.slice(0, 2) ?? "K").toUpperCase();
}

function userLabelFromEmail(email: string) {
  const local = String(email ?? "").split("@")[0] ?? "";
  const cleaned = local.replace(/[._-]+/g, " ").trim();
  if (!cleaned) return "Korisnik";
  return cleaned
    .split(" ")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function ProtectedShell({
  role,
  permissions,
  email,
  appName,
  defaultCurrency,
  amountFormat,
  featureToggles,
  sidebarTheme: _sidebarTheme,
  children,
}: Props) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const initials = useMemo(() => initialsFromEmail(email), [email]);
  const userLabel = useMemo(() => userLabelFromEmail(email), [email]);
  const roleLabel = useMemo(() => getRoleLabel(role), [role]);

  useEffect(() => {
    if (!mobileOpen) return;

    function handleKeydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [mobileOpen]);

  return (
    <MoneyFormatProvider amountFormat={amountFormat} currency={defaultCurrency}>
      <div className="app-shell">
        <GlobalToast />
        <RecentlyViewedTracker />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-[color:var(--accent)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[color:var(--accent-foreground)]"
        >
          Preskoči na sadržaj
        </a>

        {mobileOpen ? (
          <button
            type="button"
            aria-label="Zatvori sidebar"
            className="fixed inset-0 z-30 bg-black/60 lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
        ) : null}

        <aside
          className={`sidebar sidebar-shell fixed inset-y-0 left-0 z-40 w-[88vw] max-w-[256px] transition-transform duration-200 lg:w-64 lg:max-w-none lg:translate-x-0 ${
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex h-full flex-col">
            <div className="logo-block sidebar-logo-row">
              <div className="logo-icon sidebar-logo-badge">
                <Image src="/brand/gradion-symbol.png" alt="Gradion znak" width={34} height={34} priority />
              </div>
              <div className="min-w-0">
                <p className="logo-title sidebar-logo-title">
                  {appName || "Operativni"}
                </p>
                <p className="logo-subtitle sidebar-logo-subtitle">Poslovni sustav</p>
              </div>
              <button
                type="button"
                className="sidebar-close-button lg:hidden"
                onClick={() => setMobileOpen(false)}
                aria-label="Zatvori meni"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            <div className="sidebar-scroll">
              <AppNav
                role={role}
                permissions={permissions}
                featureToggles={featureToggles}
                onNavigate={() => setMobileOpen(false)}
              />
            </div>

            <div className="sidebar-footer">
              <div className="sidebar-user-card">
                <span className="avatar sidebar-user-avatar">{initials}</span>
                <div className="min-w-0">
                  <p className="user-name sidebar-user-name">{userLabel}</p>
                  <p className="user-role sidebar-user-role">{roleLabel}</p>
                </div>
              </div>
              <form action={signOut}>
                <button
                  type="submit"
                  className="secondary sidebar-logout-button"
                >
                  <LogOutIcon className="h-4 w-4" />
                  <span>Odjava</span>
                </button>
              </form>
            </div>
          </div>
        </aside>

        <div className="content lg:pl-64">
          <main id="main-content" className="content-inner">
            <div className="content-topbar">
              <WorkspaceBreadcrumbs />
              <div className="topbar-actions">
                <GlobalActionMenu
                  role={role}
                  permissions={permissions}
                  featureToggles={featureToggles}
                />
                <QuickAccessMenu />
                {featureToggles.command_palette ? (
                  <CommandPalette
                    role={role}
                    permissions={permissions}
                    featureToggles={featureToggles}
                  />
                ) : null}
                {featureToggles.notifications ? <NotificationCenter /> : null}
                <button
                  type="button"
                  className="secondary lg:hidden"
                  onClick={() => setMobileOpen(true)}
                >
                  <MenuIcon className="h-4 w-4" />
                  <span>Izbornik</span>
                </button>
              </div>
            </div>

            <div className="workspace-main-shell">{children}</div>
          </main>
        </div>

        {featureToggles.mobile_quick_actions ? (
          <MobileQuickActions
            role={role}
            permissions={permissions}
            featureToggles={featureToggles}
          />
        ) : null}
      </div>
    </MoneyFormatProvider>
  );
}
