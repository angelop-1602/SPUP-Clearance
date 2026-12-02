import "server-only";

import { ApiError, requireSameOrigin } from "@/lib/api/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireStaff(allowCoordinator: boolean) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new ApiError(401, "Authentication required");

  const id = data.user.id;
  const adminClient = createSupabaseAdminClient();
  const admin = await adminClient.from("admin_users").select("email").eq("user_id", id).maybeSingle();
  if (admin.error) throw new Error("Administrator role lookup failed");
  if (admin.data) return { uid: id, email: data.user.email ?? admin.data.email };

  if (allowCoordinator) {
    const coordinator = await adminClient.from("coordinator_users").select("email").eq("user_id", id).maybeSingle();
    if (coordinator.error) throw new Error("Coordinator role lookup failed");
    if (coordinator.data) return { uid: id, email: data.user.email ?? coordinator.data.email };
  }

  throw new ApiError(403, "This account is not authorized for this staff area");
}

export async function requireAdmin(request?: Request) {
  if (request) requireSameOrigin(request);
  return requireStaff(false);
}

export async function requireCoordinator() {
  return requireStaff(true);
}
