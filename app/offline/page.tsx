import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Offline"
};

export default function OfflinePage() {
  return (
    <main className="container">
      <section className="card mx-auto mt-8 max-w-lg space-y-3 text-center">
        <h1 className="page-title">You are offline</h1>
        <p className="small">Check the network and try again. If the application is already loaded, some
          pages can also work offline.
        </p>
        <div className="row justify-center pt-2">
          <Link href="/" className="button">Try again
          </Link>
        </div>
      </section>
    </main>
  );
}
