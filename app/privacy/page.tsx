import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy | Gradion",
  description: "Privacy policy for Gradion.",
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-14 text-slate-900">
      <h1 className="text-3xl font-semibold">Privacy policy</h1>
      <p className="mt-6 leading-7">Gradion uses the data you enter to log in and work in the application, including managing projects, costs and work records.
      </p>
      <p className="mt-4 leading-7">When logging in via Google, we use only basic identity data: name, e-mail address and unique account identifier. We do not sell or use this data for advertising.
      </p>
      <p className="mt-4 leading-7">To request access, correction or deletion of data, contact the administrator of this Gradion installation.
      </p>
      <p className="mt-8 text-sm text-slate-500">Last updated 18 September 2026.</p>
    </main>
  );
}
