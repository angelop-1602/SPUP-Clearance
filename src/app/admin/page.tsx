"use client";

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { DialogLoading, MetricStrip, PageHeader, StatusMessage } from '@/components/ui/PortalLayout';
import { AdminTable } from '@/components/admin/AdminTable';
import { useAdminData } from '@/components/admin/AdminSessionProvider';

const SubmissionCard = dynamic(() => import('@/components/admin/SubmissionCard').then((module) => module.SubmissionCard), { loading: DialogLoading });

export default function AdminPage() {
  const { submissions, loadState, refresh } = useAdminData();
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
      <PageHeader title="Clearance dashboard" description="Review requests, clear submissions, and export research archives." />
      <MetricStrip isLoading={loadState === 'loading'} items={metrics} />
      {loadState === 'error' && <StatusMessage tone="error">
        Could not refresh submissions. <button type="button" className="font-medium underline" onClick={refresh}>Try again</button>
      </StatusMessage>}
      <AdminTable
        submissions={submissions}
        onViewSubmission={(submission) => setSelectedId(submission.id)}
        isLoading={loadState === 'loading'}
        onSubmissionUpdate={refresh}
      />
      {selectedSubmission && <SubmissionCard submission={selectedSubmission} onClose={() => setSelectedId(null)} onUpdate={refresh} />}
    </div>
  );
}
