import { cookies } from "next/headers";
import { CriticalRoleSubmitButton } from "@/components/critical-role-submit-button";
import { EmptyTableStateRow } from "@/components/empty-table-state";
import { getDefaultAppSettings } from "@/lib/app-settings";
import { requireStrictAdmin, requireUser } from "@/lib/auth";
import {
  FEATURE_GROUPS,
  FEATURE_LABELS,
  normalizeFeatureToggles,
  type FeatureKey,
} from "@/lib/features";
import {
  PERMISSION_KEYS,
  PERMISSION_LABELS,
  PERMISSION_TEMPLATE_KEYS,
  PERMISSION_TEMPLATE_LABELS,
  defaultPermissionsForRole,
  normalizeRole,
  type PermissionKey,
} from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { amountFormatLabel } from "@/lib/utils/money";
import { formatDate } from "@/lib/utils/date";
import {
  createMemberLogin,
  setMemberTemporaryPassword,
  updateAppSettings,
  updateMemberAccess,
} from "@/app/(protected)/settings/actions";

type MemberPermissionRow = {
  user_id: string;
} & Partial<Record<PermissionKey, boolean>>;

type MemberRow = {
  id: string;
  email: string | null;
  role: string | null;
  is_active: boolean | null;
  created_at: string | null;
};

type AuditRow = {
  id: string;
  user_id: string;
  entity: string;
  action: string;
  created_at: string | null;
  payload: unknown;
};

const FEATURE_DESCRIPTIONS: Partial<Record<FeatureKey, string>> = {
  projects: "Upravljanje projektima i pracenje marzi",
  expenses: "Cost records and quick input from the field",
  receipts: "Issuing invoices and monitoring the collection",
  cost_sheets: "Import i upravljanje troskovnicima",
  situations: "Generation and processing of progress certificates",
  cost_sheet_progress: "Tracking of unfinished items by bill of quantities",
  change_orders: "Upravljanje aneksima i dodatnim radovima",
  workers: "Records of workers and hourly rates",
  work_logs: "Working hours and daily records",
  income: "Records of all payments and income",
  accounting_export: "Data export for bookkeeping",
  export: "General export of data and reports",
  dashboard: "Main overview of key figures and status",
  notifications: "Notification and reminder system",
  search: "Global search of documents and records",
  alerts: "Risk control and warnings",
  audit: "Audit trail of all significant changes",
  ai: "AI helper for data analysis",
  quick_entry: "Quick entry of costs and works",
  project_timeline: "Timeline of project activities",
  margin_simulator: "What-if margin simulation per project",
  grouped_navigation: "Grouped view of the left menu",
  command_palette: "Brze komande tipkom Ctrl+K",
  mobile_quick_actions: "Fast actions optimized for mobile",
};

function ChevronDownIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
      aria-hidden="true"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function formatRoleLabel(role: string) {
  const value = String(role ?? "")
    .trim()
    .toLowerCase();
  if (!value) return "Nepoznato";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export default async function SettingsPage(
  props: {
    searchParams?: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const currentUser = await requireUser();
  await requireStrictAdmin();

  const supabase = await createClient();
  const cookieStore = await cookies();
  const defaults = getDefaultAppSettings();
  const errorMessage = String(searchParams?.error ?? "").trim();
  const sidebarThemeCookie = cookieStore.get("sidebar_theme")?.value;

  const [
    { data: settings },
    { data: members },
    { data: permissionRows },
    { data: auditRows },
  ] = await Promise.all([
    supabase
      .from("app_settings")
      .select(
        "app_name, company_name, company_address, company_oib, default_currency, amount_format, feature_toggles, invoice_prefix, reminder_enabled, reminder_upcoming_days, sidebar_theme",
      )
      .eq("id", true)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("id, email, role, is_active, created_at")
      .order("created_at", { ascending: true }),
    supabase
      .from("member_permissions")
      .select(`user_id, ${PERMISSION_KEYS.join(", ")}`)
      .order("updated_at", { ascending: false }),
    supabase
      .from("audit_logs")
      .select("id, user_id, entity, action, created_at, payload")
      .in("entity", ["app_settings", "member"])
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const membersSafe = (members ?? []) as unknown as MemberRow[];
  const permissionRowsSafe = (permissionRows ??
    []) as unknown as MemberPermissionRow[];
  const auditRowsSafe = (auditRows ?? []) as unknown as AuditRow[];
  const permissionByUser = new Map(
    permissionRowsSafe.map((row) => [row.user_id, row]),
  );
  const memberEmailById = new Map(
    membersSafe.map((member) => [member.id, member.email?.trim() || member.id]),
  );

  const appSettings = {
    app_name: settings?.app_name ?? defaults.app_name,
    company_name: settings?.company_name ?? defaults.company_name,
    company_address: settings?.company_address ?? defaults.company_address,
    company_oib: settings?.company_oib ?? defaults.company_oib,
    default_currency: settings?.default_currency ?? defaults.default_currency,
    amount_format: settings?.amount_format ?? defaults.amount_format,
    feature_toggles: normalizeFeatureToggles(
      settings?.feature_toggles ?? defaults.feature_toggles,
    ),
    invoice_prefix: settings?.invoice_prefix ?? defaults.invoice_prefix,
    reminder_enabled: settings?.reminder_enabled ?? defaults.reminder_enabled,
    reminder_upcoming_days:
      Number(
        settings?.reminder_upcoming_days ?? defaults.reminder_upcoming_days,
      ) || 3,
    sidebar_theme:
      sidebarThemeCookie === "blue" ||
      sidebarThemeCookie === "emerald" ||
      sidebarThemeCookie === "slate" ||
      sidebarThemeCookie === "amber"
        ? sidebarThemeCookie
        : settings?.sidebar_theme === "emerald" ||
            settings?.sidebar_theme === "slate" ||
            settings?.sidebar_theme === "amber"
          ? settings.sidebar_theme
          : defaults.sidebar_theme,
  };
  const orderedFeatureKeys = FEATURE_GROUPS.flatMap((group) => group.keys);
  const settingsSections = [
    {
      id: "postavke-aplikacije",
      label: "Application",
      description: "Branding, currency, reminders, and modules",
    },
    {
      id: "novi-clan",
      label: "New member",
      description: "Add members and assign initial roles",
    },
    {
      id: "clanovi-i-prava",
      label: "Permissions",
      description: "Roles, permissions, and temporary password resets",
    },
    {
      id: "audit-aktivnosti",
      label: "Audit",
      description: "Recent changes and activity trace",
    },
  ];

  return (
    <section className="settings-page-shell">
      <header className="page-header-shell">
        <div className="page-header-main row-between">
          <div>
            <p className="page-header-eyebrow">Administration</p>
            <h1 className="page-header-title">Settings</h1>
            <p className="page-header-description">Global application settings, members and granular access rights
              in one place.
            </p>
          </div>
          <div className="page-focus-card">
            <p className="page-focus-title">Focus</p>
            <p className="page-focus-text">First confirm module availability and rule reminder, and only then
              edit user rights.
            </p>
          </div>
        </div>
      </header>

      {errorMessage ? <p className="danger small">{errorMessage}</p> : null}

      <div className="settings-page-layout">
        <aside className="settings-subnav">
          <p className="settings-subnav-eyebrow">Sections</p>
          <nav className="settings-subnav-list" aria-label="Settings sections">
            {settingsSections.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className="settings-subnav-link"
              >
                <span className="block">{section.label}</span>
                <span className="small">{section.description}</span>
              </a>
            ))}
          </nav>
        </aside>

        <div className="settings-content-stack">
          <section id="postavke-aplikacije" className="settings-section">
            <form action={updateAppSettings} className="form-shell">
              <div className="settings-section-header">
                <p className="settings-section-kicker">Application</p>
                <h2 className="settings-section-title">Application settings</h2>
                <p className="settings-section-description">Branding, documents, reminder logic and module availability.
                </p>
              </div>
              <div className="form-grid">
                <label className="field">
                  <span>Application name</span>
                  <input
                    name="app_name"
                    defaultValue="Gradion"
                    readOnly
                    required
                  />
                </label>
                <label className="field">
                  <span>Company name</span>
                  <input
                    name="company_name"
                    defaultValue={appSettings.company_name}
                    required
                  />
                </label>
                <label className="field md:col-span-2">
                  <span>Company address</span>
                  <input
                    name="company_address"
                    defaultValue={appSettings.company_address}
                  />
                </label>
                <label className="field">
                  <span>OIB</span>
                  <input
                    name="company_oib"
                    defaultValue={appSettings.company_oib}
                  />
                </label>
                <label className="field">
                  <span>Currency</span>
                  <input
                    name="default_currency"
                    defaultValue={appSettings.default_currency}
                  />
                </label>
                <label className="field">
                  <span>Amount format</span>
                  <select
                    name="amount_format"
                    defaultValue={appSettings.amount_format}
                  >
                    <option value="hr">
                      European number format ({amountFormatLabel("hr")})
                    </option>
                    <option value="us">
                      English number format ({amountFormatLabel("us")})
                    </option>
                  </select>
                </label>
                <label className="field">
                  <span>Account prefix</span>
                  <input
                    name="invoice_prefix"
                    defaultValue={appSettings.invoice_prefix}
                  />
                </label>
                <label className="field">
                  <span>Sidebar color</span>
                  <select
                    name="sidebar_theme"
                    defaultValue={appSettings.sidebar_theme}
                  >
                    <option value="blue">Blue</option>
                    <option value="emerald">Teal</option>
                    <option value="slate">Dark gray</option>
                    <option value="amber">Golden-brown</option>
                  </select>
                </label>
                <label className="field">
                  <span>Reminder window (days before due date)</span>
                  <input
                    name="reminder_upcoming_days"
                    type="number"
                    min="1"
                    max="30"
                    defaultValue={appSettings.reminder_upcoming_days}
                  />
                </label>
                <div className="field">
                  <span>Reminder included</span>
                  <label className="settings-inline-toggle">
                    <div className="settings-inline-toggle-copy">
                      <p className="settings-inline-toggle-title">Active reminders
                      </p>
                      <p className="settings-inline-toggle-subtitle">Turn on automatic reminders for due dates and deadlines.
                      </p>
                    </div>
                    <span className="settings-switch">
                      <input
                        name="reminder_enabled"
                        type="checkbox"
                        className="peer sr-only"
                        defaultChecked={appSettings.reminder_enabled}
                      />
                      <span className="settings-switch-track" />
                      <span className="settings-switch-thumb" />
                    </span>
                  </label>
                </div>
                <div className="field md:col-span-2">
                  <span>Module and navigation control</span>
                  <div className="settings-modules-shell mt-2">
                    <div className="mb-2">
                      <h4 className="settings-modules-title">Modules</h4>
                      <p className="settings-modules-subtitle">Enable or disable modules for your organization.
                      </p>
                    </div>
                    <div className="settings-modules-list">
                      {orderedFeatureKeys.map((key, index) => (
                        <div key={`feature-row-${key}`}>
                          <label className="settings-module-row">
                            <div className="min-w-0">
                              <p className="settings-module-name">
                                {FEATURE_LABELS[key]}
                              </p>
                              <p className="settings-module-desc">
                                {FEATURE_DESCRIPTIONS[key] ??
                                  "Control display and access to this module."}
                              </p>
                            </div>
                            <span className="settings-switch">
                              <input
                                type="checkbox"
                                className="peer sr-only"
                                name={`feature_${key}`}
                                defaultChecked={
                                  appSettings.feature_toggles[key]
                                }
                              />
                              <span className="settings-switch-track" />
                              <span className="settings-switch-thumb" />
                            </span>
                          </label>
                          {index < orderedFeatureKeys.length - 1 ? (
                            <div className="settings-module-divider" />
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <button type="submit">Save settings</button>
            </form>
          </section>

          <section id="novi-clan" className="settings-section">
            <form action={createMemberLogin} className="form-shell">
              <div className="settings-section-header">
                <p className="settings-section-kicker">Access</p>
                <h2 className="settings-section-title">Add a new member</h2>
                <p className="settings-section-description">A new login is created and predefined ones are automatically assigned
                  rights per roll.
                </p>
              </div>
              <div className="form-grid">
                <label className="field">
                  <span>Email</span>
                  <input name="email" type="email" required />
                </label>
                <label className="field">
                  <span>Temporary password</span>
                  <input
                    name="password"
                    type="password"
                    minLength={8}
                    required
                  />
                </label>
                <label className="field">
                  <span>Role</span>
                  <select name="role" defaultValue="radnik">
                    <option value="radnik">worker</option>
                    <option value="voditelj">leader</option>
                    <option value="admin">admin</option>
                  </select>
                </label>
              </div>
              <button type="submit">Create a member</button>
            </form>
          </section>

          <section id="clanovi-i-prava" className="settings-section">
            <article className="card">
              <div className="settings-section-header">
                <p className="settings-section-kicker">Management</p>
                <h2 className="settings-section-title">Members and rights</h2>
                <p className="settings-section-description">Change role, user activity and permissions per module.
                  The template serves for quick assignment.
                </p>
              </div>
              {membersSafe.length === 0 ? (
                <div className="table-empty-state">There are currently no members to edit rights.
                </div>
              ) : (
                <div className="member-access-list">
                  {membersSafe.map((member) => {
                    const role = normalizeRole(String(member.role ?? "radnik"));
                    const isActive = member.is_active !== false;
                    const defaultsForRole = defaultPermissionsForRole(role);
                    const persisted = permissionByUser.get(member.id) ?? null;
                    const mergedPermissions = {
                      ...defaultsForRole,
                      ...Object.fromEntries(
                        PERMISSION_KEYS.map((key) => [
                          key,
                          typeof persisted?.[key] === "boolean"
                            ? persisted[key]
                            : defaultsForRole[key],
                        ]),
                      ),
                    } as Record<PermissionKey, boolean>;
                    const activePermissionKeys = PERMISSION_KEYS.filter(
                      (key) => mergedPermissions[key],
                    );

                    return (
                      <details key={member.id} className="member-access-card">
                        <summary className="member-access-summary">
                          <div className="member-access-summary-main">
                            <div className="min-w-0">
                              <p className="member-access-email">
                                {member.email ?? "-"}
                              </p>
                              <p className="member-access-id">{member.id}</p>
                            </div>
                            <div className="member-access-meta">
                              <span
                                className={`member-access-pill ${
                                  isActive ? "is-active" : "is-inactive"
                                }`}
                              >
                                {isActive ? "Active" : "Inactive"}
                              </span>
                              <span className="member-access-pill">
                                {formatRoleLabel(role)}
                              </span>
                              <span className="member-access-pill">
                                {activePermissionKeys.length} permission
                              </span>
                            </div>
                          </div>
                          <div className="member-access-summary-side">
                            <span className="member-access-created">
                              Created: {formatDate(member.created_at)}
                            </span>
                            <span className="member-access-summary-action">Edit member
                            </span>
                            <ChevronDownIcon className="member-access-chevron" />
                          </div>
                        </summary>

                        <div className="member-access-body">
                          <form
                            action={updateMemberAccess}
                            className="space-y-4"
                          >
                            <input
                              type="hidden"
                              name="member_id"
                              value={member.id}
                            />

                            <div className="member-access-grid">
                              <label className="field">
                                <span>Role</span>
                                <select name="role" defaultValue={role}>
                                  <option value="radnik">worker</option>
                                  <option value="voditelj">leader</option>
                                  <option value="admin">admin</option>
                                </select>
                              </label>

                              <div className="field">
                                <span>Account status</span>
                                <label className="member-switch-row">
                                  <div className="member-switch-copy">
                                    <p className="member-switch-title">Access activated
                                    </p>
                                    <p className="member-switch-subtitle">
                                      {member.id === currentUser.id
                                        ? "Your account must remain active."
                                        : "Turn off only if the user is no longer allowed to access the application."}
                                    </p>
                                  </div>
                                  <span
                                    className={`settings-switch ${
                                      member.id === currentUser.id
                                        ? "is-disabled"
                                        : ""
                                    }`}
                                  >
                                    {member.id === currentUser.id ? (
                                      <input
                                        type="hidden"
                                        name="is_active"
                                        value="on"
                                      />
                                    ) : null}
                                    <input
                                      type="checkbox"
                                      className="peer sr-only"
                                      name={
                                        member.id === currentUser.id
                                          ? undefined
                                          : "is_active"
                                      }
                                      defaultChecked={isActive}
                                      disabled={member.id === currentUser.id}
                                    />
                                    <span className="settings-switch-track" />
                                    <span className="settings-switch-thumb" />
                                  </span>
                                </label>
                              </div>

                              <label className="field md:col-span-2">
                                <span>Permission template</span>
                                <div className="member-template-row">
                                  <select name="template_key" defaultValue="">
                                    <option value="">Choose a template</option>
                                    {PERMISSION_TEMPLATE_KEYS.map((key) => (
                                      <option
                                        key={`${member.id}-${key}`}
                                        value={key}
                                      >
                                        {PERMISSION_TEMPLATE_LABELS[key]}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="submit"
                                    name="mode"
                                    value="template"
                                    className="secondary"
                                  >
                                    Apply template
                                  </button>
                                </div>
                              </label>
                            </div>

                            <div className="member-permissions-shell">
                              <div className="member-permissions-header">
                                <div>
                                  <p className="member-permissions-title">
                                    Module permissions
                                  </p>
                                  <p className="member-permissions-description">Include only modules that the user actually uses
                                    need in daily work.
                                  </p>
                                </div>
                                <span className="member-access-pill">
                                  {activePermissionKeys.length} active
                                </span>
                              </div>

                              <div className="member-permissions-grid">
                                {PERMISSION_KEYS.map((key) => (
                                  <label
                                    key={`${member.id}-${key}`}
                                    className="member-permission-row"
                                  >
                                    <div className="member-permission-copy">
                                      <p className="member-permission-name">
                                        {PERMISSION_LABELS[key]}
                                      </p>
                                    </div>
                                    <span className="settings-switch">
                                      <input
                                        type="checkbox"
                                        className="peer sr-only"
                                        name={`perm_${key}`}
                                        defaultChecked={
                                          role === "admin"
                                            ? true
                                            : mergedPermissions[key]
                                        }
                                      />
                                      <span className="settings-switch-track" />
                                      <span className="settings-switch-thumb" />
                                    </span>
                                  </label>
                                ))}
                              </div>
                            </div>

                            <div className="member-access-footer">
                              <div className="member-access-active">
                                {activePermissionKeys.length === 0 ? (
                                  <span className="member-access-pill">There are no active licenses
                                  </span>
                                ) : (
                                  activePermissionKeys.map((key) => (
                                    <span
                                      key={`${member.id}-pill-${key}`}
                                      className="member-access-pill"
                                    >
                                      {PERMISSION_LABELS[key]}
                                    </span>
                                  ))
                                )}
                              </div>
                              <div className="row">
                                <CriticalRoleSubmitButton label="Save member" />
                              </div>
                            </div>
                          </form>

                          <form
                            action={setMemberTemporaryPassword}
                            className="member-password-card"
                          >
                            <input
                              type="hidden"
                              name="member_id"
                              value={member.id}
                            />
                            <div className="member-password-header">
                              <div>
                                <p className="member-permissions-title">Temporary password
                                </p>
                                <p className="member-permissions-description">Set a new temporary login password
                                  user.
                                </p>
                              </div>
                            </div>
                            <div className="member-template-row mt-3">
                              <input
                                name="password"
                                type="password"
                                minLength={8}
                                placeholder="New temporary password"
                                required
                              />
                              <button type="submit" className="secondary">Set a password
                              </button>
                            </div>
                          </form>
                        </div>
                      </details>
                    );
                  })}
                </div>
              )}
            </article>
          </section>

          <section id="audit-aktivnosti" className="settings-section">
            <article className="card">
              <div className="settings-section-header">
                <p className="settings-section-kicker">A trail of changes</p>
                <h2 className="settings-section-title">Audit activities</h2>
                <p className="settings-section-description">Last 30 changes in settings and member management.
                </p>
              </div>
              <div className="table-wrap">
                <table className="app-table min-w-[1100px]">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>User</th>
                      <th>Entity</th>
                      <th>Action</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditRowsSafe.map((log) => {
                      const payloadRaw = JSON.stringify(log.payload ?? {});
                      const payloadShort =
                        payloadRaw.length > 180
                          ? `${payloadRaw.slice(0, 180)}...`
                          : payloadRaw;
                      return (
                        <tr key={log.id}>
                          <td>{formatDate(log.created_at)}</td>
                          <td>
                            {memberEmailById.get(log.user_id) ?? log.user_id}
                          </td>
                          <td>{log.entity}</td>
                          <td>{log.action}</td>
                          <td>
                            <code className="text-[11px] text-slate-600">
                              {payloadShort}
                            </code>
                          </td>
                        </tr>
                      );
                    })}
                    {auditRowsSafe.length === 0 ? (
                      <EmptyTableStateRow colSpan={5} />
                    ) : null}
                  </tbody>
                </table>
              </div>
            </article>
          </section>
        </div>
      </div>
    </section>
  );
}
