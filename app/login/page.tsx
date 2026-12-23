import type { Metadata } from "next";
import { LoginForm } from "@/components/login-form";
import { getPublicAppSettings } from "@/lib/app-settings";

export const metadata: Metadata = {
  title: "Prijava | Gradion",
  description: "Siguran pristup Gradion radnom prostoru za upravljanje projektima."
};

export default async function LoginPage(
  props: {
    searchParams?: Promise<{ error?: string; registered?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const settings = await getPublicAppSettings();
  const appName = settings.app_name;
  const errorCode = String(searchParams?.error ?? "").trim();
  const notice =
    errorCode === "inactive"
      ? "Tvoj korisnički račun je deaktiviran. Kontaktiraj admina."
      : searchParams?.registered === "1"
        ? "Email je potvrden. Administrator Gradiona treba aktivirati tvoj pristup prije prve prijave."
      : undefined;
  return (
    <main className="login-page">
      <LoginForm appName={appName} notice={notice} />
    </main>
  );
}
