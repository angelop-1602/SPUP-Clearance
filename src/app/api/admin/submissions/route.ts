import { requireAdmin } from "@/lib/api/admin";
import { jsonError, privateJson } from "@/lib/api/http";
import { mapSubmissionRow, type SubmissionRow } from "@/lib/submissions/records";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { fetchSnapshotPage, type SnapshotCursor } from "@/lib/submissions/snapshot-page";

export async function GET(request: Request) {
  try {
    await requireAdmin();

    const supabase = createSupabaseAdminClient();
    const rows: SubmissionRow[] = [];
    let cursor: SnapshotCursor | undefined;

    while (true) {
      const page = await fetchSnapshotPage(supabase, request.signal, cursor);
      rows.push(...page.rows);
      if (page.done) break;
      cursor = page.next;
    }

    return privateJson({
      submissions: rows.map(mapSubmissionRow),
    });
  } catch (error) {
    return jsonError(error, "admin-list");
  }
}
