"use client";

import Link from "next/link";
import {
  createSavedView,
  readSavedViews,
  removeSavedView,
  type SavedView
} from "@/lib/workspace-client-state";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

export function SavedViews({ scope, title = "Spremljeni pogledi" }: { scope: string; title?: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [views, setViews] = useState<SavedView[]>([]);
  const href = useMemo(() => {
    const query = searchParams.toString();
    return query ? `${pathname}?${query}` : pathname;
  }, [pathname, searchParams]);

  useEffect(() => {
    setViews(readSavedViews(scope));
  }, [scope]);

  function handleSave() {
    const label = window.prompt("Naziv spremljenog pogleda", "Moj pogled");
    if (!label) return;
    setViews(createSavedView(scope, label.trim(), href));
  }

  function handleDelete(id: string) {
    setViews(removeSavedView(scope, id));
  }

  return (
    <article className="saved-views-shell">
      <div className="saved-views-header">
        <div>
          <h3 className="section-title">{title}</h3>
          <p className="section-subtitle">Spremi trenutne filtere i vrati im se bez ponovnog podešavanja.</p>
        </div>
        <button type="button" className="button secondary" onClick={handleSave}>
          Spremi trenutni pogled
        </button>
      </div>

      <div className="saved-views-list">
        {views.map((view) => (
          <div key={view.id} className="saved-view-chip">
            <Link href={view.href} className="saved-view-link">
              {view.label}
            </Link>
            <button type="button" className="saved-view-remove" onClick={() => handleDelete(view.id)} aria-label={`Obrisi ${view.label}`}>
              x
            </button>
          </div>
        ))}
        {views.length === 0 ? <p className="small">Jos nema spremljenih pogleda.</p> : null}
      </div>
    </article>
  );
}
