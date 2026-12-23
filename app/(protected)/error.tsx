"use client";

export default function ProtectedError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="space-y-4">
      <article className="card border-red-200 bg-red-50">
        <h2 className="section-title text-red-800">Module error</h2>
        <p className="section-subtitle text-red-700">An error occurred in this module. Try again without losing your session.
        </p>
        <p className="small text-red-700">{error.message || "Unexpected error."}</p>
        <button type="button" onClick={reset}>Try again
        </button>
      </article>
    </section>
  );
}
