// Keep the verification choice server-controlled, never a request parameter.
export type StaffVerification = "claims" | "live";
type AuthVerifier = {
  getClaims(): Promise<{ data: { claims?: unknown } | null; error: unknown }>;
  getUser(): Promise<{ data: { user?: unknown } | null; error: unknown }>;
};

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

export async function verifiedStaffIdentity(auth: AuthVerifier, mode: StaffVerification) {
  let id: unknown;
  let email: unknown;
  if (mode === "claims") {
    // The SDK verifies signature and expiry, including its Auth-server fallback
    // for symmetric signing keys. Never decode or trust an unverified cookie.
    const { data, error } = await auth.getClaims();
    const claims = record(data?.claims);
    if (error || !claims || claims.role !== "authenticated" || claims.is_anonymous === true) return null;
    id = claims.sub;
    email = claims.email;
  } else {
    const { data, error } = await auth.getUser();
    const user = record(data?.user);
    if (error || !user) return null;
    id = user.id;
    email = user.email;
  }
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  return { id, email: typeof email === "string" ? email : undefined };
}
