import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  featureForPath,
  normalizeFeatureToggles
} from "@/lib/features";
import {
  defaultPermissionsForRole,
  permissionColumnsSql,
  permissionForPath
} from "@/lib/permissions";

const protectedPaths = [
  "/dashboard",
  "/notifications",
  "/search",
  "/projects",
  "/material-prices",
  "/assets",
  "/cost-sheets",
  "/situations",
  "/quick-entry",
  "/change-orders",
  "/alerts",
  "/audit",
  "/ai",
  "/accounting-export",
  "/expenses",
  "/income",
  "/workers",
  "/work-logs",
  "/receipts",
  "/export",
  "/settings"
];

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/billing" || request.nextUrl.pathname.startsWith("/billing/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/receipts";
    return NextResponse.redirect(url);
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers
    }
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({ name, value, ...options });
          response = NextResponse.next({
            request: {
              headers: request.headers
            }
          });
          response.cookies.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({ name, value: "", ...options });
          response = NextResponse.next({
            request: {
              headers: request.headers
            }
          });
          response.cookies.set({ name, value: "", ...options });
        }
      }
    }
  );

  const {
    data: { user }
  } = await supabase.auth.getUser();

  const isProtected = protectedPaths.some((path) =>
    request.nextUrl.pathname.startsWith(path)
  );

  let featureToggles = normalizeFeatureToggles(null);
  if (isProtected) {
    const { data: appSettings } = await supabase
      .from("app_settings")
      .select("feature_toggles")
      .eq("id", true)
      .maybeSingle();
    featureToggles = normalizeFeatureToggles(appSettings?.feature_toggles);
  }

  if (isProtected && !user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  let role = "radnik";
  let isActive = true;

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, is_active")
      .eq("id", user.id)
      .maybeSingle();
    role = profile?.role ?? "radnik";
    isActive = profile?.is_active !== false;
  }

  if (isProtected && user && !isActive) {
    return NextResponse.redirect(new URL("/login?error=inactive", request.url));
  }

  if (isProtected && user) {
    const featureKey = featureForPath(request.nextUrl.pathname);
    if (featureKey && !featureToggles[featureKey]) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }

    if (role !== "admin") {
      const permissionKey = permissionForPath(request.nextUrl.pathname);
      if (permissionKey) {
        if (permissionKey === "settings") {
          return NextResponse.redirect(new URL("/dashboard", request.url));
        }

        const { data: permissionRow } = await supabase
          .from("member_permissions")
          .select(permissionColumnsSql())
          .eq("user_id", user.id)
          .maybeSingle();

        const defaults = defaultPermissionsForRole(role);
        const permissionRowSafe = permissionRow as unknown as Record<string, unknown> | null;
        const rawPermission = permissionRowSafe?.[permissionKey];
        const resolved = typeof rawPermission === "boolean" ? rawPermission : defaults[permissionKey];

        if (!resolved) {
          return NextResponse.redirect(new URL("/dashboard", request.url));
        }
      }
    }
  }

  if (request.nextUrl.pathname === "/login" && user && isActive) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|favicon.png|apple-touch-icon.png|manifest.webmanifest|sw.js|icons).*)"
  ]
};
