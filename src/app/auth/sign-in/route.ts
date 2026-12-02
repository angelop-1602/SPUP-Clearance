import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { jsonError, requireSameOrigin } from "@/lib/api/http";
import { resolveStaffDestination, STAFF_DESTINATION_COOKIE, STAFF_DESTINATIONS } from "@/lib/staff-sign-in";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
  } catch (error) {
    return jsonError(error, "microsoft-sign-in");
  }

  const incoming = new URL(request.url);
  const area = resolveStaffDestination(incoming.searchParams.get("area"));
  const origin = process.env.APP_ORIGIN ?? incoming.origin;
  let destination = new URL(STAFF_DESTINATIONS[area], origin);

  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "azure",
      options: {
        scopes: "email",
        redirectTo: new URL("/auth/callback", origin).href,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error || !data.url) throw new Error("Microsoft sign-in could not start");

    (await cookies()).set(STAFF_DESTINATION_COOKIE, area, {
      httpOnly: true,
      sameSite: "lax",
      secure: destination.protocol === "https:",
      path: "/auth/callback",
      maxAge: 600,
    });
    destination = new URL(data.url);
  } catch {
    destination.searchParams.set("sign_in", "failed");
  }

  const response = NextResponse.redirect(destination, 303);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
