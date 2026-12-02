"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { StudentForm } from "@/components/forms/StudentForm";
import { Navigation } from "@/components/ui/Navigation";
import { PageHeader, PortalFooter } from "@/components/ui/PortalLayout";
import { Button } from "@/components/ui/button";
import { createSubmissionSender } from "@/services/studentSubmission";
import type { Level, StudentFormData } from "@/types";

interface SubmissionFlowPageProps {
  level: Level;
  currentPage: "undergraduate" | "graduate";
  title: string;
}

export function SubmissionFlowPage({ level, currentPage, title }: SubmissionFlowPageProps) {
  const isUndergraduate = level === "undergrad";
  const [submit] = useState(createSubmissionSender);
  const submitting = useRef(false);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionStage, setSubmissionStage] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  useEffect(() => {
    if (documentId) resultHeading.current?.focus();
  }, [documentId]);

  async function handleSubmit(formData: StudentFormData) {
    if (submitting.current) return;
    submitting.current = true;
    setIsSubmitting(true);
    setSubmissionStage("Preparing your request…");
    setError("");
    try {
      setDocumentId(await submit({ ...formData, level }, setSubmissionStage));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Submission failed. Please try again.");
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <Navigation currentPage={currentPage} showAdminLink={false} />
      <main id="main-content" tabIndex={-1} className="portal-width portal-section max-w-5xl flex-1">
        {documentId ? (
          <section className="portal-surface max-w-xl space-y-5 p-5 sm:p-7">
            <div className="page-heading">
              <h1 ref={resultHeading} tabIndex={-1}>{title} received</h1>
              <p>Save your submission ID to check your clearance status.</p>
            </div>
            <div className="rounded-md border border-cleared-border bg-cleared-surface p-4">
              <p className="mb-2 text-sm font-semibold text-cleared-ink">Submission ID</p>
              <p className="select-all break-all font-mono text-sm text-cleared-ink">{documentId}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild><Link href={`/track#${documentId}`}>Track submission</Link></Button>
              <Button variant="outline" type="button" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(documentId);
                  setCopyStatus("Submission ID copied.");
                } catch {
                  setCopyStatus("Select the submission ID above to copy it.");
                }
              }}>Copy ID</Button>
              <Button variant="ghost" type="button" onClick={() => {
                setDocumentId("");
                setCopyStatus("");
                requestAnimationFrame(() => document.getElementById("name")?.focus());
              }}>Submit another request</Button>
            </div>
            {copyStatus && <p role="status" className="text-sm text-muted-foreground">{copyStatus}</p>}
          </section>
        ) : (
          <div className="space-y-5">
          <PageHeader title={title} description="Complete the required fields and attach the documents that apply to your clearance request." />
          <a href="#required-documents" className="portal-link inline-flex min-h-9 items-center">View the document checklist</a>
          <StudentForm
            onSubmit={handleSubmit}
            isSubmitting={isSubmitting}
            submissionStage={submissionStage}
            submissionError={error}
            fixedLevel={level}
            lockLevel
            fixedResearchType={isUndergraduate ? "Thesis" : undefined}
            hideResearchType={isUndergraduate}
            hideAcademicInformation={isUndergraduate}
          />
          </div>
        )}
      </main>
      <PortalFooter />
    </div>
  );
}
