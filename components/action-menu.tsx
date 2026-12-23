"use client";

import { useEffect, useRef, useState } from "react";

export type ActionMenuItem = {
  label: string;
  description?: string;
  href: string;
  newTab?: boolean;
};

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={className}
      aria-hidden="true"
    >
      <path d="m7 10 5 5 5-5" />
    </svg>
  );
}

export function ActionMenu({
  label,
  items,
  secondary = false,
}: {
  label: string;
  items: ActionMenuItem[];
  secondary?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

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
    <div ref={rootRef} className="action-menu-root">
      <button
        type="button"
        className={secondary ? "secondary" : ""}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span className="inline-flex items-center gap-2">
          {label}
          <ChevronIcon className="h-4 w-4" />
        </span>
      </button>
      {open ? (
        <div className="action-menu-popover" role="group" aria-label={label}>
          {items.map((item) => (
            <a
              key={item.href}
              href={item.href}
              target={item.newTab ? "_blank" : undefined}
              rel={item.newTab ? "noreferrer" : undefined}
              className="action-menu-item"
              onClick={() => setOpen(false)}
            >
              <span className="action-menu-item-label">{item.label}</span>
              {item.description ? (
                <span className="action-menu-item-description">
                  {item.description}
                </span>
              ) : null}
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}
