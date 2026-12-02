import "server-only";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { ApiError } from "@/lib/api/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseAdminEnv } from "@/lib/supabase/server-env";

export async function limitPublicRequest(
  request: Request,
  scope: "upload" | "submission" | "tracking",
  perClient: number,
  shared: number,
) {
  const header = process.env.TRUSTED_CLIENT_IP_HEADER;
  const address = header ? request.headers.get(header)?.trim() : undefined;
  const client = address && isIP(address)
    ? createHmac("sha256", getSupabaseAdminEnv().supabaseServiceRoleKey).update(address).digest("hex")
    : null;

  const { data, error } = await createSupabaseAdminClient().rpc("consume_clearance_rate_limit", {
    scope,
    client_key: client,
    client_limit: perClient,
    global_limit: shared,
  });
  if (error) throw new Error("Rate-limit check failed");
  if (data !== true) throw new ApiError(429, "Too many requests. Please try again in a minute.");
}
