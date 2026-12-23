import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privatnost | Gradion",
  description: "Pravila privatnosti aplikacije Gradion.",
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-14 text-slate-900">
      <h1 className="text-3xl font-semibold">Pravila privatnosti</h1>
      <p className="mt-6 leading-7">
        Gradion koristi podatke koje unesete za prijavu i rad u aplikaciji, ukljucujuci upravljanje projektima, troskovima i evidencijama rada.
      </p>
      <p className="mt-4 leading-7">
        Pri prijavi putem Googlea koristimo samo osnovne podatke identiteta: ime, adresu e-poste i jedinstveni identifikator racuna. Te podatke ne prodajemo niti koristimo za oglasavanje.
      </p>
      <p className="mt-4 leading-7">
        Za zahtjev za pristup, ispravak ili brisanje podataka obratite se administratoru ove instalacije Gradiona.
      </p>
      <p className="mt-8 text-sm text-slate-500">Zadnje azuriranje: 18. rujna 2026.</p>
    </main>
  );
}
