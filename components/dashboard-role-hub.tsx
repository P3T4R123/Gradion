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
        title: "Continue the project",
        body: "Select a project and immediately see the next unfinished step, documents and finances.",
        href: "/projects",
        cta: "Open projects"
      },
      {
        title: "Progress certificates to process",
        body: "Continue entering derived quantities, close the progress certificate or download documents.",
        href: "/situations",
        cta: "Open progress certificates"
      },
      {
        title: "Invoices and billing",
        body: "Check what is waiting to be sent, what is due and what needs to be marked as paid.",
        href: "/receipts#outgoing",
        cta: "Open invoices"
      }
    ];
  }

  if (role === "voditelj") {
    return [
      {
        title: "Continue the project",
        body: "Start from the project and continue exactly at the step that is not yet completed.",
        href: "/projects",
        cta: "Open projects"
      },
      {
        title: "Progress certificates",
        body: "Enter the current performance, check the balance and prepare the documents for calculation.",
        href: "/situations",
        cta: "Open progress certificates"
      },
      {
        title: "Today on the field",
        body: "View and enter working hours for today.",
        href: "/work-logs",
        cta: "Time logs"
      }
    ];
  }

  return [
    {
      title: "Daily intake",
      body: "Browse and enter hours for today.",
      href: "/work-logs",
      cta: "Enter the hours"
    },
    {
      title: "Expenses",
      body: "View and record costs on the project.",
      href: "/expenses",
      cta: "Open expenses"
    },
    {
      title: "My projects",
      body: "When looking for context, use projects and global search instead of the whole menu.",
      href: "/projects",
      cta: "Pogledaj projekte"
    }
  ];
}

export function DashboardRoleHub({ role }: { role: string }) {
  const items = roleItems(role);

  return (
      <section className="role-hub-grid" aria-label="Recommended next actions">
      {items.map((item) => (
        <article key={item.title} className="role-hub-card">
          <p className="role-hub-kicker">Next step</p>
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
