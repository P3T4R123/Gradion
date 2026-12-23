"use client";

import Image from "next/image";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function LoginForm({
  appName,
  notice
}: {
  appName: string;
  notice?: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [registrationNotice, setRegistrationNotice] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");

    const supabase = createClient();

    if (registering) {
      const passwordConfirmation = String(formData.get("passwordConfirmation") ?? "");
      if (password.length < 8) {
        setError("Password must have at least 8 characters.");
        setLoading(false);
        return;
      }
      if (password !== passwordConfirmation) {
        setError("Passwords do not match.");
        setLoading(false);
        return;
      }

      const { error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/confirm?next=/login?registered=1`
        }
      });
      setLoading(false);
      if (signUpError) {
        setError(signUpError.message);
        return;
      }
      setRegistrationNotice("Registration has been received. Confirm the email, and the Gradion administrator will then activate access.");
      return;
    }

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    setLoading(false);

    if (signInError) {
      setError(signInError.message);
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  async function onGoogleSignIn() {
    setLoading(true);
    setError(null);
    const { error: signInError } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` }
    });
    if (signInError) {
      setError(signInError.message);
      setLoading(false);
    }
  }

  return (
    <section className="login-shell" aria-labelledby="login-title">
      <aside className="login-brand-panel" aria-label="Gradion">
        <div className="login-blueprint login-blueprint-top" />
        <div className="login-brand-content">
          <div className="login-brand-lockup">
            <Image src="/brand/gradion-symbol.png" alt="" width={54} height={54} priority /><span className="login-brand-name">Gradion</span>
          </div>
          <p className="login-brand-statement">Run your construction projects in one place.</p>
          <p className="login-brand-workspace">Workspace: {appName}</p>
        </div>
        <div className="login-blueprint login-blueprint-bottom" />
      </aside>

      <form onSubmit={onSubmit} className="login-form">
        <div className="login-mobile-brand">
          <Image src="/brand/gradion-symbol.png" alt="" width={54} height={54} priority /><span className="login-brand-name">Gradion</span>
        </div>
        <header className="login-heading">
          <h1 id="login-title">{registering ? "Request access" : "Welcome back"}</h1>
          <p>{registering ? `Open access to the ${appName} workspace.` : "Sign in to your workspace."}</p>
        </header>

      <label className="field">
        <span>Email</span>
        <input name="email" type="email" required />
      </label>

      <label className="field">
        <span>Password</span>
        <div className="relative">
          <input name="password" type={showPassword ? "text" : "password"} required className="pr-20" />
          <button type="button" onClick={() => setShowPassword((visible) => !visible)} className="login-password-toggle" aria-label={showPassword ? "Hide password" : "Show password"}>
            <EyeIcon closed={showPassword} />
          </button>
        </div>
      </label>

      {registering ? (
        <label className="field">
          <span>Repeat password</span>
          <input name="passwordConfirmation" type={showPassword ? "text" : "password"} required minLength={8} />
        </label>
      ) : null}

      {error ? <p className="danger small">{error}</p> : null}
      {notice ? <p className="small text-amber-700">{notice}</p> : null}
      {registrationNotice ? <p className="small text-emerald-700">{registrationNotice}</p> : null}

      <button type="submit" disabled={loading} className="login-primary-action">
        {loading ? "Processing..." : registering ? "Request access" : "Sign in"}
      </button>
      {!registering && process.env.NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN === "true" ? (
        <button type="button" onClick={onGoogleSignIn} disabled={loading} className="login-google-action">
          <GoogleIcon />Continue with Google
        </button>
      ) : null}
      {process.env.NEXT_PUBLIC_ENABLE_SIGNUP === "true" ? (      <button type="button" onClick={() => { setRegistering((value) => !value); setError(null); setRegistrationNotice(null); }} disabled={loading} className="login-switch-action">
        {registering ? "I already have an account" : "Sign up"}
      </button>) : null}
      <footer className="login-footer">
        <span><LockIcon />Secure access for your team.</span>
        <span className="login-footer-links"><Link href="/privacy">Privacy</Link><Link href="/terms">Conditions</Link></span>
      </footer>
      </form>
    </section>
  );
}

function EyeIcon({ closed }: { closed: boolean }) {
  return closed ? (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10.8 10.8 0 0 1 12 5c5.1 0 8.6 4.2 9.6 6.1a1.9 1.9 0 0 1 0 1.8 14.8 14.8 0 0 1-3 3.7M6.2 6.2A14.6 14.6 0 0 0 2.4 11a1.9 1.9 0 0 0 0 1.8C3.4 14.8 6.9 19 12 19c.8 0 1.6-.1 2.3-.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.4 11.1a1.9 1.9 0 0 0 0 1.8C3.4 14.8 6.9 19 12 19s8.6-4.2 9.6-6.1a1.9 1.9 0 0 0 0-1.8C20.6 9.2 17.1 5 12 5S3.4 9.2 2.4 11.1Z" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8"/></svg>
  );
}

function GoogleIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.8 3-4.3 3-7.3Z"/><path fill="#34A853" d="M12 22c2.7 0 5-0.9 6.7-2.5l-3.2-2.5c-.9.6-2 1-3.5 1-2.7 0-5-1.8-5.8-4.3H3v2.6A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.2 13.7a6 6 0 0 1 0-3.7V7.4H3A10 10 0 0 0 3 16.3l3.2-2.6Z"/><path fill="#EA4335" d="M12 6c1.6 0 3 .5 4.1 1.6L19.2 4.5A10 10 0 0 0 3 7.4L6.2 10C7 7.8 9.3 6 12 6Z"/></svg>;
}

function LockIcon() {
  return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.8"/><path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>;
}
