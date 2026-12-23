import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Uvjeti koristenja | Gradion",
  description: "Uvjeti koristenja aplikacije Gradion.",
};

export default function TermsPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-14 text-slate-900">
      <h1 className="text-3xl font-semibold">Uvjeti koristenja</h1>
      <p className="mt-6 leading-7">
        Gradion je alat za upravljanje projektima, troskovima i evidencijama rada. Koristenjem aplikacije prihvacate odgovornost za tocnost podataka koje unosite i za zastitu pristupa vlastitom racunu.
      </p>
      <p className="mt-4 leading-7">
        Aplikaciju je potrebno koristiti u skladu s vazecim propisima. Nije dopusteno pokusavati neovlasteno pristupiti tudim racunima ili podacima.
      </p>
      <p className="mt-4 leading-7">
        Za pitanja o uvjetima koristenja obratite se administratoru ove instalacije Gradiona.
      </p>
      <p className="mt-8 text-sm text-slate-500">Zadnje azuriranje: 18. rujna 2026.</p>
    </main>
  );
}
