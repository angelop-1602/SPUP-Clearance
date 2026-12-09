"use client";

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { DialogLoading, MetricStrip, PageHeader, StatusMessage } from '@/components/ui/PortalLayout';
import { AdminTable } from '@/components/admin/AdminTable';
import { useAdminData } from '@/components/admin/AdminSessionProvider';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { QuickSubmissionQueue } from '@/components/admin/QuickSubmissionQueue';
import { Button } from '@/components/ui/button';

const SubmissionCard = dynamic(() => import('@/components/admin/SubmissionCard').then((module) => module.SubmissionCard), { loading: DialogLoading });

export default function AdminPage() {
  const { fullWorkspace } = useAdminData();
  return fullWorkspace ? <FullManagementWorkspace /> : <QuickSubmissionQueue />;
}

function FullManagementWorkspace() {
  const { submissions, loadState, preview, refresh, closeFullWorkspace } = useAdminData();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedSubmission = submissions.find((row) => row.id === selectedId);
  const metrics = useMemo(() => {
    let pending = 0, cleared = 0, undergraduate = 0;
    for (const row of submissions) {
      if (row.status === 'Submitted') pending++;
      if (row.status === 'Cleared') cleared++;
      if (row.level === 'undergrad') undergraduate++;
    }
    return [
      { label: 'Pending review', value: pending, pending: true },
      { label: 'Cleared', value: cleared },
      { label: 'Undergraduate', value: undergraduate },
      { label: 'Total submissions', value: submissions.length },
    ];
  }, [submissions]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Clearance dashboard" description="Full management: review, edit, bulk clear, and export research archives." />
        <Button type="button" variant="outline" onClick={closeFullWorkspace}>Back to quick queue</Button>
      </div>
      <MetricStrip isLoading={loadState === 'loading'} items={metrics} />
      {loadState === 'error' && <StatusMessage tone="error">
        Could not refresh submissions. <button type="button" className="font-medium underline" onClick={refresh}>Try again</button>
      </StatusMessage>}
      {loadState === 'loading' && preview ? (
        <section className="portal-surface" aria-labelledby="initial-submission-preview" aria-busy="true">
          <div className="border-b border-line p-4 sm:p-5">
            <h2 id="initial-submission-preview" className="text-lg font-semibold tracking-tight">Submission queue</h2>
            <p role="status" className="mt-1 text-sm text-muted-foreground">
              {preview.loaded.toLocaleString()} records loaded. Finishing synchronization; actions and totals will be available when loading completes.
            </p>
            <div aria-hidden="true" className="mt-3 h-1 overflow-hidden rounded-full bg-muted">
              <div className="h-full w-1/3 rounded-full bg-primary motion-safe:animate-pulse" />
            </div>
          </div>
          <table className="data-table table-fixed sm:table-auto">
            <caption className="sr-only">Read-only preview of the newest submissions</caption>
            <thead><tr><th scope="col">Student</th><th scope="col">Research type</th><th scope="col">Status</th></tr></thead>
            <tbody>
              {preview.rows.map((row) => (
                <tr key={row.id}>
                  <td className="[overflow-wrap:anywhere]"><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{row.studentId}</p></td>
                  <td className="[overflow-wrap:anywhere]">{row.researchType}</td>
                  <td><StatusBadge status={row.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <AdminTable
          submissions={submissions}
          onViewSubmission={(submission) => setSelectedId(submission.id)}
          isLoading={loadState === 'loading'}
          onSubmissionUpdate={refresh}
        />
      )}
      {selectedSubmission && <SubmissionCard submission={selectedSubmission} onClose={() => setSelectedId(null)} onUpdate={refresh} />}
    </div>
  );
}
