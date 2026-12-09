import { requireAdmin } from "@/lib/api/admin";
import { ApiError, jsonError, privateJson, readJsonObject } from "@/lib/api/http";
import { mapSubmissionRow, type SubmissionRow } from "@/lib/submissions/records";
import { isSyncSubmissionId, MAX_CHANGED_SUBMISSIONS } from "@/lib/submissions/realtime-sync";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  try {
    await requireAdmin(request);
    const body = await readJsonObject(request);
    const ids = body.ids;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_CHANGED_SUBMISSIONS ||
        !ids.every(isSyncSubmissionId)) {
      throw new ApiError(400, "Invalid submission ID batch");
    }
    const { data, error } = await createSupabaseAdminClient().from("submissions")
      .select("*").in("id", [...new Set<string>(ids)]);
    if (error) throw new Error("Submission refresh failed");
    return privateJson({ submissions: ((data ?? []) as SubmissionRow[]).map(mapSubmissionRow) });
  } catch (error) {
    return jsonError(error, "admin-changes");
  }
}
