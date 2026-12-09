import type { SubmissionRow } from "@/lib/submissions/records";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";

const RPC_PAGE_SIZE = 500;
export type SnapshotCursor = Pick<SubmissionRow, "submitted_at" | "id">;

// Preserve the exact database timestamp (including fractional seconds).
export function snapshotPage<T extends SnapshotCursor>(rows: T[], limit: number, cursor?: SnapshotCursor) {
  if (rows.length > limit) throw new Error("Unexpected snapshot page size");
  const next = rows[rows.length - 1];
  if (next && cursor && next.id === cursor.id && next.submitted_at === cursor.submitted_at) {
    throw new Error("Submission snapshot cursor did not advance");
  }
  return { rows, next, done: rows.length < limit };
}

// Both full-list transports use the same cursor and page-size contract.
export async function fetchSnapshotPage(
  supabase: ReturnType<typeof createSupabaseAdminClient>, signal: AbortSignal,
  cursor?: SnapshotCursor, initialLimit?: number,
) {
  signal.throwIfAborted();
  const limit = !cursor ? initialLimit : undefined;
  const result = limit !== undefined
    ? await supabase.from("submissions").select("*")
      .order("submitted_at", { ascending: false }).order("id", { ascending: false })
      .limit(limit).abortSignal(signal)
    : await supabase.rpc("list_clearance_submissions", cursor
      ? { before_time: cursor.submitted_at, before_id: cursor.id } : {}).abortSignal(signal);
  signal.throwIfAborted();
  if (result.error) throw new Error("Submission snapshot query failed");
  return snapshotPage((result.data ?? []) as SubmissionRow[], limit ?? RPC_PAGE_SIZE, cursor);
}
