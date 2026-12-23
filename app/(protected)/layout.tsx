import { cookies } from "next/headers";
import { ProtectedShell } from "@/components/protected-shell";
import { getPublicAppSettings } from "@/lib/app-settings";
import { getCurrentPermissions, getCurrentRole, requireUser } from "@/lib/auth";

export default async function ProtectedLayout({
  children
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const role = await getCurrentRole();
  const permissions = await getCurrentPermissions();
  const settings = await getPublicAppSettings();
  const cookieStore = await cookies();
  const sidebarThemeCookie = cookieStore.get("sidebar_theme")?.value;
  const sidebarTheme =
    sidebarThemeCookie === "emerald" ||
    sidebarThemeCookie === "slate" ||
    sidebarThemeCookie === "amber" ||
    sidebarThemeCookie === "blue"
      ? sidebarThemeCookie
      : settings.sidebar_theme;
  const appName = settings.app_name;

  return (
    <ProtectedShell
      role={role}
      permissions={permissions}
      email={user.email ?? ""}
      appName={appName}
      defaultCurrency={settings.default_currency}
      amountFormat={settings.amount_format}
      featureToggles={settings.feature_toggles}
      sidebarTheme={sidebarTheme}
    >
      {children}
    </ProtectedShell>
  );
}
