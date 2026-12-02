export const SUBMISSION_UPLOAD_LIMIT_BYTES = 50 * 1024 * 1024;
export const SUBMISSION_UPLOAD_LIMIT_LABEL = "50 MB";
export const MAX_SUBMISSION_FILES = 40;
export const MAX_FILE_NAME_LENGTH = 180;

export function exceedsSubmissionUploadLimit(totalBytes: number): boolean {
  return totalBytes > SUBMISSION_UPLOAD_LIMIT_BYTES;
}
