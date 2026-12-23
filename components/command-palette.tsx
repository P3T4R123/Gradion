"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { type FeatureKey, type FeatureToggles } from "@/lib/features";
import { type MemberPermissions } from "@/lib/permissions";
import { readRecentWorkspaceItems } from "@/lib/workspace-client-state";

type SearchResult = {
  id: string;
  type: string;
  label: string;
  subtitle: string;
  href: string;
};

type FavoriteProject = {
  id: string;
  name: string;
  client: string | null;
  href: string;
};

type CommandAction = {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  featureKey?: FeatureKey;
};

type PaletteItem = {
  key: string;
  label: string;
  subtitle: string;
  href: string;
  section: "Akcije" | "Nedavno" | "Favoriti" | "Rezultati";
};

function baseActions(
  role: string,
  featureToggles: FeatureToggles,
  permissions?: MemberPermissions,
): CommandAction[] {
  const common: CommandAction[] = [
    {
      id: "dashboard",
      label: "Nadzorna ploča",
      subtitle: "Današnji prioriteti i projektni signali",
      href: "/dashboard",
      featureKey: "dashboard",
    },
    {
      id: "notifications",
      label: "Notifikacije",
      subtitle: "Centar obavijesti",
      href: "/notifications",
      featureKey: "notifications",
    },
    {
      id: "search",
      label: "Pretraga",
      subtitle: "Globalna pretraga",
      href: "/search",
      featureKey: "search",
    },
    {
      id: "projects",
      label: "Projekti",
      subtitle: "Lista projekata",
      href: "/projects",
      featureKey: "projects",
    },
    {
      id: "assets",
      label: "Imovina",
      subtitle: "Pregled imovine firme",
      href: "/assets",
      featureKey: "projects",
    },
    {
      id: "asset-vehicles",
      label: "Vozila",
      subtitle: "Vozni park",
      href: "/assets/vehicles",
      featureKey: "projects",
    },
    {
      id: "asset-tools",
      label: "Alati",
      subtitle: "Ručni i električni alati",
      href: "/assets/tools",
      featureKey: "projects",
    },
    {
      id: "asset-materials",
      label: "Materijali",
      subtitle: "Skladište i potrošnja",
      href: "/assets/materials",
      featureKey: "projects",
    },
    {
      id: "asset-equipment",
      label: "Oprema i PPE",
      subtitle: "Zaštitna i pomoćna oprema",
      href: "/assets/equipment",
      featureKey: "projects",
    },
    {
      id: "expenses",
      label: "Troškovi",
      subtitle: "Evidencija troškova",
      href: "/expenses",
      featureKey: "expenses",
    },
    {
      id: "income",
      label: "Prihodi",
      subtitle: "Evidencija prihoda",
      href: "/income",
      featureKey: "income",
    },
    {
      id: "workers",
      label: "Radnici",
      subtitle: "Tim i satnice",
      href: "/workers",
      featureKey: "workers",
    },
    {
      id: "work-logs",
      label: "Radni sati",
      subtitle: "Dnevni unosi",
      href: "/work-logs",
      featureKey: "work_logs",
    },
    {
      id: "receipts",
      label: "Računi i fakture",
      subtitle: "Izlazne fakture i ulazni računi troškova",
      href: "/receipts",
      featureKey: "receipts",
    },
    {
      id: "export",
      label: "Export",
      subtitle: "Izvoz podataka",
      href: "/export",
      featureKey: "export",
    },
  ];

  const managerActions: CommandAction[] = [
    ...common,
    {
      id: "cost-sheets",
      label: "Troškovnici",
      subtitle: "Editor troškovnika",
      href: "/cost-sheets",
      featureKey: "cost_sheets",
    },
    {
      id: "cost-sheet-estimates",
      label: "Predviđeni trošak",
      subtitle: "Materijal i rad po stavkama troškovnika",
      href: "/cost-sheets/estimates",
      featureKey: "cost_sheets",
    },
    {
      id: "material-prices",
      label: "Cijene materijala",
      subtitle: "Katalog materijala i cijena",
      href: "/material-prices",
      featureKey: "cost_sheets",
    },
    {
      id: "cost-sheet-progress",
      label: "Nedovršene stavke",
      subtitle: "Stavke troškovnika ispod 100%",
      href: "/cost-sheets/progress",
      featureKey: "cost_sheet_progress",
    },
    {
      id: "situations",
      label: "Privremene situacije",
      subtitle: "Obračun izvedenih količina",
      href: "/situations",
      featureKey: "situations",
    },
    {
      id: "change-orders",
      label: "Aneksi",
      subtitle: "Promjene ugovora",
      href: "/change-orders",
      featureKey: "change_orders",
    },
    {
      id: "alerts",
      label: "Upozorenja",
      subtitle: "Operativni alarmi",
      href: "/alerts",
      featureKey: "alerts",
    },
    {
      id: "audit",
      label: "Audit log",
      subtitle: "Povijest izmjena",
      href: "/audit",
      featureKey: "audit",
    },
    {
      id: "ai",
      label: "AI Assistant",
      subtitle: "Poslovna analiza",
      href: "/ai",
      featureKey: "ai",
    },
  ];

  if (role === "admin") {
    const adminActions = [
      ...managerActions,
      {
        id: "settings",
        label: "Postavke",
        subtitle: "Konfiguracija aplikacije",
        href: "/settings",
      },
    ];
    return adminActions.filter((action) =>
      action.featureKey ? featureToggles[action.featureKey] : true,
    );
  }

  const source = role === "voditelj" ? managerActions.filter((action) => action.id !== "audit") : common;
  if (!permissions) {
    return source.filter((action) =>
      action.featureKey ? featureToggles[action.featureKey] : true,
    );
  }

  const filteredByPermission = source.filter((action) => {
    const map: Record<string, keyof MemberPermissions> = {
      dashboard: "dashboard",
      notifications: "notifications",
      search: "search",
      projects: "projects",
      "quick-entry": "quick_entry",
      assets: "projects",
      "asset-vehicles": "projects",
      "asset-tools": "projects",
      "asset-materials": "projects",
      "asset-equipment": "projects",
      expenses: "expenses",
      income: "income",
      workers: "workers",
      "work-logs": "work_logs",
      receipts: "receipts",
      export: "export",
      "cost-sheets": "cost_sheets",
      "cost-sheet-estimates": "cost_sheets",
      "material-prices": "cost_sheets",
      "cost-sheet-progress": "cost_sheets",
      situations: "situations",
      "change-orders": "change_orders",
      alerts: "alerts",
      audit: "audit",
      ai: "ai",
    };
    const key = map[action.id];
    return key ? Boolean(permissions[key]) : true;
  });

  return filteredByPermission.filter((action) =>
    action.featureKey ? featureToggles[action.featureKey] : true,
  );
}

export function CommandPalette({
  role,
  permissions,
  featureToggles,
}: {
  role: string;
  permissions?: MemberPermissions;
  featureToggles: FeatureToggles;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentItems, setRecentItems] = useState<PaletteItem[]>([]);
  const [favoriteItems, setFavoriteItems] = useState<PaletteItem[]>([]);

  const actions = useMemo(
    () => baseActions(role, featureToggles, permissions),
    [role, featureToggles, permissions],
  );

  const filteredActions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((item) => {
      const text = `${item.label} ${item.subtitle}`.toLowerCase();
      return text.includes(q);
    });
  }, [actions, query]);

  const mergedItems = useMemo(() => {
    if (!query.trim()) {
      return filteredActions.map((item) => ({
        key: `action:${item.id}`,
        label: item.label,
        subtitle: item.subtitle,
        href: item.href,
        section: "Akcije" as const,
      }));
    }

    return [
      ...filteredActions.map((item) => ({
        key: `action:${item.id}`,
        label: item.label,
        subtitle: item.subtitle,
        href: item.href,
        section: "Akcije" as const,
      })),
      ...results.map((item) => ({
        key: `result:${item.type}:${item.id}`,
        label: item.label,
        subtitle: item.subtitle,
        href: item.href,
        section: "Rezultati" as const,
      })),
    ];
  }, [filteredActions, query, results]);

  const visibleItems = useMemo(
    () =>
      query.trim()
        ? mergedItems
        : [...recentItems, ...favoriteItems, ...mergedItems],
    [favoriteItems, mergedItems, query, recentItems],
  );

  useEffect(() => {
    function handleGlobalShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    }

    window.addEventListener("keydown", handleGlobalShortcut);
    return () => window.removeEventListener("keydown", handleGlobalShortcut);
  }, []);

  useEffect(() => {
    if (!open) return;

    setRecentItems(
      readRecentWorkspaceItems().map((item) => ({
        key: `recent:${item.href}`,
        label: item.label,
        subtitle: item.subtitle ?? "Nedavno otvoreno",
        href: item.href,
        section: "Nedavno",
      })),
    );

    let active = true;
    fetch("/api/workspace/quick-access", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!active) return;
        const favoriteProjects = Array.isArray(payload?.favoriteProjects)
          ? (payload.favoriteProjects as FavoriteProject[])
          : [];
        setFavoriteItems(
          favoriteProjects.map((item) => ({
            key: `favorite:${item.id}`,
            label: item.name,
            subtitle: item.client ?? "Favorit projekt",
            href: item.href,
            section: "Favoriti",
          })),
        );
      })
      .catch(() => {
        if (!active) return;
        setFavoriteItems([]);
      });

    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }

      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((prev) => {
          if (visibleItems.length === 0) return 0;
          return (prev + 1) % visibleItems.length;
        });
        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((prev) => {
          if (visibleItems.length === 0) return 0;
          return prev <= 0 ? visibleItems.length - 1 : prev - 1;
        });
        return;
      }

      if (event.key === "Enter") {
        const target = visibleItems[activeIndex];
        if (!target) return;
        event.preventDefault();
        setOpen(false);
        router.push(target.href);
      }
    }

    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [activeIndex, open, router, visibleItems]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }

    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          setResults([]);
          return;
        }
        const payload = (await response.json().catch(() => null)) as {
          results?: SearchResult[];
        } | null;
        setResults(Array.isArray(payload?.results) ? payload.results : []);
      } catch {
        setResults([]);
      }
    }, 220);

    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [open, query]);

  if (!open) {
    return (
      <button
        type="button"
        className="secondary hidden lg:inline-flex"
        onClick={() => setOpen(true)}
        title="Ctrl+K"
        aria-haspopup="dialog"
      >
        Pretraga (Ctrl+K)
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        aria-label="Zatvori command palette"
        className="fixed inset-0 z-[75] border-0 bg-slate-900/35 p-0"
        onClick={() => setOpen(false)}
      />
      <div
        className="fixed left-1/2 top-20 z-[80] w-[min(820px,calc(100vw-24px))] -translate-x-1/2 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-xl backdrop-blur"
        role="dialog"
        aria-modal="true"
        aria-label="Globalna pretraga i naredbe"
      >
        <div className="row-between gap-2">
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Pretraži module, projekte, radnike, račune..."
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-results"
            aria-autocomplete="list"
            aria-activedescendant={
              visibleItems[activeIndex]
                ? `command-palette-option-${activeIndex}`
                : undefined
            }
          />
          <button
            type="button"
            className="secondary"
            onClick={() => setOpen(false)}
            aria-label="Zatvori pretragu"
          >
            Esc
          </button>
        </div>

        <div
          id="command-palette-results"
          className="mt-3 max-h-[60vh] overflow-y-auto rounded-xl border border-slate-200 bg-white/80"
          role="listbox"
          aria-label="Rezultati pretrage"
        >
          {visibleItems.length === 0 ? (
            <p className="px-3 py-2 text-sm text-slate-500">Nema rezultata.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {visibleItems.map((item, index) => {
                const previousSection = visibleItems[index - 1]?.section;
                return (
                  <li key={item.key}>
                    {previousSection !== item.section ? (
                      <p className="palette-section-label">{item.section}</p>
                    ) : null}
                    <button
                      id={`command-palette-option-${index}`}
                      type="button"
                      role="option"
                      aria-selected={index === activeIndex}
                      className={`w-full px-3 py-2 text-left transition ${
                        index === activeIndex
                          ? "bg-accent-50/80 text-accent-800"
                          : "hover:bg-slate-50/80"
                      }`}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => {
                        setOpen(false);
                        router.push(item.href);
                      }}
                    >
                      <p className="text-sm font-semibold">{item.label}</p>
                      <p className="text-xs text-slate-500">{item.subtitle}</p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
