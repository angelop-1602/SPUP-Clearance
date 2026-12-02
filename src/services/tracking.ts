import type { TrackingSubmission } from "@/types";
import { readJsonResponse } from "@/services/http";

export async function getSubmissionById(submissionId: string): Promise<TrackingSubmission | null> {
  const { submission } = await readJsonResponse<{
    submission: (Omit<TrackingSubmission, "submittedAt"> & { submittedAt: string }) | null;
  }>(await fetch(`/api/submissions/${encodeURIComponent(submissionId)}/tracking`, { cache: "no-store" }));

  return submission && { ...submission, submittedAt: new Date(submission.submittedAt) };
}
