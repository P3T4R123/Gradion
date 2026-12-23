import { redirect } from "next/navigation";
import {
  defaultPermissionsForRole,
  mergePermissionsForRole,
  permissionColumnsSql,
  type PermissionKey
} from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function getCurrentUser() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  return user;
}

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  const supabase = await createClient();
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (!error && profile?.is_active === false) {
    redirect("/login?error=inactive");
  }

  return user;
}

export async function getCurrentRole() {
  const user = await requireUser();
  const supabase = await createClient();

  const { data } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  return data?.role ?? "radnik";
}

export async function requireAdmin() {
  const role = await getCurrentRole();
  if (role !== "admin" && role !== "voditelj") {
    redirect("/dashboard");
  }
}

export async function requireStrictAdmin() {
  const role = await getCurrentRole();
  if (role !== "admin") {
    redirect("/dashboard");
  }
}

export async function getCurrentPermissions() {
  const user = await requireUser();
  const role = await getCurrentRole();
  if (role === "admin") {
    return defaultPermissionsForRole("admin");
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("member_permissions")
    .select(permissionColumnsSql())
    .eq("user_id", user.id)
    .maybeSingle();

  return mergePermissionsForRole(role, data as Partial<Record<PermissionKey, boolean>> | null);
}
