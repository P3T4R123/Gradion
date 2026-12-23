import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies, headers } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();
  const requestHeaders = await headers();
  const authorization = requestHeaders.get("authorization");

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: authorization
        ? { headers: { Authorization: authorization } }
        : undefined,
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          try {
            cookieStore.set({ name, value, ...options });
          } catch {
            // no-op in Server Components where cookies can be read-only
          }
        },
        remove(name: string, options: CookieOptions) {
          try {
            cookieStore.set({ name, value: "", ...options });
          } catch {
            // no-op in Server Components where cookies can be read-only
          }
        }
      }
    }
  );
}

export async function getRequestUser(supabase: Awaited<ReturnType<typeof createClient>>) {
  const authorization = (await headers()).get("authorization");
  const match = authorization?.match(/^Bearer\s+(.+)$/i);
  const accessToken = match?.[1]?.trim();
  const result = accessToken
    ? await supabase.auth.getUser(accessToken)
    : await supabase.auth.getUser();

  if (result.error) {
    console.warn("[supabase/auth] request user validation failed", {
      hasBearerToken: Boolean(accessToken),
      errorCode: result.error.code ?? null,
      status: result.error.status ?? null
    });
  }

  return result;
}
