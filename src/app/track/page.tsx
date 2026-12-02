"use client";

import { useRef, useState } from "react";
import { TrackingForm } from "@/components/tracking/TrackingForm";
import { SubmissionStatus } from "@/components/tracking/SubmissionStatus";
import { Navigation } from "@/components/ui/Navigation";
import { PageHeader, PortalFooter } from "@/components/ui/PortalLayout";
import { getSubmissionById } from "@/services/tracking";
import type { TrackingSubmission } from "@/types";

export default function TrackPage() {
  const [submission, setSubmission] = useState<TrackingSubmission | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const tracking = useRef(false);

  async function handleTrack(submissionId: string) {
    if (tracking.current) return;
    tracking.current = true;
    setIsLoading(true);
    setError("");
    try {
      const result = await getSubmissionById(submissionId);
      setSubmission(result);
      if (!result) setError("Submission not found. Check your submission ID and try again.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Tracking is temporarily unavailable. Try again.");
    } finally {
      tracking.current = false;
      setIsLoading(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <Navigation currentPage="track" showAdminLink={false} />
      <main id="main-content" tabIndex={-1} className="portal-width portal-section max-w-3xl flex-1 space-y-5">
        <PageHeader title="Track your submission" description="Use the submission ID you received when you submitted your clearance request." />
        {submission ? (
          <SubmissionStatus submission={submission} onReset={() => {
            setSubmission(null);
            requestAnimationFrame(() => document.getElementById("submissionId")?.focus());
          }} />
        ) : (
          <TrackingForm onTrack={handleTrack} isLoading={isLoading} error={error} />
        )}
      </main>
      <PortalFooter />
    </div>
  );
}
