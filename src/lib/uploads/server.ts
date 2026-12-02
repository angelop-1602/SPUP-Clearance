import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { ApiError } from "@/lib/api/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { SUBMISSION_FILES_BUCKET } from "@/lib/supabase/constants";
import { getSupabaseAdminEnv } from "@/lib/supabase/server-env";
import { SUBMISSION_UPLOAD_LIMIT_BYTES } from "@/lib/uploads/constants";

const VALIDITY_MS = 2 * 60 * 60 * 1000;

function sign(intent: object, expiry: number) {
  const secret = getSupabaseAdminEnv().supabaseServiceRoleKey;
  return createHmac("sha256", secret)
    .update(JSON.stringify(["clearance-submission-v1", expiry, intent]))
    .digest();
}

export function issueSubmissionReceipt(intent: object, now = Date.now()) {
  const expiry = now + VALIDITY_MS;
  return `${expiry}.${sign(intent, expiry).toString("base64url")}`;
}

export function verifySubmissionReceipt(receipt: unknown, intent: object, now = Date.now()) {
  if (typeof receipt !== "string" || !/^\d{13}\.[\w-]{43}$/.test(receipt)) return false;
  const [expiryText, signature] = receipt.split(".");
  const expiry = Number(expiryText);
  if (expiry <= now || expiry > now + VALIDITY_MS) return false;
  return timingSafeEqual(sign(intent, expiry), Buffer.from(signature, "base64url"));
}

export async function verifyStoredArchive(path: string) {
  const storage = createSupabaseAdminClient().storage.from(SUBMISSION_FILES_BUCKET);
  const { data, error } = await storage.info(path);
  if (error) {
    if ("status" in error && error.status === 404) {
      throw new ApiError(409, "Archive upload is incomplete. Please submit again.");
    }
    throw new Error("Could not inspect submission archive");
  }
  if (!data.size || data.size > SUBMISSION_UPLOAD_LIMIT_BYTES || data.contentType !== "application/zip") {
    throw new ApiError(422, "The uploaded file must be a ZIP within the archive size limit.");
  }

  const signed = await storage.createSignedUrl(path, 60);
  if (signed.error) throw new Error("Could not verify submission archive");
  const response = await fetch(signed.data.signedUrl, {
    headers: { Range: "bytes=0-3" },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok || !response.body) throw new Error("Could not read submission archive");

  const reader = response.body.getReader();
  const magic = new Uint8Array(4);
  let size = 0;
  try {
    while (size < magic.length) {
      const { done, value } = await reader.read();
      if (done) break;
      const prefix = value.subarray(0, magic.length - size);
      magic.set(prefix, size);
      size += prefix.length;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  if (new DataView(magic.buffer).getUint32(0, true) !== 0x04034b50) {
    throw new ApiError(422, "The uploaded ZIP format is invalid.");
  }
}
