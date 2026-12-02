import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requireAdmin, requireCoordinator } from "@/lib/api/admin";
import { ApiError } from "@/lib/api/http";
import { resolveStaffDestination, STAFF_DESTINATION_COOKIE, STAFF_DESTINATIONS } from "@/lib/staff-sign-in";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const incoming = new URL(request.url);
  const cookieStore = await cookies();
  const requestedArea = cookieStore.get(STAFF_DESTINATION_COOKIE)?.value;
  const area = resolveStaffDestination(requestedArea ?? null);
  const target = new URL(STAFF_DESTINATIONS[area], process.env.APP_ORIGIN ?? incoming.origin);
  const code = incoming.searchParams.get("code");

  try {
    if (!code || incoming.searchParams.has("error")) {
      target.searchParams.set("sign_in", "failed");
    } else {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        target.searchParams.set("sign_in", "failed");
      } else {
        if (requestedArea === area && data.session?.provider_token &&
            data.user?.email?.toLowerCase() === "cprint@spup.edu.ph") {
          const { error: provisioningError } = await createSupabaseAdminClient()
            .rpc("provision_cprint_azure_admin", { target_user_id: data.user.id });
          if (provisioningError) throw new Error("Administrator provisioning failed");
        }

        if (area === "coordinator") await requireCoordinator();
        else await requireAdmin();
      }
    }
  } catch (error) {
    target.searchParams.set("sign_in", error instanceof ApiError && error.status === 403 ? "denied" : "failed");
  }

  const response = NextResponse.redirect(target, 303);
  response.cookies.set(STAFF_DESTINATION_COOKIE, "", { path: "/auth/callback", maxAge: 0 });
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
