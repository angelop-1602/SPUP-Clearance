import "server-only";

import { ApiError, requireSameOrigin } from "@/lib/api/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { verifiedStaffIdentity, type StaffVerification } from "@/lib/api/verified-staff-identity";

async function requireStaff(allowCoordinator: boolean, mode: StaffVerification = "live") {
  const supabase = await createSupabaseServerClient();
  const identity = await verifiedStaffIdentity(supabase.auth, mode);
  if (!identity) throw new ApiError(401, "Authentication required");

  const id = identity.id;
  const adminClient = createSupabaseAdminClient();
  const admin = await adminClient.from("admin_users").select("email").eq("user_id", id).maybeSingle();
  if (admin.error) throw new Error("Administrator role lookup failed");
  if (admin.data) return { uid: id, email: identity.email ?? admin.data.email };

  if (allowCoordinator) {
    const coordinator = await adminClient.from("coordinator_users").select("email").eq("user_id", id).maybeSingle();
    if (coordinator.error) throw new Error("Coordinator role lookup failed");
    if (coordinator.data) return { uid: id, email: identity.email ?? coordinator.data.email };
  }

  throw new ApiError(403, "This account is not authorized for this staff area");
}

export async function requireAdmin(request?: Request) {
  if (request) requireSameOrigin(request);
  return requireStaff(false);
}

// Only call from the explicitly read-only dashboard endpoints. Role lookup
// remains live on every request, even when JWT verification is local.
export async function requireAdminRead(request?: Request) {
  if (request) requireSameOrigin(request);
  return requireStaff(false, "claims");
}

export async function requireCoordinator() {
  return requireStaff(true);
}
