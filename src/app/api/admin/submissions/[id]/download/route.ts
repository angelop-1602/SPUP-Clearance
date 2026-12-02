import { ApiError, jsonError } from "@/lib/api/http";
import { requireAdmin } from "@/lib/api/admin";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { SUBMISSION_FILES_BUCKET } from "@/lib/supabase/constants";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    const supabase = createSupabaseAdminClient();
    const { data: submission, error: lookupError } = await supabase.from("submissions")
      .select("id,zip_path,is_exported").eq("id", id).maybeSingle();

    if (lookupError) throw new Error("Submission lookup failed");
    if (!submission?.zip_path) throw new ApiError(404, "No archive is available for this submission");
    if (submission.is_exported) throw new ApiError(409, "Submission files were already exported");

    const { data, error } = await supabase.storage.from(SUBMISSION_FILES_BUCKET)
      .createSignedUrl(submission.zip_path, 60);
    if (error || !data?.signedUrl) throw new Error("Archive link could not be issued");

    // Only follow the Storage SDK's generated URL, and never follow redirects.
    const upstream = await fetch(data.signedUrl, {
      redirect: "error",
      cache: "no-store",
      signal: request.signal,
    });
    if (!upstream.ok || !upstream.body) throw new ApiError(502, "Archive could not be retrieved");

    const length = upstream.headers.get("content-length");
    const filename = submission.id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 100);
    return new Response(upstream.body, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}.zip"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        ...(length && /^\d+$/.test(length) && !upstream.headers.get("content-encoding") ? { "Content-Length": length } : {}),
      },
    });
  } catch (error) {
    return jsonError(error, "admin-download");
  }
}
