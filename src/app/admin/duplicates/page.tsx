"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import dynamic from "next/dynamic";
import { DialogLoading, PageHeader, MetricStrip, StatusMessage } from "@/components/ui/PortalLayout";
import { LoginForm } from "@/components/admin/LoginForm";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import {
  deleteSubmission,
  onAuthStateChange,
  subscribeToSubmissions,
} from "@/services/submissions";
import { AdminUser, Student } from "@/types";
import { toast } from "sonner";

const SubmissionCard = dynamic(() => import("@/components/admin/SubmissionCard").then((module) => module.SubmissionCard), { loading: DialogLoading });

interface DuplicateGroup {
  key: string;
  submissions: Student[];
  matchedStudentIds: string[];
  matchedNames: string[];
}

function normalizeStudentId(studentId: string): string {
  return studentId.trim().toLowerCase();
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export default function DuplicateSubmissionsPage() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [submissions, setSubmissions] = useState<Student[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const refresh = useRef<() => void>(() => {});
  const uid = user?.uid;
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedSubmission, setSelectedSubmission] = useState<Student | null>(
    null
  );
  const [submissionToDelete, setSubmissionToDelete] = useState<Student | null>(
    null
  );
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingSubmissionIds, setDeletingSubmissionIds] = useState<Set<string>>(
    new Set()
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChange((nextUser) => {
      setUser(nextUser);
      setIsLoadingAuth(false);
    }, "admin", () => toast.error("Could not verify administrator access."));

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!uid) {
      setSubmissions([]);
      return;
    }

    setLoadState("loading");
    const subscription = subscribeToSubmissions((nextSubmissions) => {
      setSubmissions(nextSubmissions);
      setSelectedSubmission((previous) => previous
        ? nextSubmissions.find(({ id }) => id === previous.id) ?? null
        : null);
      setLoadState("ready");
    }, () => setLoadState("error"));

    refresh.current = subscription.refresh;
    return subscription.dispose;
  }, [uid]);

  const duplicateGroups = useMemo(() => {
    if (submissions.length === 0) return [];

    const parent = submissions.map((_, index) => index);

    const find = (index: number): number => {
      while (parent[index] !== index) {
        parent[index] = parent[parent[index]];
        index = parent[index];
      }
      return index;
    };

    const union = (a: number, b: number) => {
      const rootA = find(a);
      const rootB = find(b);
      if (rootA !== rootB) {
        parent[rootB] = rootA;
      }
    };

    const studentIdIndexMap = new Map<string, number[]>();
    const nameIndexMap = new Map<string, number[]>();

    submissions.forEach((submission, index) => {
      const normalizedId = normalizeStudentId(submission.studentId || "");
      const normalizedName = normalizeName(submission.name || "");

      if (normalizedId) {
        const existing = studentIdIndexMap.get(normalizedId) ?? [];
        existing.push(index);
        studentIdIndexMap.set(normalizedId, existing);
      }

      if (normalizedName) {
        const existing = nameIndexMap.get(normalizedName) ?? [];
        existing.push(index);
        nameIndexMap.set(normalizedName, existing);
      }
    });

    const unionMatchingIndexes = (indexMap: Map<string, number[]>) => {
      indexMap.forEach((indexes) => {
        if (indexes.length < 2) return;
        const [first, ...rest] = indexes;
        rest.forEach((index) => union(first, index));
      });
    };

    unionMatchingIndexes(studentIdIndexMap);
    unionMatchingIndexes(nameIndexMap);

    const componentMap = new Map<number, Student[]>();
    submissions.forEach((submission, index) => {
      const root = find(index);
      const existing = componentMap.get(root) ?? [];
      existing.push(submission);
      componentMap.set(root, existing);
    });

    const duplicates: DuplicateGroup[] = Array.from(componentMap.entries())
      .filter(([, groupedSubmissions]) => groupedSubmissions.length > 1)
      .map(([root, groupedSubmissions]) => {
        const orderedSubmissions = [...groupedSubmissions].sort(
          (a, b) => b.submittedAt.getTime() - a.submittedAt.getTime()
        );

        const studentIdCounts = new Map<string, number>();
        const nameCounts = new Map<string, number>();

        orderedSubmissions.forEach((submission) => {
          const normalizedId = normalizeStudentId(submission.studentId || "");
          const normalizedName = normalizeName(submission.name || "");
          if (normalizedId) {
            studentIdCounts.set(
              normalizedId,
              (studentIdCounts.get(normalizedId) ?? 0) + 1
            );
          }
          if (normalizedName) {
            nameCounts.set(
              normalizedName,
              (nameCounts.get(normalizedName) ?? 0) + 1
            );
          }
        });

        const matchedStudentIds = Array.from(studentIdCounts.entries())
          .filter(([, count]) => count > 1)
          .map(([normalizedId]) => {
            const match = orderedSubmissions.find(
              (submission) =>
                normalizeStudentId(submission.studentId || "") === normalizedId
            );
            return match?.studentId || normalizedId;
          });

        const matchedNames = Array.from(nameCounts.entries())
          .filter(([, count]) => count > 1)
          .map(([normalizedName]) => {
            const match = orderedSubmissions.find(
              (submission) =>
                normalizeName(submission.name || "") === normalizedName
            );
            return match?.name || normalizedName;
          });

        return {
          key: `group-${root}`,
          submissions: orderedSubmissions,
          matchedStudentIds,
          matchedNames,
        };
      })
      .sort((a, b) => {
        const latestA = a.submissions[0]?.submittedAt.getTime() ?? 0;
        const latestB = b.submissions[0]?.submittedAt.getTime() ?? 0;
        return latestB - latestA;
      });

    if (!searchTerm.trim()) {
      return duplicates;
    }

    const normalizedSearch = searchTerm.trim().toLowerCase();

    return duplicates.filter((group) => {
      if (
        group.matchedStudentIds.some((studentId) =>
          studentId.toLowerCase().includes(normalizedSearch)
        )
      ) {
        return true;
      }

      if (
        group.matchedNames.some((name) =>
          name.toLowerCase().includes(normalizedSearch)
        )
      ) {
        return true;
      }

      return group.submissions.some((submission) =>
        [
          submission.id,
          submission.name,
          submission.email,
          submission.studentId,
          submission.researchTitle,
          submission.course,
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalizedSearch)
      );
    });
  }, [searchTerm, submissions]);

  const duplicateSubmissionCount = useMemo(
    () =>
      duplicateGroups.reduce(
        (count, group) => count + group.submissions.length,
        0
      ),
    [duplicateGroups]
  );

  const handleLogout = () => {
    setUser(null);
    setSubmissions([]);
    setSelectedSubmission(null);
  };

  const handleSubmissionUpdate = () => {
    refresh.current();
  };

  const handleDeleteClick = (submission: Student) => {
    if (deletingSubmissionIds.has(submission.id)) return;
    setSubmissionToDelete(submission);
    setDeleteDialogOpen(true);
  };

  const handleDeleteSubmission = async () => {
    const targetSubmission = submissionToDelete;
    if (!targetSubmission) return;
    if (deletingSubmissionIds.has(targetSubmission.id)) return;

    setDeletingSubmissionIds((prev) => new Set(prev).add(targetSubmission.id));
    toast.loading(`Deleting ${targetSubmission.name}'s submission...`, {
      id: `delete-${targetSubmission.id}`,
    });

    setSubmissions((prev) =>
      prev.filter((item) => item.id !== targetSubmission.id)
    );

    if (selectedSubmission?.id === targetSubmission.id) {
      setSelectedSubmission(null);
    }

    try {
      await deleteSubmission(targetSubmission.id, targetSubmission.version);
      refresh.current();
      toast.success("Submission deleted.", { id: `delete-${targetSubmission.id}` });
    } catch (error) {
      console.error("Delete error:", error);
      refresh.current();
      toast.error(error instanceof Error ? error.message : "Could not delete submission.", {
        id: `delete-${targetSubmission.id}`,
      });
    } finally {
      setDeletingSubmissionIds((prev) => {
        const next = new Set(prev);
        next.delete(targetSubmission.id);
        return next;
      });
      setSubmissionToDelete(null);
    }
  };

  if (isLoadingAuth) {
    return (
      <main id="main-content" tabIndex={-1} className="portal-width portal-section"><StatusMessage>Checking administrator access?</StatusMessage></main>
    );
  }

  if (!user) {
    return <LoginForm area="duplicates" />;
  }

  return (
    <AdminLayout
      user={user}
      onLogout={handleLogout}
      currentPage="admin-duplicates"
    >
      <div className="space-y-6">
        <PageHeader title="Duplicate Submissions" description="Compare requests that share a student ID or name before removing a duplicate." />
        <MetricStrip isLoading={loadState === "loading"} items={[
          { label: 'Groups shown', value: duplicateGroups.length, pending: true },
          { label: 'Records in groups shown', value: duplicateSubmissionCount },
          { label: 'Total submissions', value: submissions.length },
        ]} />
        <div role="search" className="portal-surface p-4 sm:p-5">
          <label htmlFor="duplicates-search" className="mb-2 block text-sm font-medium">Search duplicate groups</label>
          <input id="duplicates-search" type="search" value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Name, student ID, email or title" className="field-control max-w-2xl" />
        </div>
        {loadState === "loading" && <StatusMessage>Loading submissions?</StatusMessage>}
        {loadState === "error" && <StatusMessage tone="error">
          Could not refresh submissions. <button type="button" className="portal-link" onClick={handleSubmissionUpdate}>Try again</button>
        </StatusMessage>}
        <div className="space-y-4">
          {duplicateGroups.length === 0 ? (
            loadState === "ready" && <StatusMessage>{searchTerm.trim() ? "No duplicate groups match your search." : "No duplicate submissions found."}</StatusMessage>
          ) : (
            duplicateGroups.map((group) => (
              <div key={group.key} className="portal-surface">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line p-4 [overflow-wrap:anywhere] sm:px-5">
                  <div>
                    <h2 className="font-semibold tracking-tight">
                      Potential duplicates
                    </h2>
                    <p className="text-sm text-gray-600">
                      {group.submissions.length} submissions found
                    </p>
                    {group.matchedStudentIds.length > 0 && (
                      <p className="text-sm text-gray-600 mt-1">
                        Matching Student ID: {group.matchedStudentIds.join(", ")}
                      </p>
                    )}
                    {group.matchedNames.length > 0 && (
                      <p className="text-sm text-gray-600 mt-1">
                        Matching Name: {group.matchedNames.join(", ")}
                      </p>
                    )}
                  </div>
                  <p className="text-sm text-gray-500">
                    Latest: {formatDate(group.submissions[0].submittedAt)}
                  </p>
                </div>

                <div>
                  <table className="data-table table-fixed md:table-auto">
                    <caption className="sr-only">Records in a potential duplicate group</caption>
                    <thead>
                      <tr>
                        <th scope="col" className="hidden lg:table-cell">
                          Submission ID
                        </th>
                        <th scope="col" className="">
                          Name / Email
                        </th>
                        <th scope="col" className="hidden md:table-cell">
                          Course / Level
                        </th>
                        <th scope="col" className="hidden sm:table-cell">
                          Status
                        </th>
                        <th scope="col" className="hidden xl:table-cell">
                          Submitted
                        </th>
                        <th scope="col" className="w-[5.75rem] md:w-auto">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.submissions.map((submission) => (
                        <tr key={submission.id} className="hover:bg-gray-50">
                          <td className="hidden max-w-60 [overflow-wrap:anywhere] font-mono text-xs text-muted-foreground lg:table-cell">
                            {submission.id}
                          </td>
                          <td className="[overflow-wrap:anywhere]">
                            <p className="font-medium text-gray-900">
                              {submission.name}
                            </p>
                            <p className="text-xs text-muted-foreground">{submission.email}</p>
                            <p className="mt-1 text-xs text-muted-foreground md:hidden">{submission.level === "undergrad" ? "Undergraduate" : "Graduate"}</p>
                            <p className="mt-1 text-xs text-muted-foreground xl:hidden">{formatDate(submission.submittedAt)}</p>
                            <div className="mt-2 sm:hidden"><StatusBadge status={submission.status} /></div>
                          </td>
                          <td className="hidden [overflow-wrap:anywhere] md:table-cell">
                            <p>{submission.course}</p>
                            <p className="text-gray-500 capitalize">
                              {submission.level}
                            </p>
                          </td>
                          <td className="hidden sm:table-cell">
                            <StatusBadge status={submission.status} />
                          </td>
                          <td className="hidden whitespace-nowrap text-muted-foreground xl:table-cell">
                            {formatDate(submission.submittedAt)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="grid items-center gap-1 lg:flex">
                              <Button type="button" variant="outline" size="sm"
                                onClick={() => setSelectedSubmission(submission)}
                                data-submission-action={submission.id}
                                disabled={deletingSubmissionIds.has(submission.id)}
                                className="min-h-8 px-2 text-xs"
                              >
                                View
                              </Button>
                              <Button type="button" variant="ghost" size="sm"
                                onClick={() => handleDeleteClick(submission)}
                                disabled={deletingSubmissionIds.has(submission.id)}
                                className="min-h-8 px-2 text-xs text-error-ink hover:bg-error-surface hover:text-error-ink"
                              >
                                {deletingSubmissionIds.has(submission.id)
                                  ? "Deleting..."
                                  : "Delete"}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>

        {selectedSubmission && (
          <SubmissionCard
            submission={selectedSubmission}
            onClose={() => setSelectedSubmission(null)}
            onUpdate={handleSubmissionUpdate}
          />
        )}

        <ConfirmationDialog
          isOpen={deleteDialogOpen}
          onOpenChange={(open) => {
            setDeleteDialogOpen(open);
            if (!open) {
              setSubmissionToDelete(null);
            }
          }}
          title="Delete Submission"
          description={`Are you sure you want to delete ${submissionToDelete?.name}'s submission?\n\nThis action cannot be undone.`}
          confirmText="Delete"
          cancelText="Cancel"
          onConfirm={() => {
            void handleDeleteSubmission();
          }}
          variant="destructive"
        />
      </div>
    </AdminLayout>
  );
}
