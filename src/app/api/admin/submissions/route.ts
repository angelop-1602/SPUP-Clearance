import { requireAdmin } from "@/lib/api/admin";
import { jsonError, privateJson } from "@/lib/api/http";
import { mapSubmissionRow, SubmissionRow } from "@/lib/submissions/records";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const PAGE_SIZE = 500;

export async function GET() {
  try {
    await requireAdmin();

    const supabase = createSupabaseAdminClient();
    const rows: SubmissionRow[] = [];
    let cursor: SubmissionRow | undefined;

    while (true) {
      const { data, error } = await supabase.rpc("list_clearance_submissions", cursor
        ? { before_time: cursor.submitted_at, before_id: cursor.id }
        : {});

      if (error) {
        throw new Error(error.message);
      }

      const page = (data ?? []) as SubmissionRow[];
      rows.push(...page);

      if (page.length < PAGE_SIZE) {
        break;
      }

      cursor = page[page.length - 1];
    }

    return privateJson({
      submissions: rows.map((row) => mapSubmissionRow(row)),
    });
  } catch (error) {
    return jsonError(error, "admin-list");
  }
}
