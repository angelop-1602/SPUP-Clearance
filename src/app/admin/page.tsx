"use client";

import React, { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { DialogLoading, MetricStrip, PageHeader, StatusMessage } from '@/components/ui/PortalLayout';
import { LoginForm } from '@/components/admin/LoginForm';
import { AdminLayout } from '@/components/admin/AdminLayout';
import { AdminTable } from '@/components/admin/AdminTable';

import { onAuthStateChange, subscribeToSubmissions } from '@/services/submissions';
import { toast } from 'sonner';
import { AdminUser, Student } from '@/types';

const SubmissionCard = dynamic(() => import('@/components/admin/SubmissionCard').then((module) => module.SubmissionCard), { loading: DialogLoading });

export default function AdminPage() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [submissions, setSubmissions] = useState<Student[]>([]);
  const [selectedSubmission, setSelectedSubmission] = useState<Student | null>(null);
  const [isLoadingSubmissions, setIsLoadingSubmissions] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const refresh = useRef<() => void>(() => {});
  const uid = user?.uid;

  // Monitor authentication state
  useEffect(() => {
    const unsubscribe = onAuthStateChange((user) => {
      setUser(user);
      setIsLoading(false);
    }, 'admin', () => toast.error('Could not verify administrator access.'));

    return () => unsubscribe();
  }, []);

  // Submissions listener
  useEffect(() => {
    if (!uid) {
      setSubmissions([]);
      setSelectedSubmission(null);
      setIsLoadingSubmissions(false);
      return;
    }

    setIsLoadingSubmissions(true);

    const subscription = subscribeToSubmissions((nextSubmissions) => {
      setLoadError(false);
      setSubmissions(nextSubmissions);
      setSelectedSubmission((previous) =>
        previous
          ? nextSubmissions.find((submission) => submission.id === previous.id) || null
          : null
      );
      setIsLoadingSubmissions(false);
    }, () => {
      setLoadError(true);
      setIsLoadingSubmissions(false);
    });
    refresh.current = subscription.refresh;
    return subscription.dispose;
  }, [uid]);

  const handleViewSubmission = (submission: Student) => {
    setSelectedSubmission(submission);
  };

  const handleCloseSubmission = () => {
    setSelectedSubmission(null);
  };

  const handleSubmissionUpdate = () => {
    refresh.current();
  };

  const handleLogout = () => {
    setUser(null);
    setSubmissions([]);
    setSelectedSubmission(null);
  };

  // Loading state
  if (isLoading) {
    return (
      <main id="main-content" tabIndex={-1} className="portal-width portal-section"><StatusMessage>Checking administrator access?</StatusMessage></main>
    );
  }

  // Not authenticated
  if (!user) {
    return <LoginForm />;
  }

  // Authenticated admin interface
  return (
    <AdminLayout user={user} onLogout={handleLogout} currentPage="admin">
      <div className="space-y-6">
        <PageHeader title="Clearance dashboard" description="Review requests, clear submissions, and export research archives." />
        <MetricStrip isLoading={isLoadingSubmissions} items={[
          { label: 'Pending review', value: submissions.filter((row) => row.status === 'Submitted').length, pending: true },
          { label: 'Cleared', value: submissions.filter((row) => row.status === 'Cleared').length },
          { label: 'Undergraduate', value: submissions.filter((row) => row.level === 'undergrad').length },
          { label: 'Total submissions', value: submissions.length },
        ]} />

        {loadError && <StatusMessage tone="error">
          Could not refresh submissions. <button type="button" className="font-medium underline" onClick={handleSubmissionUpdate}>Try again</button>
        </StatusMessage>}

        {/* Submissions Table */}
        <AdminTable
          submissions={submissions}
          onViewSubmission={handleViewSubmission}
          isLoading={isLoadingSubmissions}
          onSubmissionUpdate={handleSubmissionUpdate}
        />

        {/* Submission Detail Modal */}
        {selectedSubmission && (
          <SubmissionCard
            submission={selectedSubmission}
            onClose={handleCloseSubmission}
            onUpdate={handleSubmissionUpdate}
          />
        )}


      </div>
    </AdminLayout>
  );
}
