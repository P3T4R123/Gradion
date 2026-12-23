"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type NotificationRow = {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  link: string | null;
  created_at: string;
};

function BellIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path d="M6 9a6 6 0 1 1 12 0v5l2 2H4l2-2V9z" />
      <path d="M10 18a2 2 0 0 0 4 0" />
    </svg>
  );
}

export function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);

  async function refresh() {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok) return;
      const payload = (await response.json()) as {
        unread?: number;
        notifications?: NotificationRow[];
      };
      setUnread(Number(payload.unread ?? 0));
      setItems(
        Array.isArray(payload.notifications)
          ? payload.notifications.slice(0, 8)
          : [],
      );
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 15_000);
    return () => window.clearInterval(timer);
  }, []);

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

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    refresh();
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className="secondary !px-2.5 !py-2"
        onClick={() => setOpen((v) => !v)}
        aria-label={unread > 0 ? `Notifikacije, ${unread} nepročitanih` : "Notifikacije"}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <span className="relative inline-flex">
          <BellIcon className="h-4 w-4" />
          {unread > 0 ? (
            <span className="absolute -right-2 -top-2 inline-flex min-w-5 items-center justify-center rounded-full border border-white/10 bg-[rgba(33,78,170,0.9)] px-1 text-[10px] font-semibold text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          ) : null}
        </span>
      </button>

      {open ? (
        <div
          className="fixed left-2 right-2 top-14 z-40 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-xl backdrop-blur sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[360px] sm:max-w-[88vw]"
          role="dialog"
          aria-label="Centar notifikacija"
        >
          <div className="row-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Notifikacije i aktivnosti
            </h3>
            <div className="row">
              <button
                type="button"
                className="secondary !px-2 !py-1 text-xs"
                onClick={markAllRead}
              >
                Sve pročitano
              </button>
              <Link
                href="/notifications"
                className="button secondary !px-2 !py-1 text-xs"
                onClick={() => setOpen(false)}
              >
                Otvori inbox
              </Link>
            </div>
          </div>

          <div className="mt-2 max-h-80 space-y-2 overflow-y-auto">
            {items.map((item) => (
              <article
                key={item.id}
                className={`rounded-xl border p-3 ${
                  item.is_read
                    ? "border-slate-200 bg-white/80"
                    : "border-accent-200 bg-accent-50/40"
                }`}
              >
                <p className="text-sm font-semibold text-slate-900">
                  {item.title}
                </p>
                <p className="text-xs text-slate-600">{item.message}</p>
                <time dateTime={item.created_at} className="mt-1 block text-[11px] text-slate-500">
                  {new Intl.DateTimeFormat("hr-HR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Zagreb" }).format(new Date(item.created_at))}
                </time>
                {item.link ? (
                  <a
                    href={item.link}
                    className="mt-1 inline-flex text-xs font-semibold"
                  >
                    Otvori
                  </a>
                ) : null}
              </article>
            ))}
            {items.length === 0 ? (
              <p className="small">Nema novih obavijesti.</p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
