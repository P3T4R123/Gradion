"use client";

import { type FormEvent, type ReactNode, useState } from "react";

export function WorkLogForm({ action, className, resetOnSuccess = false, children }: {
  action: (data: FormData) => Promise<void>; className?: string;
  resetOnSuccess?: boolean; children: ReactNode;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setError(null);
    try {
      await action(data);
      if (resetOnSuccess) form.reset();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unos nije spremljen. Pokušaj ponovno.");
    } finally { setPending(false); }
  }

  return <form onSubmit={submit} className={className} aria-busy={pending}>
    <fieldset disabled={pending} className="contents">{children}</fieldset>
    {pending ? <p role="status" className="small">Spremanje…</p> : null}
    {error ? <p role="alert" className="field-inline-error">{error}</p> : null}
  </form>;
}
