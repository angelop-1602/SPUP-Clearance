import type { StudentFormData } from "@/types";
import { SUBMISSION_FILES_BUCKET } from "@/lib/supabase/constants";
import { exceedsSubmissionUploadLimit } from "@/lib/uploads/constants";
import { readJsonResponse, RequestError } from "@/services/http";

interface UploadPreparation {
  documentId: string;
  receipt: string;
  zipPath: string | null;
  token: string | null;
}

export function createSubmissionSender() {
  let pending: { payload: string; files: File[]; finalization: string } | undefined;

  return async function submitStudentClearance(
    { uploadedFiles: files, ...payload }: StudentFormData,
    onStage?: (stage: string) => void,
  ) {
    const serializedPayload = JSON.stringify(payload);
    const sameAttempt = pending?.payload === serializedPayload &&
      pending.files.length === files.length && files.every((file, index) => pending?.files[index] === file);

    if (!sameAttempt || !pending) {
      pending = undefined;
      if (files.length > 0) onStage?.("Preparing your documents…");
      const { archive, fileList } = files.length
        ? await (await import("@/lib/uploads/archive-client")).buildArchiveOffThread(
          files, (percent) => onStage?.(`Compressing your documents… ${percent}%`),
        )
        : { archive: null, fileList: [] };
      if (archive && exceedsSubmissionUploadLimit(archive.size)) {
        throw new Error("The ZIP exceeds 50 MB. Select fewer or smaller files and try again.");
      }
      const preparation = await readJsonResponse<UploadPreparation>(await fetch("/api/submissions/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload, fileList }),
      }));
      const { documentId, receipt, zipPath, token } = preparation;

      if (archive) {
        onStage?.("Uploading your documents…");
        if (!zipPath || !token) throw new Error("Could not prepare the archive upload");
        const { createSupabaseBrowserClient } = await import("@/lib/supabase/browser");
        const { error } = await createSupabaseBrowserClient().storage
          .from(SUBMISSION_FILES_BUCKET)
          .uploadToSignedUrl(zipPath, token, archive, { contentType: "application/zip", upsert: false });
        if (error) throw new Error("Could not upload the archive. Check your connection and try again.");
      }

      pending = {
        payload: serializedPayload,
        files: [...files],
        finalization: JSON.stringify({ payload, upload: { documentId, receipt, fileList } }),
      };
    }

    try {
      onStage?.("Saving your clearance request…");
      const { documentId } = await readJsonResponse<{ documentId: string }>(
        await fetch("/api/submissions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: pending.finalization,
        }),
      );
      pending = undefined;
      return documentId;
    } catch (error) {
      if (error instanceof RequestError && [400, 409, 410, 422].includes(error.status)) pending = undefined;
      throw error;
    }
  };
}
