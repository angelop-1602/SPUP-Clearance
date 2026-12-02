import { requireAdmin } from "@/lib/api/admin";
import { ApiError, jsonError, privateJson, readJsonObject } from "@/lib/api/http";
import { mapSubmissionRow, type SubmissionRow } from "@/lib/submissions/records";
import { readExportLink } from "@/lib/submissions/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { processArchiveCleanup } from "@/lib/uploads/cleanup";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    const { deleteFromStorage, exportLink } = await readJsonObject(request);
    if (deleteFromStorage !== undefined && typeof deleteFromStorage !== "boolean") {
      throw new ApiError(400, "Invalid archive removal option");
    }
    const link = exportLink === undefined ? undefined : readExportLink(exportLink);
    const supabase = createSupabaseAdminClient();
    const current = await supabase.from("submissions").select("*").eq("id", id).maybeSingle();
    if (current.error) throw new Error("Submission lookup failed");
    if (!current.data) throw new ApiError(404, "Submission not found");
    if (!current.data.is_exported && current.data.status !== "Cleared") {
      throw new ApiError(409, "Clear the submission before marking it exported");
    }

    const { data, error } = await supabase.from("submissions").update({
      is_exported: true,
      exported_at: current.data.exported_at ?? new Date().toISOString(),
      ...(deleteFromStorage === true && { zip_path: null }),
      ...(link !== undefined && { export_link: link }),
    }).eq("id", id).eq("version", current.data.version).select("*").maybeSingle();

    if (error) throw new Error("Export status update failed");
    if (!data) throw new ApiError(409, "This submission changed. Refresh and try again.");

    const storageCleanupPending = !(await processArchiveCleanup(id));
    return privateJson({ submission: mapSubmissionRow(data as SubmissionRow), storageCleanupPending });
  } catch (error) {
    return jsonError(error, "admin-export");
  }
}
