import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type FavoriteProjectRow = {
  project_id: string;
  projects:
    | {
        id?: string;
        name?: string;
        client?: string | null;
      }
    | Array<{
        id?: string;
        name?: string;
        client?: string | null;
      }>
    | null;
};

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data } = await supabase
    .from("project_favorites")
    .select("project_id, projects(id, name, client)")
    .eq("user_id", user.id)
    .limit(8);

  const favoriteProjects = ((data ?? []) as FavoriteProjectRow[])
    .map((row) => {
      const project = Array.isArray(row.projects) ? row.projects[0] ?? null : row.projects;
      if (!project?.id || !project?.name) return null;
      return {
        id: project.id,
        name: project.name,
        client: project.client ?? null,
        href: `/projects/${project.id}/overview`
      };
    })
    .filter(Boolean);

  return NextResponse.json({ favoriteProjects });
}
