import { NextRequest, NextResponse } from "next/server";
import { createClient, getRequestUser } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get("path");
  if (!path) return new NextResponse(null, { status: 400 });

  const supabase = await createClient();
  const { data: { user } } = await getRequestUser(supabase);
  if (!user) return new NextResponse(null, { status: 401 });

  const { data, error } = await supabase.storage.from("receipts").createSignedUrl(path, 60);
  if (error || !data) return new NextResponse(null, { status: 404 });

  return NextResponse.redirect(data.signedUrl, {
    headers: { "Cache-Control": "private, no-store" }
  });
}
