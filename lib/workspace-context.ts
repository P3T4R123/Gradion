export type WorkspaceAction = {
  href: string;
  label: string;
};

export type WorkspaceBreadcrumb = {
  href?: string;
  label: string;
};

export type WorkspaceContext = {
  group: string;
  title: string;
  subtitle: string;
  focus: string;
  actions: WorkspaceAction[];
};

type WorkspaceMatcher = WorkspaceContext & {
  matches: (pathname: string) => boolean;
};

const WORKSPACE_MATCHERS: WorkspaceMatcher[] = [
  {
    matches: (pathname) => pathname.startsWith("/dashboard"),
    group: "Danas",
    title: "Dashboard",
    subtitle: "Pregled prioriteta, upozorenja i ključnih financijskih signala.",
    focus: "Glavna radnja: otvori idući problem ili zadatak koji traži reakciju danas.",
    actions: [
      { href: "/work-logs", label: "Radni sati" },
      { href: "/projects", label: "Projekti" },
      { href: "/alerts", label: "Upozorenja" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/notifications"),
    group: "Danas",
    title: "Notifikacije",
    subtitle: "Jedinstveni inbox za podsjetnike, blokere i operativne poruke.",
    focus: "Glavna radnja: očisti inbox do nule ili otvori samo stvarno relevantne stavke.",
    actions: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/alerts", label: "Upozorenja" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/search"),
    group: "Danas",
    title: "Pretraga",
    subtitle: "Brzo pronalaženje modula, projekata i podataka bez prolaska kroz navigaciju.",
    focus: "Glavna radnja: traži po realnim nazivima projekata, ljudi i dokumenata.",
    actions: [
      { href: "/projects", label: "Projekti" },
      { href: "/cost-sheets", label: "Troškovnici" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/projects/") && pathname.includes("/overview"),
    group: "Gradilište",
    title: "Projektni cockpit",
    subtitle: "Sve vezano uz projekt na jednom mjestu: dokumenti, naplata, trošak i napredak.",
    focus: "Glavna radnja: provjeri što kasni i iz ove stranice otvori sljedeći operativni korak.",
    actions: [
      { href: "/projects", label: "Svi projekti" },
      { href: "#documents", label: "Dokumenti" },
      { href: "#finance", label: "Financije" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/projects"),
    group: "Gradilište",
    title: "Projekti",
    subtitle: "Kreiranje, filtriranje i brza operativna kontrola po projektu.",
    focus: "Glavna radnja: pronađi projekt ili otvori quick-add za novi zapis.",
    actions: [
      { href: "/projects#quick-add", label: "Brzo dodaj" },
      { href: "/work-logs", label: "Radni sati" },
      { href: "/dashboard", label: "Na dashboard" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/cost-sheets/") && pathname.includes("/versions"),
    group: "Dokumenti",
    title: "Verzije troškovnika",
    subtitle: "Usporedba izmjena i povrat prethodnih verzija.",
    focus: "Glavna radnja: usporedi promjene prije rollbacka ili finalizacije.",
    actions: [
      { href: "/cost-sheets", label: "Lista troškovnika" },
      { href: "#versions", label: "Verzije" }
    ]
  },
  {
    matches: (pathname) =>
      pathname.startsWith("/material-prices") ||
      pathname.startsWith("/cost-sheets/estimates") ||
      pathname.startsWith("/cost-sheets/progress"),
    group: "Dokumenti",
    title: "Pomoćni alati troškovnika",
    subtitle: "Materijali, procjene i pomoćni pregledi vezani uz troškovnike.",
    focus: "Glavna radnja: koristi pomoćni alat kao podršku editoru, ne kao zaseban tok rada bez konteksta.",
    actions: [
      { href: "/cost-sheets", label: "Troškovnici" },
      { href: "/material-prices", label: "Materijali" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/cost-sheets/"),
    group: "Dokumenti",
    title: "Editor troškovnika",
    subtitle: "Brži unos stavki, validacija i rad s većim tablicama bez gubljenja konteksta.",
    focus: "Glavna radnja: dodaj ili zalijepi stavke, provjeri total i spremi promjene.",
    actions: [
      { href: "#editor-summary", label: "Sažetak" },
      { href: "#editor-table", label: "Tablica" },
      { href: "/cost-sheets", label: "Natrag" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/cost-sheets"),
    group: "Dokumenti",
    title: "Troškovnici",
    subtitle: "Kreiranje, import i upravljanje troškovnicima po projektu.",
    focus: "Glavna radnja: brzo otvori postojeći troškovnik ili uvezi novi iz Excela/CSV-a.",
    actions: [
      { href: "/cost-sheets#quick-add", label: "Novi troškovnik" },
      { href: "/cost-sheets#import", label: "Import" },
      { href: "/material-prices", label: "Materijali" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/situations/"),
    group: "Dokumenti",
    title: "Editor situacije",
    subtitle: "Obračun izvedenih količina s rekapitulacijom, odstupanjima i statusom naplate.",
    focus: "Glavna radnja: unesi izvedeno, provjeri odstupanja i zaključi situaciju kad je spremna.",
    actions: [
      { href: "#editor-summary", label: "Sažetak" },
      { href: "#editor-table", label: "Tablica" },
      { href: "#construction-book", label: "Građevinska knjiga" },
      { href: "#comments", label: "Komentari" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/situations"),
    group: "Dokumenti",
    title: "Privremene situacije",
    subtitle: "Kreiranje, filtriranje i praćenje naplate po situacijama.",
    focus: "Glavna radnja: kreiraj novu situaciju ili otvori postojeću za nastavak unosa.",
    actions: [
      { href: "/situations#quick-add", label: "Nova situacija" },
      { href: "/situations#list", label: "Lista" },
      { href: "/receipts", label: "Računi" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/quick-entry"),
    group: "Danas",
    title: "Brzi unos",
    subtitle: "Najkraći put za unos terenskih troškova i sati bez otvaranja više modula.",
    focus: "Glavna radnja: odaberi projekt i unesi zapis u par koraka, online ili offline.",
    actions: [
      { href: "#expense-form", label: "Trošak" },
      { href: "#hours-form", label: "Satnice" },
      { href: "/work-logs", label: "Sve satnice" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/expenses"),
    group: "Financije",
    title: "Troškovi",
    subtitle: "Operativni troškovi, kategorije i veza s projektima.",
    focus: "Glavna radnja: pronađi trošak ili unesi novi bez mijenjanja konteksta rada.",
    actions: [
      { href: "/quick-entry", label: "Brzi unos" },
      { href: "/projects", label: "Projekti" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/income"),
    group: "Financije",
    title: "Prihodi",
    subtitle: "Praćenje naplata, uplata i ukupne realizacije.",
    focus: "Glavna radnja: provjeri što je naplaćeno i što još treba pretvoriti u račun/prihod.",
    actions: [
      { href: "/receipts", label: "Računi" },
      { href: "/dashboard", label: "Na dashboard" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/receipts"),
    group: "Financije",
    title: "Računi i fakture",
    subtitle: "Odvojeni pregledi izlaznih faktura i ulaznih računa troškova.",
    focus: "Glavna radnja: prati izlaznu fakturu od situacije do naplate.",
    actions: [
      { href: "/situations", label: "Situacije" },
      { href: "/income", label: "Prihodi" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/workers"),
    group: "Gradilište",
    title: "Radnici",
    subtitle: "Ljudi, satnice i raspored po projektima.",
    focus: "Glavna radnja: provjeri raspoložive radnike i ažuriraj tim po projektu.",
    actions: [
      { href: "/work-logs", label: "Radni sati" },
      { href: "/projects", label: "Projekti" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/work-logs"),
    group: "Gradilište",
    title: "Radni sati",
    subtitle: "Dnevni unos, pregled i kontrola satnica po projektu.",
    focus: "Glavna radnja: zatvori nedostajuće satnice prije kraja dana.",
    actions: [
      { href: "/quick-entry", label: "Brzi unos" },
      { href: "/workers", label: "Radnici" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/assets"),
    group: "Gradilište",
    title: "Imovina i oprema",
    subtitle: "Alati, vozila, materijali i oprema na jednom mjestu.",
    focus: "Glavna radnja: pronađi resurs i provjeri gdje je, koliko vrijedi i kome je dodijeljen.",
    actions: [
      { href: "/assets", label: "Pregled imovine" },
      { href: "/projects", label: "Projekti" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/change-orders"),
    group: "Dokumenti",
    title: "Aneksi",
    subtitle: "Promjene ugovora, statusi i utjecaj na plan vrijednosti.",
    focus: "Glavna radnja: potvrdi izmjene koje utječu na plan i daljnju naplatu.",
    actions: [
      { href: "/projects", label: "Projekti" },
      { href: "/situations", label: "Situacije" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/alerts"),
    group: "Kontrola",
    title: "Upozorenja",
    subtitle: "Mjesto za blokere, kašnjenja, prekoračenja i rizične signale.",
    focus: "Glavna radnja: riješi najkritičnije upozorenje prije nastavka dnevnog rada.",
    actions: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/notifications", label: "Inbox" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/audit"),
    group: "Kontrola",
    title: "Audit log",
    subtitle: "Tko je što promijenio i kada, bez kopanja po modulima.",
    focus: "Glavna radnja: provjeri zadnju izmjenu prije rollbacka ili korekcije.",
    actions: [
      { href: "/settings", label: "Postavke" },
      { href: "/projects", label: "Projekti" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/ai"),
    group: "Kontrola",
    title: "AI Assistant",
    subtitle: "Sažeci, preporuke i signalizacija rizika iz poslovnih podataka.",
    focus: "Glavna radnja: koristi AI za sljedeći korak, ne za generički pregled podataka.",
    actions: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/alerts", label: "Upozorenja" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/export"),
    group: "Financije",
    title: "Export i izvještaji",
    subtitle: "Izvoz podataka, povijest jobova i priprema datoteka za dalje.",
    focus: "Glavna radnja: izvezi samo ono što je stvarno potrebno za sljedeći proces.",
    actions: [
      { href: "/export#accounting", label: "Knjigovodstveni paket" },
      { href: "/dashboard", label: "Dashboard" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/accounting-export"),
    group: "Financije",
    title: "Knjigovodstvo",
    subtitle: "Mjesečni paketi, ZIP export i priprema za računovodstvo.",
    focus: "Glavna radnja: generiraj samo provjeren paket za zatvaranje perioda.",
    actions: [
      { href: "/export", label: "Ostali exporti" },
      { href: "/receipts", label: "Računi" }
    ]
  },
  {
    matches: (pathname) => pathname.startsWith("/settings"),
    group: "Postavke",
    title: "Postavke",
    subtitle: "Kontrola korisnika, prava, branding i feature toggleovi.",
    focus: "Glavna radnja: mijenjaj samo postavke koje imaju jasan operativni razlog.",
    actions: [
      { href: "/audit", label: "Audit log" },
      { href: "/dashboard", label: "Dashboard" }
    ]
  },
  {
    matches: () => true,
    group: "Workspace",
    title: "Aplikacija",
    subtitle: "Radni prostor za projekte, financije i terensku operativu.",
    focus: "Glavna radnja: otvori modul koji ti treba za sljedeći konkretan korak.",
    actions: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/projects", label: "Projekti" }
    ]
  }
];

export function getWorkspaceContext(pathname: string): WorkspaceContext {
  return WORKSPACE_MATCHERS.find((item) => item.matches(pathname))!;
}

const SEGMENT_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  notifications: "Notifikacije",
  search: "Pretraga",
  projects: "Projekti",
  overview: "Cockpit",
  timeline: "Timeline",
  "cost-sheets": "Troskovnici",
  estimates: "Predvideni trosak",
  progress: "Nedovrsene stavke",
  versions: "Verzije",
  "material-prices": "Cijene materijala",
  situations: "Situacije",
  receipts: "Racuni",
  preview: "Preview",
  expenses: "Troskovi",
  income: "Prihodi",
  workers: "Radnici",
  "work-logs": "Radni sati",
  assets: "Imovina",
  vehicles: "Vozila",
  tools: "Alati",
  materials: "Materijali",
  equipment: "Oprema",
  "quick-entry": "Brzi unos",
  alerts: "Upozorenja",
  audit: "Audit log",
  ai: "AI Assistant",
  export: "Export",
  "accounting-export": "Knjigovodstvo",
  settings: "Postavke",
  "change-orders": "Aneksi"
};

function isRecordLikeSegment(segment: string) {
  return /^[0-9a-f-]{8,}$/i.test(segment);
}

function dynamicSegmentLabel(previousSegment: string | undefined) {
  if (previousSegment === "projects") return "Projekt";
  if (previousSegment === "cost-sheets") return "Troskovnik";
  if (previousSegment === "situations") return "Situacija";
  if (previousSegment === "receipts") return "Racun";
  if (previousSegment === "assets") return "Kategorija";
  return "Detalj";
}

export function getWorkspaceBreadcrumbs(pathname: string): WorkspaceBreadcrumb[] {
  const cleanPath = pathname.split("?")[0] ?? pathname;
  const segments = cleanPath.split("/").filter(Boolean);

  if (segments.length === 0) {
    return [{ label: "Dashboard" }];
  }

  const items: WorkspaceBreadcrumb[] = [];
  let builtPath = "";

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]!;
    builtPath += `/${segment}`;

    const label = isRecordLikeSegment(segment)
      ? dynamicSegmentLabel(segments[index - 1])
      : SEGMENT_LABELS[segment] ?? segment.replace(/-/g, " ");

    const isRecordSegment = isRecordLikeSegment(segment);
    items.push({
      label,
      href:
        index === segments.length - 1 || isRecordSegment
          ? undefined
          : builtPath
    });
  }

  return items;
}

export function getRoleLabel(role: string) {
  if (role === "admin") return "Admin";
  if (role === "voditelj") return "Voditelj";
  return "Radnik";
}
