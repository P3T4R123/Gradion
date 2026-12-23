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
        <h2 className="section-title text-red-800">Greška modula</h2>
        <p className="section-subtitle text-red-700">
          Dogodila se greška u ovom modulu. Pokušaj ponovno bez gubitka sesije.
        </p>
        <p className="small text-red-700">{error.message || "Neočekivana greška."}</p>
        <button type="button" onClick={reset}>
          Pokušaj ponovno
        </button>
      </article>
    </section>
  );
}
