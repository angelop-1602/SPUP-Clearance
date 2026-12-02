"use client";

import { type FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { validateDocumentId } from "@/utils/documentId";

interface TrackingFormProps {
  onTrack: (submissionId: string) => void;
  isLoading: boolean;
  error: string;
}

export function TrackingForm({ onTrack, isLoading, error }: TrackingFormProps) {
  const [submissionId, setSubmissionId] = useState("");
  const [validationError, setValidationError] = useState("");
  const [lastChecked, setLastChecked] = useState("");
  const message = validationError || (submissionId === lastChecked ? error : "");

  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (validateDocumentId(id)) setSubmissionId(id);
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = submissionId.trim();
    if (!validateDocumentId(id)) {
      setValidationError("Enter the full submission ID beginning with SPUP_Clearance_.");
      return;
    }
    setValidationError("");
    setLastChecked(submissionId);
    onTrack(id);
  }

  return (
    <form onSubmit={handleSubmit} aria-busy={isLoading} className="portal-surface max-w-xl space-y-4 p-5 sm:p-7">
      <div>
        <label htmlFor="submissionId" className="mb-2 block text-sm font-medium text-gray-800">Submission ID</label>
        <input id="submissionId" type="text" required value={submissionId}
          disabled={isLoading} autoComplete="off" spellCheck={false} maxLength={64}
          onChange={(event) => { setSubmissionId(event.target.value); setValidationError(""); }}
          aria-invalid={Boolean(message)} aria-describedby={message ? "tracking-help tracking-error" : "tracking-help"}
          className="field-control font-mono" />
        <p id="tracking-help" className="mt-2 text-sm text-muted-foreground">Paste the full ID beginning with SPUP_Clearance_.</p>
        {message && <p id="tracking-error" role="alert" className="mt-2 text-sm text-error-ink">{message}</p>}
      </div>
      <Button type="submit" disabled={isLoading} className="w-full sm:w-auto">
        {isLoading ? "Checking status…" : "Track submission"}
      </Button>
      {isLoading && <p role="status" className="sr-only">Checking submission status</p>}
    </form>
  );
}
