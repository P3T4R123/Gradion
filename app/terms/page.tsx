import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of use | Gradion",
  description: "Gradion Terms of Use.",
};

export default function TermsPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-14 text-slate-900">
      <h1 className="text-3xl font-semibold">Terms of use</h1>
      <p className="mt-6 leading-7">Gradion is a tool for managing projects, costs and work records. By using the application, you accept responsibility for the accuracy of the data you enter and for the protection of access to your own account.
      </p>
      <p className="mt-4 leading-7">The application must be used in accordance with the applicable regulations. Attempting to gain unauthorized access to other people&apos;s accounts or data is not allowed.
      </p>
      <p className="mt-4 leading-7">For questions about the terms of use, please contact the administrator of this installation of Gradion.
      </p>
      <p className="mt-8 text-sm text-slate-500">Last updated 18 September 2026.</p>
    </main>
  );
}
