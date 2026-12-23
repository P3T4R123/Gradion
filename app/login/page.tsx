import type { Metadata } from "next";
import { LoginForm } from "@/components/login-form";
import { getPublicAppSettings } from "@/lib/app-settings";

export const metadata: Metadata = {
  title: "Login | Gradion",
  description: "Secure access to the Gradion project management workspace."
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
      ? "Your account has been deactivated. Contact the admin."
      : searchParams?.registered === "1"
        ? "The email has been confirmed. The Gradion administrator needs to activate your access before the first login."
      : undefined;
  return (
    <main className="login-page">
      <LoginForm appName={appName} notice={notice} />
    </main>
  );
}
