"use client";

import { useCallback, useRef, useState } from "react";
import { useDialogAccessibility } from "@/components/use-dialog-accessibility";

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className}>
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

export function QuickAddPanel({
  title,
  defaultOpen = false,
  children
}: {
  title: string;
  /** Kept for backward-compatible callers; explanatory copy is intentionally not rendered. */
  subtitle?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDialogAccessibility({
    open,
    onClose: close,
    dialogRef,
    restoreFocusRef: triggerRef,
  });

  return (
    <>
      <section className={`quick-add-panel ${open ? "is-open" : ""}`}>
        <div className="quick-add-header row-between">
          <div>
            <h3 className="section-title">{title}</h3>
          </div>
          <button
            ref={triggerRef}
            type="button"
            className="quick-add-cta"
            onClick={() => setOpen(true)}
          >
            <span className="inline-flex items-center gap-2">
              <PlusIcon className="h-4 w-4" />
              <span>{title}</span>
              <ChevronIcon className="h-4 w-4" />
            </span>
          </button>
        </div>
      </section>

      {open ? (
        <div className="app-modal" role="dialog" aria-modal="true" aria-label={title}>
          <button
            type="button"
            className="app-modal-backdrop"
            aria-label={`Zatvori ${title.toLowerCase()}`}
            onClick={() => setOpen(false)}
          />
          <div
            ref={dialogRef}
            className="app-modal-dialog quick-add-dialog"
            tabIndex={-1}
          >
            <button
              type="button"
              className="app-modal-close quick-add-modal-close"
              onClick={close}
              aria-label={`Zatvori ${title.toLowerCase()}`}
            >
              <CloseIcon className="h-5 w-5" />
            </button>

            <div className="app-modal-header quick-add-modal-header">
              <div>
                <h3 className="app-modal-title">{title}</h3>
              </div>
            </div>

            <div className="app-modal-body quick-add-modal-body">{children}</div>
          </div>
        </div>
      ) : null}
    </>
  );
}
