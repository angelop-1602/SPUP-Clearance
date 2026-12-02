import { jsonError, privateJson, readJsonObject, requireSameOrigin } from "@/lib/api/http";
import { limitPublicRequest } from "@/lib/api/rate-limit";
import { readSubmissionIntent } from "@/lib/submissions/intent";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { SUBMISSION_FILES_BUCKET } from "@/lib/supabase/constants";
import { issueSubmissionReceipt } from "@/lib/uploads/server";
import { buildSubmissionZipPath } from "@/lib/uploads/storage-paths";
import { generateDocumentId } from "@/utils/documentId";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const body = await readJsonObject(request);
    const intent = readSubmissionIntent(body.payload, body.fileList);
    await limitPublicRequest(request, "upload", 15, 300);

    const documentId = generateDocumentId();
    const zipPath = intent.file_list.length > 0 ? buildSubmissionZipPath(documentId, intent.name) : null;
    const receipt = issueSubmissionReceipt({ documentId, zipPath, intent });

    if (!zipPath) return privateJson({ documentId, receipt, zipPath, token: null });

    const { data, error } = await createSupabaseAdminClient().storage
      .from(SUBMISSION_FILES_BUCKET)
      .createSignedUploadUrl(zipPath, { upsert: false });

    if (error) throw new Error("Could not issue archive upload URL");
    return privateJson({ documentId, receipt, zipPath, token: data.token });
  } catch (error) {
    return jsonError(error, "submission-prepare");
  }
}
