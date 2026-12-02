import { requireAdmin } from "@/lib/api/admin";
import { ApiError, jsonError, privateJson, readJsonObject } from "@/lib/api/http";
import { mapSubmissionRow, type SubmissionRow } from "@/lib/submissions/records";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isParticipantKey, setUndergradAllParticipantsState, updateUndergradParticipantState } from "@/utils/undergradClearance";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    const { all, participantKey, isCleared, version } = await readJsonObject(request);
    if (typeof isCleared !== "boolean" || (all !== true && !isParticipantKey(participantKey))) {
      throw new ApiError(400, "Invalid participant clearance request");
    }

    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.from("submissions").select("*").eq("id", id).maybeSingle();
    if (error) throw new Error("Submission lookup failed");
    if (!data) throw new ApiError(404, "Submission not found");

    const row = data as SubmissionRow;
    const submission = mapSubmissionRow(row);
    if (submission.level !== "undergrad") throw new ApiError(400, "Participant clearance requires an undergraduate submission");
    if (all !== true && version !== row.version) {
      throw new ApiError(409, "This submission changed. Refresh before changing participant clearance.");
    }
    if (all !== true && isParticipantKey(participantKey) && participantKey !== "leader" &&
        Number(participantKey.slice(7)) >= (submission.groupMembers?.length ?? 0)) {
      throw new ApiError(400, "Participant not found");
    }

    const next = all === true ? setUndergradAllParticipantsState(submission, isCleared)
      : updateUndergradParticipantState(submission, isParticipantKey(participantKey) ? participantKey : "leader", isCleared);

    const updated = await supabase.from("submissions").update({
      leader_cleared: next.leaderCleared,
      group_members: next.groupMembers,
      status: next.status,
    }).eq("id", id).eq("version", row.version).select("*").maybeSingle();
    if (updated.error) throw new Error("Clearance update failed");
    if (!updated.data) throw new ApiError(409, "This submission changed. Refresh before changing participant clearance.");
    return privateJson({ submission: mapSubmissionRow(updated.data as SubmissionRow) });
  } catch (error) {
    return jsonError(error, "admin-participants");
  }
}
