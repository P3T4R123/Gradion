"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Tab = {
  href: string;
  label: string;
};

export function SectionTabs({ items }: { items: Tab[] }) {
  const pathname = usePathname();

  if (items.length === 0) return null;

  return (
    <nav className="section-tabs" aria-label="Sekcije stranice">
      {items.map((item) => {
        const active = item.href.startsWith("#")
          ? false
          : pathname === item.href || pathname.startsWith(`${item.href}/`);

        return item.href.startsWith("#") ? (
          <a key={item.href} href={item.href} className="section-tab">
            {item.label}
          </a>
        ) : (
          <Link
            key={item.href}
            href={item.href}
            className={`section-tab ${active ? "section-tab-active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
