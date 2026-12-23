import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Offline"
};

export default function OfflinePage() {
  return (
    <main className="container">
      <section className="card mx-auto mt-8 max-w-lg space-y-3 text-center">
        <h1 className="page-title">Niste spojeni na internet</h1>
        <p className="small">
          Provjerite mrezu i pokusajte ponovno. Ako je aplikacija vec ucitana, neke
          stranice mogu raditi i offline.
        </p>
        <div className="row justify-center pt-2">
          <Link href="/" className="button">
            Pokusaj ponovno
          </Link>
        </div>
      </section>
    </main>
  );
}
