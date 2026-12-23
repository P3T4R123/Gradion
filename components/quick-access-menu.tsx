"use client";

import Link from "next/link";
import { readRecentWorkspaceItems, type RecentWorkspaceItem } from "@/lib/workspace-client-state";
import { useEffect, useRef, useState } from "react";

type FavoriteProject = {
  id: string;
  name: string;
  client: string | null;
  href: string;
};

function SparkIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
      <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
    </svg>
  );
}

export function QuickAccessMenu() {
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<RecentWorkspaceItem[]>([]);
  const [favorites, setFavorites] = useState<FavoriteProject[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setRecent(readRecentWorkspaceItems());

    let active = true;
    fetch("/api/workspace/quick-access", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!active) return;
        setFavorites(Array.isArray(payload?.favoriteProjects) ? payload.favoriteProjects : []);
      })
      .catch(() => {
        if (!active) return;
        setFavorites([]);
      });

    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className="secondary inline-flex items-center gap-2"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
      >
        <SparkIcon className="h-4 w-4" />
        <span className="hidden xl:inline">Brzi pristup</span>
      </button>

      {open ? (
        <div className="quick-access-menu" role="group" aria-label="Brzi pristup">
          <div className="quick-access-section">
            <div className="quick-access-header">
              <p className="quick-access-title">Nedavno otvoreno</p>
              <button type="button" className="secondary !px-2 !py-1 text-xs" onClick={() => setOpen(false)}>
                Zatvori
              </button>
            </div>
            <div className="quick-access-list">
              {recent.map((item) => (
                <Link key={item.href} href={item.href} className="quick-access-item" onClick={() => setOpen(false)}>
                  <span className="quick-access-item-label">{item.label}</span>
                  <span className="quick-access-item-subtitle">{item.subtitle ?? "Workspace"}</span>
                </Link>
              ))}
              {recent.length === 0 ? <p className="small">Jos nema nedavno otvorenih stranica.</p> : null}
            </div>
          </div>

          <div className="quick-access-divider" />

          <div className="quick-access-section">
            <p className="quick-access-title">Favoriti</p>
            <div className="quick-access-list">
              {favorites.map((item) => (
                <Link key={item.id} href={item.href} className="quick-access-item" onClick={() => setOpen(false)}>
                  <span className="quick-access-item-label">{item.name}</span>
                  <span className="quick-access-item-subtitle">{item.client ?? "Projekt"}</span>
                </Link>
              ))}
              {favorites.length === 0 ? <p className="small">Dodaj projekt u favorite da se pojavi ovdje.</p> : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
