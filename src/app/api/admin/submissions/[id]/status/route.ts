import { requireAdmin } from "@/lib/api/admin";
import { ApiError, jsonError, privateJson, readJsonObject } from "@/lib/api/http";
import { mapSubmissionRow, type SubmissionRow } from "@/lib/submissions/records";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    const { status } = await readJsonObject(request);
    if (status !== "Submitted" && status !== "Cleared") throw new ApiError(400, "Invalid status");

    const { data, error } = await createSupabaseAdminClient().from("submissions")
      .update({ status }).eq("id", id).eq("level", "grad").select("*").maybeSingle();
    if (error) throw new Error("Status update failed");
    if (!data) throw new ApiError(409, "Graduate submission unavailable. Use participant clearance for undergraduate submissions.");
    return privateJson({ submission: mapSubmissionRow(data as SubmissionRow) });
  } catch (error) {
    return jsonError(error, "admin-status");
  }
}
