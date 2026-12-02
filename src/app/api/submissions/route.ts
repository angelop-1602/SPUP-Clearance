import { ApiError, jsonError, privateJson, readJsonObject, requireSameOrigin } from "@/lib/api/http";
import { limitPublicRequest } from "@/lib/api/rate-limit";
import { readSubmissionIntent } from "@/lib/submissions/intent";
import { asObject } from "@/lib/submissions/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifyStoredArchive, verifySubmissionReceipt } from "@/lib/uploads/server";
import { buildSubmissionZipPath } from "@/lib/uploads/storage-paths";
import { validateDocumentId } from "@/utils/documentId";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const body = await readJsonObject(request);
    const upload = asObject(body.upload);
    const { documentId, receipt } = upload;
    const intent = readSubmissionIntent(body.payload, upload.fileList);
    if (typeof documentId !== "string" || !validateDocumentId(documentId)) {
      throw new ApiError(400, "Invalid submission ID");
    }

    const zipPath = intent.file_list.length > 0 ? buildSubmissionZipPath(documentId, intent.name) : null;
    if (!verifySubmissionReceipt(receipt, { documentId, zipPath, intent })) {
      throw new ApiError(400, "Submission details changed or the upload expired. Please submit again.");
    }

    await limitPublicRequest(request, "submission", 30, 600);

    const supabase = createSupabaseAdminClient();
    const { data: existing, error: lookupError } = await supabase.from("submissions")
      .select("id").eq("id", documentId).maybeSingle();
    if (lookupError) throw new Error("Could not check submission receipt");
    if (existing) return privateJson({ documentId });

    if (zipPath) await verifyStoredArchive(zipPath);

    const { data: accepted, error } = await supabase.rpc("finalize_clearance_submission", {
      payload: {
        ...intent,
        id: documentId,
        zip_path: zipPath,
        leader_cleared: intent.level === "undergrad" ? false : null,
      },
    });
    if (error) throw new Error("Could not save submission");
    if (!accepted) throw new ApiError(410, "This submission was removed");
    return privateJson({ documentId });
  } catch (error) {
    return jsonError(error, "submission-finalize");
  }
}
