import Link from "next/link";

type RoleHubItem = {
  title: string;
  body: string;
  href: string;
  cta: string;
};

function roleItems(role: string): RoleHubItem[] {
  if (role === "admin") {
    return [
      {
        title: "Nastavi projekt",
        body: "Odaberi projekt i odmah vidi sljedeći nedovršeni korak, dokumente i financije.",
        href: "/projects",
        cta: "Otvori projekte"
      },
      {
        title: "Situacije za obradu",
        body: "Nastavi unos izvedenih količina, zaključi situaciju ili preuzmi dokumente.",
        href: "/situations",
        cta: "Otvori situacije"
      },
      {
        title: "Fakture i naplata",
        body: "Provjeri što čeka slanje, što je dospjelo i što treba označiti naplaćenim.",
        href: "/receipts#outgoing",
        cta: "Otvori fakture"
      }
    ];
  }

  if (role === "voditelj") {
    return [
      {
        title: "Nastavi projekt",
        body: "Kreni iz projekta i nastavi točno na koraku koji još nije dovršen.",
        href: "/projects",
        cta: "Otvori projekte"
      },
      {
        title: "Situacije",
        body: "Unesi trenutno izvedeno, provjeri stanje i pripremi dokumente za obračun.",
        href: "/situations",
        cta: "Otvori situacije"
      },
      {
        title: "Danas na terenu",
        body: "Pregledaj i unesi radne sate za današnji dan.",
        href: "/work-logs",
        cta: "Radni sati"
      }
    ];
  }

  return [
    {
      title: "Dnevni unos",
      body: "Pregledaj i unesi sate za današnji dan.",
      href: "/work-logs",
      cta: "Unesi sate"
    },
    {
      title: "Troškovi",
      body: "Pregledaj i evidentiraj troškove na projektu.",
      href: "/expenses",
      cta: "Otvori troškove"
    },
    {
      title: "Moji projekti",
      body: "Kad trazis kontekst, koristi projekte i globalnu pretragu umjesto cijelog menija.",
      href: "/projects",
      cta: "Pogledaj projekte"
    }
  ];
}

export function DashboardRoleHub({ role }: { role: string }) {
  const items = roleItems(role);

  return (
      <section className="role-hub-grid" aria-label="Preporučene sljedeće radnje">
      {items.map((item) => (
        <article key={item.title} className="role-hub-card">
          <p className="role-hub-kicker">Sljedeci korak</p>
          <h3 className="role-hub-title">{item.title}</h3>
          <p className="role-hub-body">{item.body}</p>
          <Link href={item.href} className="button secondary mt-3 w-full justify-center sm:w-auto">
            {item.cta}
          </Link>
        </article>
      ))}
    </section>
  );
}
