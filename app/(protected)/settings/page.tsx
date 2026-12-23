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
  expenses: "Evidencija troskova i brzi unos s terena",
  receipts: "Izdavanje racuna i pracenje naplate",
  cost_sheets: "Import i upravljanje troskovnicima",
  situations: "Generiranje i obrada privremenih situacija",
  cost_sheet_progress: "Praćenje nedovrsenih stavki po troskovniku",
  change_orders: "Upravljanje aneksima i dodatnim radovima",
  workers: "Evidencija radnika i satnica",
  work_logs: "Radni sati i dnevne evidencije",
  income: "Evidencija svih uplata i prihoda",
  accounting_export: "Izvoz podataka za knjigovodstvo",
  export: "Opci export podataka i izvjestaja",
  dashboard: "Glavni pregled kljucnih brojki i statusa",
  notifications: "Sustav obavijesti i podsjetnika",
  search: "Globalna pretraga dokumenata i zapisa",
  alerts: "Kontrola rizika i upozorenja",
  audit: "Audit trag svih bitnih promjena",
  ai: "AI pomocnik za analizu podataka",
  quick_entry: "Brzi unos troskova i radova",
  project_timeline: "Vremenska linija aktivnosti projekta",
  margin_simulator: "What-if simulacija marze po projektu",
  grouped_navigation: "Grupirani prikaz lijevog menija",
  command_palette: "Brze komande tipkom Ctrl+K",
  mobile_quick_actions: "Brze akcije optimizirane za mobitel",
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
      label: "Aplikacija",
      description: "Branding, valuta, reminderi i moduli",
    },
    {
      id: "novi-clan",
      label: "Novi clan",
      description: "Dodavanje pristupa i pocetne role",
    },
    {
      id: "clanovi-i-prava",
      label: "Prava",
      description: "Role, dozvole i reset privremenih lozinki",
    },
    {
      id: "audit-aktivnosti",
      label: "Audit",
      description: "Zadnje promjene i trag aktivnosti",
    },
  ];

  return (
    <section className="settings-page-shell">
      <header className="page-header-shell">
        <div className="page-header-main row-between">
          <div>
            <p className="page-header-eyebrow">Administracija</p>
            <h1 className="page-header-title">Postavke</h1>
            <p className="page-header-description">
              Globalne postavke aplikacije, članovi i granularna prava pristupa
              na jednom mjestu.
            </p>
          </div>
          <div className="page-focus-card">
            <p className="page-focus-title">Fokus</p>
            <p className="page-focus-text">
              Prvo potvrdi modulsku dostupnost i reminder pravila, pa tek onda
              uređuj korisnička prava.
            </p>
          </div>
        </div>
      </header>

      {errorMessage ? <p className="danger small">{errorMessage}</p> : null}

      <div className="settings-page-layout">
        <aside className="settings-subnav">
          <p className="settings-subnav-eyebrow">Zone</p>
          <nav className="settings-subnav-list" aria-label="Sekcije postavki">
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
                <p className="settings-section-kicker">Aplikacija</p>
                <h2 className="settings-section-title">Postavke aplikacije</h2>
                <p className="settings-section-description">
                  Branding, dokumenti, reminder logika i dostupnost modula.
                </p>
              </div>
              <div className="form-grid">
                <label className="field">
                  <span>Naziv aplikacije</span>
                  <input
                    name="app_name"
                    defaultValue="Gradion"
                    readOnly
                    required
                  />
                </label>
                <label className="field">
                  <span>Naziv firme</span>
                  <input
                    name="company_name"
                    defaultValue={appSettings.company_name}
                    required
                  />
                </label>
                <label className="field md:col-span-2">
                  <span>Adresa firme</span>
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
                  <span>Valuta</span>
                  <input
                    name="default_currency"
                    defaultValue={appSettings.default_currency}
                  />
                </label>
                <label className="field">
                  <span>Format iznosa</span>
                  <select
                    name="amount_format"
                    defaultValue={appSettings.amount_format}
                  >
                    <option value="hr">
                      Hrvatski ({amountFormatLabel("hr")})
                    </option>
                    <option value="us">
                      International ({amountFormatLabel("us")})
                    </option>
                  </select>
                </label>
                <label className="field">
                  <span>Prefix računa</span>
                  <input
                    name="invoice_prefix"
                    defaultValue={appSettings.invoice_prefix}
                  />
                </label>
                <label className="field">
                  <span>Boja lijevog menija</span>
                  <select
                    name="sidebar_theme"
                    defaultValue={appSettings.sidebar_theme}
                  >
                    <option value="blue">Plava</option>
                    <option value="emerald">Zeleno-plava</option>
                    <option value="slate">Tamno siva</option>
                    <option value="amber">Zlatno-smeđa</option>
                  </select>
                </label>
                <label className="field">
                  <span>Reminder prozor (dana prije dospijeća)</span>
                  <input
                    name="reminder_upcoming_days"
                    type="number"
                    min="1"
                    max="30"
                    defaultValue={appSettings.reminder_upcoming_days}
                  />
                </label>
                <div className="field">
                  <span>Reminder uključeni</span>
                  <label className="settings-inline-toggle">
                    <div className="settings-inline-toggle-copy">
                      <p className="settings-inline-toggle-title">
                        Aktivni podsjetnici
                      </p>
                      <p className="settings-inline-toggle-subtitle">
                        Uključi automatske remindere za dospijeća i rokove.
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
                  <span>Kontrola modula i navigacije</span>
                  <div className="settings-modules-shell mt-2">
                    <div className="mb-2">
                      <h4 className="settings-modules-title">Moduli</h4>
                      <p className="settings-modules-subtitle">
                        Omogucite ili onemogucite module za vasu organizaciju.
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
                                  "Kontrola prikaza i pristupa ovom modulu."}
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
              <button type="submit">Spremi postavke</button>
            </form>
          </section>

          <section id="novi-clan" className="settings-section">
            <form action={createMemberLogin} className="form-shell">
              <div className="settings-section-header">
                <p className="settings-section-kicker">Pristup</p>
                <h2 className="settings-section-title">Dodaj novog člana</h2>
                <p className="settings-section-description">
                  Kreira se novi login i automatski se dodijele predefinirana
                  prava po roli.
                </p>
              </div>
              <div className="form-grid">
                <label className="field">
                  <span>Email</span>
                  <input name="email" type="email" required />
                </label>
                <label className="field">
                  <span>Privremena lozinka</span>
                  <input
                    name="password"
                    type="password"
                    minLength={8}
                    required
                  />
                </label>
                <label className="field">
                  <span>Rola</span>
                  <select name="role" defaultValue="radnik">
                    <option value="radnik">radnik</option>
                    <option value="voditelj">voditelj</option>
                    <option value="admin">admin</option>
                  </select>
                </label>
              </div>
              <button type="submit">Kreiraj člana</button>
            </form>
          </section>

          <section id="clanovi-i-prava" className="settings-section">
            <article className="card">
              <div className="settings-section-header">
                <p className="settings-section-kicker">Upravljanje</p>
                <h2 className="settings-section-title">Članovi i prava</h2>
                <p className="settings-section-description">
                  Mijenjaj rolu, aktivnost korisnika i dozvole po modulu.
                  Template služi za brzu dodjelu.
                </p>
              </div>
              {membersSafe.length === 0 ? (
                <div className="table-empty-state">
                  Trenutno nema članova za uređivanje prava.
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
                                {isActive ? "Aktivan" : "Deaktiviran"}
                              </span>
                              <span className="member-access-pill">
                                {formatRoleLabel(role)}
                              </span>
                              <span className="member-access-pill">
                                {activePermissionKeys.length} dozvola
                              </span>
                            </div>
                          </div>
                          <div className="member-access-summary-side">
                            <span className="member-access-created">
                              Kreiran: {formatDate(member.created_at)}
                            </span>
                            <span className="member-access-summary-action">
                              Uredi člana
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
                                <span>Rola</span>
                                <select name="role" defaultValue={role}>
                                  <option value="radnik">radnik</option>
                                  <option value="voditelj">voditelj</option>
                                  <option value="admin">admin</option>
                                </select>
                              </label>

                              <div className="field">
                                <span>Status računa</span>
                                <label className="member-switch-row">
                                  <div className="member-switch-copy">
                                    <p className="member-switch-title">
                                      Aktiviran pristup
                                    </p>
                                    <p className="member-switch-subtitle">
                                      {member.id === currentUser.id
                                        ? "Tvoj račun mora ostati aktivan."
                                        : "Isključi samo ako korisnik više ne smije pristupati aplikaciji."}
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
                                <span>Template prava</span>
                                <div className="member-template-row">
                                  <select name="template_key" defaultValue="">
                                    <option value="">Odaberi template</option>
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
                                    Primijeni template
                                  </button>
                                </div>
                              </label>
                            </div>

                            <div className="member-permissions-shell">
                              <div className="member-permissions-header">
                                <div>
                                  <p className="member-permissions-title">
                                    Dozvole po modulu
                                  </p>
                                  <p className="member-permissions-description">
                                    Uključi samo module koje korisnik stvarno
                                    treba u dnevnom radu.
                                  </p>
                                </div>
                                <span className="member-access-pill">
                                  {activePermissionKeys.length} aktivno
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
                                  <span className="member-access-pill">
                                    Nema aktivnih dozvola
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
                                <CriticalRoleSubmitButton label="Spremi člana" />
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
                                <p className="member-permissions-title">
                                  Privremena lozinka
                                </p>
                                <p className="member-permissions-description">
                                  Postavi novu privremenu lozinku za prijavu
                                  korisnika.
                                </p>
                              </div>
                            </div>
                            <div className="member-template-row mt-3">
                              <input
                                name="password"
                                type="password"
                                minLength={8}
                                placeholder="Nova privremena lozinka"
                                required
                              />
                              <button type="submit" className="secondary">
                                Postavi lozinku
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
                <p className="settings-section-kicker">Trag promjena</p>
                <h2 className="settings-section-title">Audit aktivnosti</h2>
                <p className="settings-section-description">
                  Zadnjih 30 promjena u postavkama i upravljanju članovima.
                </p>
              </div>
              <div className="table-wrap">
                <table className="app-table min-w-[1100px]">
                  <thead>
                    <tr>
                      <th>Datum</th>
                      <th>Korisnik</th>
                      <th>Entitet</th>
                      <th>Akcija</th>
                      <th>Detalji</th>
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
