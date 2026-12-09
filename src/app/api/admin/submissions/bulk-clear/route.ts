import { requireAdmin } from "@/lib/api/admin";
import { ApiError, jsonError, privateJson, readJsonObject } from "@/lib/api/http";
import { parseBulkClearItems, settleBulkClearWrites } from "@/lib/submissions/bulk-clearance";
import { mapSubmissionRow, type SubmissionRow } from "@/lib/submissions/records";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { setUndergradAllParticipantsState } from "@/utils/undergradClearance";

export async function POST(request: Request) {
  try {
    await requireAdmin(request);
    const body = await readJsonObject(request);
    let items: ReturnType<typeof parseBulkClearItems>;
    try {
      items = parseBulkClearItems(body.items);
    } catch {
      throw new ApiError(400, "Invalid bulk clearance batch");
    }
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.from("submissions").select("*")
      .in("id", items.map(({ id }) => id));
    if (error) throw new Error("Bulk clearance lookup failed");
    const records = new Map(((data ?? []) as SubmissionRow[]).map((row) => [row.id, row]));

    const results = await settleBulkClearWrites(items, async (item) => {
      if (request.signal.aborted) throw new Error("Request cancelled");
      const row = records.get(item.id);
      if (!row || row.version !== item.version || row.status !== "Submitted") {
        throw new Error("Submission unavailable or changed");
      }
      const submission = mapSubmissionRow(row);
      let update: { status: "Cleared" | "Submitted"; leader_cleared?: boolean; group_members?: SubmissionRow["group_members"] } = { status: "Cleared" };
      if (submission.level === "undergrad") {
        const next = setUndergradAllParticipantsState(submission, true);
        update = { status: next.status, leader_cleared: next.leaderCleared, group_members: next.groupMembers };
      } else if (submission.level !== "grad") {
        throw new Error("Unknown submission level");
      }
      // Compare-and-set guards against changes after the administrator's confirmation.
      const result = await supabase.from("submissions").update(update)
        .eq("id", item.id).eq("version", item.version).eq("level", row.level)
        .eq("status", "Submitted").select("*").maybeSingle();
      if (result.error || !result.data) throw new Error("Clearance update not confirmed");
      return mapSubmissionRow(result.data as SubmissionRow);
    });
    const cleared = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
    // Do not return database errors, student data in logs, or report uncertain writes as successful.
    return privateJson({ cleared, unconfirmedCount: items.length - cleared.length });
  } catch (error) {
    return jsonError(error, "admin-bulk-clear");
  }
}
