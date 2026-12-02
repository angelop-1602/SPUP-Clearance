import { useEffect, useRef } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Button } from "@/components/ui/button";
import type { TrackingSubmission } from "@/types";

const dateFormat = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

export function SubmissionStatus({ submission, onReset }: { submission: TrackingSubmission; onReset: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, []);

  return (
    <section className="portal-surface max-w-xl p-5 sm:p-7" aria-labelledby="tracking-result">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="tracking-result" ref={title} tabIndex={-1} className="text-xl font-semibold text-gray-900">
          Clearance status
        </h2>
        <StatusBadge status={submission.status} />
      </div>
      <p className="mt-3 text-sm text-gray-700">
        {submission.status === "Cleared"
          ? "Your clearance was approved. Contact your department for the next steps."
          : "Your clearance request is under review. Check back for updates."}
      </p>
      <dl className="mt-5 space-y-3 rounded-md bg-background p-4 text-sm">
        <div><dt className="font-medium text-gray-700">Submission ID</dt><dd className="break-all font-mono">{submission.id}</dd></div>
        <div><dt className="font-medium text-gray-700">Submitted</dt><dd>{dateFormat.format(submission.submittedAt)} (Philippine time)</dd></div>
      </dl>
      <Button type="button" variant="outline" onClick={onReset} className="mt-5">
        Track another submission
      </Button>
    </section>
  );
}
