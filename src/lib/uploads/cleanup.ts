import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { SUBMISSION_FILES_BUCKET } from "@/lib/supabase/constants";

export async function processArchiveCleanup(submissionId: string) {
  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.from("submission_archive_cleanup")
      .select("zip_path").eq("submission_id", submissionId);
    if (error) throw error;

    for (const { zip_path } of data) {
      const references = await supabase.from("submissions").select("id").eq("zip_path", zip_path).limit(1);
      if (references.error) throw references.error;
      if (references.data.length === 0) {
        const removed = await supabase.storage.from(SUBMISSION_FILES_BUCKET).remove([zip_path]);
        if (removed.error) throw removed.error;
      }
      const acknowledged = await supabase.from("submission_archive_cleanup").delete().eq("zip_path", zip_path);
      if (acknowledged.error) throw acknowledged.error;
    }
    return true;
  } catch {
    console.error("Submission archive cleanup remains queued");
    return false;
  }
}
