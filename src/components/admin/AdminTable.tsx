"use client";

import React, { useState, useMemo, useEffect } from 'react';
import { Student, FilterOptions } from '@/types';
import { Button } from '@/components/ui/button';
import dynamic from 'next/dynamic';
import { AdminLoading, DialogLoading, StatusMessage } from '@/components/ui/PortalLayout';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EllipsisVertical, Eye, Download, CheckCircle, Edit, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  bulkDownloadSubmissionsAsZipFiles,
  downloadSubmissionAsZipFile,
} from '@/services/exportService';
import type { BulkExportProgress } from '@/services/exportService';
import {
  deleteSubmission,
  markSubmissionAsExported,
  setUndergradAllClear,
  updateSubmissionStatus,
} from '@/services/submissions';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { toast } from 'sonner';
import { useConfirmation } from '@/hooks/useConfirmation';
import { useDebounce } from '@/hooks/useDebounce';
import {
  getResearchTypeLabel,
  isNotApplicableResearchType,
  matchesResearchTypeFilter,
} from '@/utils/researchType';
import {
  getExportProgressDetail,
  getExportProgressPercent,
} from '@/utils/exportProgress';

interface AdminTableProps {
  submissions: Student[];
  onViewSubmission: (submission: Student) => void;
  isLoading?: boolean;
  onSubmissionUpdate?: () => void;
}

type TabType = 'all' | 'pending' | 'cleared';

const ITEMS_PER_PAGE = 10;
const EditSubmissionDialog = dynamic(() => import('@/components/admin/EditSubmissionDialog').then((module) => module.EditSubmissionDialog), { loading: DialogLoading });

async function settleSubmissionActions<T>(submissions: Student[], action: (submission: Student) => Promise<T>) {
  const results: PromiseSettledResult<T>[] = [];
  const batchSize = 6;
  for (let index = 0; index < submissions.length; index += batchSize) {
    const group = submissions.slice(index, index + batchSize);
    results.push(...await Promise.allSettled(group.map(action)));
  }
  return results;
}

function hasStoredFile(submission: Student): boolean {
  return Boolean(submission.zipPath);
}

function canExportSubmission(submission: Student): boolean {
  return submission.status === 'Cleared' && !submission.isExported && hasStoredFile(submission);
}

function markSubmissionClearedLocally(submission: Student): Student {
  if (submission.level === 'undergrad') {
    return {
      ...submission,
      status: 'Cleared' as const,
      leaderCleared: true,
      groupMembers: (submission.groupMembers ?? []).map((member) => ({
        ...member,
        isCleared: true,
      })),
    };
  }

  return {
    ...submission,
    status: 'Cleared' as const,
  };
}

export function AdminTable({ 
  submissions, 
  onViewSubmission, 
  isLoading = false,
  onSubmissionUpdate
}: AdminTableProps) {
  const { confirm, dialogProps } = useConfirmation();
  const [filters, setFilters] = useState<FilterOptions>({
    researchType: 'all',
    searchTerm: '',
  });
  
  // State for search input (not debounced)
  const [searchInput, setSearchInput] = useState('');
  
  // Debounced local search term
  const debouncedSearchTerm = useDebounce(searchInput, 250);
  
  // Tab state
  const [activeTab, setActiveTab] = useState<TabType>('all');
  
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [sort, setSort] = useState('newest');

  // Dialog states
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedSubmission, setSelectedSubmission] = useState<Student | null>(null);
  
  // Local state for optimistic updates
  const [localSubmissions, setLocalSubmissions] = useState<Student[]>(submissions);
  const [isBulkExporting, setIsBulkExporting] = useState(false);
  const [isBulkClearing, setIsBulkClearing] = useState(false);
  const [bulkExportProgress, setBulkExportProgress] = useState<BulkExportProgress | null>(null);
  const [downloadingSubmissionIds, setDownloadingSubmissionIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setLocalSubmissions(submissions);
  }, [submissions]);

  useEffect(() => {
    if (!isBulkExporting && downloadingSubmissionIds.size === 0) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [downloadingSubmissionIds.size, isBulkExporting]);
  
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, debouncedSearchTerm, sort]);

  const handleFilterChange = (key: keyof FilterOptions, value: string) => {
    if (key === 'searchTerm') {
      setSearchInput(value);
    } else {
      setFilters({ researchType: value as FilterOptions['researchType'] });
      setCurrentPage(1);
    }
  };

  const uniqueResearchTypes = useMemo(() => Array.from(
    new Set(
      submissions
        .map((submission) =>
          submission.researchType
            ? getResearchTypeLabel(submission.researchType)
            : ""
        )
        .filter(Boolean)
    )
  ).sort(), [submissions]);
  
  // Apply all filters client-side for better UX
  const filteredSubmissions = useMemo(() => {
    let filtered = localSubmissions;
    
    // Apply tab filter
    switch (activeTab) {
      case 'pending':
        filtered = filtered.filter(s => s.status === 'Submitted');
        break;
      case 'cleared':
        filtered = filtered.filter(s => s.status === 'Cleared');
        break;
      default:
        // Show all
        break;
    }
    
    // Apply research type filter
    if (filters.researchType && filters.researchType !== 'all') {
      filtered = filtered.filter((submission) =>
        matchesResearchTypeFilter(submission.researchType, filters.researchType)
      );
    }
    
    // Apply search filter
    if (debouncedSearchTerm) {
      const searchTerm = debouncedSearchTerm.trim().toLowerCase();
      filtered = filtered.filter(submission =>
        submission.name.toLowerCase().includes(searchTerm) ||
        submission.studentId.toLowerCase().includes(searchTerm) ||
        submission.researchTitle.toLowerCase().includes(searchTerm) ||
        submission.email.toLowerCase().includes(searchTerm)
      );
    }
    
    if (sort === 'name') return filtered.toSorted((first, second) => first.name.localeCompare(second.name) || second.submittedAt.getTime() - first.submittedAt.getTime());
    return filtered.toSorted((first, second) => sort === 'oldest'
      ? first.submittedAt.getTime() - second.submittedAt.getTime()
      : second.submittedAt.getTime() - first.submittedAt.getTime());
  }, [localSubmissions, activeTab, filters.researchType, debouncedSearchTerm, sort]);
  
  // Pagination logic
  const totalPages = Math.ceil(filteredSubmissions.length / ITEMS_PER_PAGE);

  useEffect(() => {
    setCurrentPage((page) => Math.min(page, Math.max(1, totalPages)));
  }, [totalPages]);
  const paginatedSubmissions = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    return filteredSubmissions.slice(startIndex, endIndex);
  }, [filteredSubmissions, currentPage]);
  
  // Tab counts
  const tabCounts = useMemo(() => {
    return {
      all: localSubmissions.length,
      pending: localSubmissions.filter(s => s.status === 'Submitted').length,
      cleared: localSubmissions.filter(s => s.status === 'Cleared').length
    };
  }, [localSubmissions]);

  const bulkExportCandidates = useMemo(
    () => localSubmissions.filter(canExportSubmission),
    [localSubmissions]
  );
  const bulkClearCandidates = useMemo(
    () => filteredSubmissions.filter((submission) => submission.status !== 'Cleared'),
    [filteredSubmissions]
  );
  const bulkExportPercent = bulkExportProgress ? getExportProgressPercent(bulkExportProgress) : 0;
  const bulkExportDetail = bulkExportProgress ? getExportProgressDetail(bulkExportProgress) : '';
  
  // Dialog handlers
  const handleDownloadClick = async (submission: Student) => {
    if (submission.isExported) {
      toast.info('This submission was already downloaded.');
      return;
    }

    if (!hasStoredFile(submission)) {
      toast.info('No file is attached to this submission.');
      return;
    }

    const toastId = `download-${submission.id}`;
    setDownloadingSubmissionIds((currentIds) => {
      const nextIds = new Set(currentIds);
      nextIds.add(submission.id);
      return nextIds;
    });
    setBulkExportProgress({
      stage: 'preparing',
      current: 0,
      total: 1,
      submission,
      message: `Preparing ${submission.name}'s ZIP file.`,
    });
    toast.loading(`Choose where to save ${submission.name}'s ZIP file...`, { id: toastId });

    try {
      await downloadSubmissionAsZipFile(submission, {
        onProgress: (progress) => {
          setBulkExportProgress(progress);
          toast.loading(progress.message, { id: toastId });
        },
      });

      if (submission.status !== 'Cleared') {
        toast.success('ZIP saved for review. The cloud archive was kept.', { id: toastId });
        return;
      }

      const shouldDelete = await confirm({
        title: 'Remove the cloud copy?',
        description: `${submission.name}'s ZIP is saved locally. The submission will be marked downloaded either way.`,
        confirmText: 'Remove cloud copy',
        cancelText: 'Keep cloud copy',
        variant: 'destructive',
      });

      setBulkExportProgress({
        stage: 'marking',
        current: 1,
        total: 1,
        submission,
        message: shouldDelete
          ? `Deleting confirmed cloud files for ${submission.name}.`
          : `Marking ${submission.name}'s download while keeping cloud files.`,
      });
      await markSubmissionAsExported(submission.id, shouldDelete);

      setLocalSubmissions(prevSubmissions =>
        prevSubmissions.map(s =>
          s.id === submission.id
            ? { ...s, isExported: true, exportedAt: new Date() }
            : s
        )
      );

      toast.success(
        shouldDelete
          ? `Downloaded ${submission.name}'s submission and requested cloud archive cleanup.`
          : `Downloaded ${submission.name}'s submission. Stored documents were kept.`,
        { id: toastId }
      );
      setBulkExportProgress({
        stage: 'completed',
        current: 1,
        total: 1,
        submission,
        message: `Finished downloading ${submission.name}.`,
      });
    } catch (error) {
      console.error('Download error:', error);
      const message = error instanceof DOMException && error.name === 'AbortError'
        ? 'Download cancelled. The submission was not marked downloaded.'
        : error instanceof Error
          ? error.message
          : 'Failed to download file. Please try again.';
      setBulkExportProgress({
        stage: 'failed',
        current: 0,
        total: 1,
        submission,
        message,
      });
      toast.error(message, { id: toastId });
    } finally {
      onSubmissionUpdate?.();
      setDownloadingSubmissionIds((currentIds) => {
        const nextIds = new Set(currentIds);
        nextIds.delete(submission.id);
        return nextIds;
      });
    }
  };

  const handleBulkExportClick = async () => {
    if (bulkExportCandidates.length === 0) {
      toast.info('No cleared submissions are ready to download.');
      return;
    }

    setIsBulkExporting(true);
    setBulkExportProgress({
      stage: 'preparing',
      current: 0,
      total: bulkExportCandidates.length,
      message: `Preparing ${bulkExportCandidates.length} submissions for export.`,
    });
    const toastId = 'bulk-export';
    toast.loading(`Preparing ${bulkExportCandidates.length} submissions...`, { id: toastId });

    try {
      const result = await bulkDownloadSubmissionsAsZipFiles(bulkExportCandidates, {
        onProgress: (progress) => setBulkExportProgress(progress),
      });

      setBulkExportProgress({
        stage: 'completed',
        current: bulkExportCandidates.length,
        total: bulkExportCandidates.length,
        message: `Finished saving ${result.exported.length} ZIP files locally.`,
      });

      const shouldDelete = result.exported.length > 0 && await confirm({
        title: 'Remove the exported cloud copies?',
        description: `${result.exported.length} ZIP archives were saved locally. The submissions will be marked downloaded either way.`,
        confirmText: 'Remove cloud copies',
        cancelText: 'Keep cloud copies',
        variant: 'destructive',
      });

      if (result.exported.length > 0) {
        setBulkExportProgress({
          stage: 'marking',
          current: result.exported.length,
          total: result.exported.length,
          message: shouldDelete
            ? 'Deleting confirmed cloud files and marking downloads.'
            : 'Marking downloads while keeping cloud files.',
        });
      }

      const markResults = await settleSubmissionActions(result.exported, (submission) =>
        markSubmissionAsExported(submission.id, shouldDelete)
      );
      const markedIds = new Set(
        result.exported
          .filter((_, index) => markResults[index].status === 'fulfilled')
          .map((submission) => submission.id)
      );
      const markFailedCount = markResults.filter((item) => item.status === 'rejected').length;

      if (markedIds.size > 0) {
        setLocalSubmissions(prevSubmissions =>
          prevSubmissions.map(s =>
            markedIds.has(s.id)
              ? { ...s, isExported: true, exportedAt: new Date() }
              : s
          )
        );
      }

      if (result.failed.length > 0 || markFailedCount > 0) {
        toast.warning(
          `Downloaded ${markedIds.size} submissions. ${result.failed.length + markFailedCount} were not marked downloaded.`,
          { id: toastId }
        );
      } else {
        toast.success(
          shouldDelete
            ? `Downloaded ${markedIds.size} submissions and requested cloud archive cleanup.`
            : `Downloaded ${markedIds.size} submissions. Stored documents were kept.`,
          { id: toastId }
        );
      }

      setBulkExportProgress({
        stage: markFailedCount > 0 || result.failed.length > 0 ? 'failed' : 'completed',
        current: bulkExportCandidates.length,
        total: bulkExportCandidates.length,
        message: markFailedCount > 0 || result.failed.length > 0
          ? `Finished with ${result.failed.length + markFailedCount} issue(s).`
          : `Finished downloading ${markedIds.size} submissions.`,
      });
    } catch (error: unknown) {
      console.error('Bulk export error:', error);
      const message = error instanceof Error
        ? error.message
        : 'Failed to export submissions.';
      setBulkExportProgress({
        stage: 'failed',
        current: 0,
        total: bulkExportCandidates.length,
        message,
      });
      toast.error(message, { id: toastId });
    } finally {
      setIsBulkExporting(false);
      onSubmissionUpdate?.();
    }
  };

  const handleBulkClearClick = async () => {
    if (bulkClearCandidates.length === 0) {
      toast.info('No submitted rows are ready to mark cleared.');
      return;
    }

    const confirmed = await confirm({
      title: 'Clear the filtered submissions?',
      description: `Mark ${bulkClearCandidates.length} filtered submissions as cleared. For undergraduate submissions, this clears the leader and all group members.`,
      confirmText: 'Clear submissions',
      cancelText: 'Keep pending',
    });

    if (!confirmed) {
      return;
    }

    const toastId = 'bulk-clear';
    setIsBulkClearing(true);
    toast.loading(`Marking ${bulkClearCandidates.length} submissions as cleared...`, {
      id: toastId,
    });

    try {
      const clearResults = await settleSubmissionActions(bulkClearCandidates, (submission) =>
        submission.level === 'undergrad'
          ? setUndergradAllClear(submission.id, true)
          : updateSubmissionStatus(submission.id, 'Cleared')
      );
      const clearedIds = new Set(
        bulkClearCandidates
          .filter((_, index) => clearResults[index].status === 'fulfilled')
          .map((submission) => submission.id)
      );
      const failedCount = clearResults.filter((result) => result.status === 'rejected').length;

      if (clearedIds.size > 0) {
        setLocalSubmissions((prevSubmissions) =>
          prevSubmissions.map((submission) =>
            clearedIds.has(submission.id)
              ? markSubmissionClearedLocally(submission)
              : submission
          )
        );
      }

      if (failedCount > 0) {
        toast.warning(
          `Marked ${clearedIds.size} submissions as cleared. ${failedCount} failed.`,
          { id: toastId }
        );
      } else {
        toast.success(`Marked ${clearedIds.size} submissions as cleared.`, {
          id: toastId,
        });
      }
    } catch (error) {
      console.error('Bulk clear error:', error);
      toast.error('Failed to bulk clear submissions.', { id: toastId });
    } finally {
      setIsBulkClearing(false);
      onSubmissionUpdate?.();
    }
  };

  const handleClearClick = (submission: Student) => {
    if (submission.status === 'Cleared') {
      toast.info('This submission is already marked as cleared.');
      return;
    }
    
    const clearToastId = `clear-${submission.id}`;
    toast.loading(`Marking ${submission.name}'s submission as cleared...`, {
      id: clearToastId,
    });

    const clearPromise =
      submission.level === 'undergrad'
        ? setUndergradAllClear(submission.id, true)
        : updateSubmissionStatus(submission.id, 'Cleared');

    clearPromise
      .then(() => {
        setLocalSubmissions((prevSubmissions) =>
          prevSubmissions.map((existingSubmission) => {
            if (existingSubmission.id !== submission.id) {
              return existingSubmission;
            }

            return markSubmissionClearedLocally(existingSubmission);
          })
        );

        toast.success(`Marked ${submission.name}'s submission as cleared.`, {
          id: clearToastId,
        });
      })
      .catch((error) => {
        console.error('Clear error:', error);
        toast.error(error instanceof Error ? error.message : 'Could not mark submission as cleared.', { id: clearToastId });
      })
      .finally(() => onSubmissionUpdate?.());
  };

  const handleEditClick = (submission: Student) => {
    setSelectedSubmission(submission);
    setEditDialogOpen(true);
  };

  const handleDeleteClick = (submission: Student) => {
    setSelectedSubmission(submission);
    setDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!selectedSubmission) return;
    const { id, name, version } = selectedSubmission;
    setDeleteDialogOpen(false);
    setSelectedSubmission(null);
    setLocalSubmissions((current) => current.filter((submission) => submission.id !== id));

    const toastId = `delete-${id}`;
    toast.loading(`Deleting ${name}'s submission...`, { id: toastId });
    try {
      await deleteSubmission(id, version);
      toast.success("Submission deleted.", { id: toastId });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete submission.", { id: toastId });
    } finally {
      onSubmissionUpdate?.();
    }
  };

  if (isLoading) {
    return <AdminLoading />;
  }

  return (
    <section className="portal-surface" aria-labelledby="submission-queue">
      <div className="space-y-4 border-b border-line p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="submission-queue" className="text-lg font-semibold tracking-tight">Submission queue</h2>
            <p className="mt-1 text-sm text-muted-foreground">Filter records or take action on multiple submissions.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleBulkClearClick}
              disabled={isBulkClearing || isBulkExporting || bulkClearCandidates.length === 0}>
              <CheckCircle aria-hidden="true" />
              {isBulkClearing ? 'Clearing?' : `Clear filtered (${bulkClearCandidates.length})`}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleBulkExportClick}
              disabled={isBulkExporting || isBulkClearing || bulkExportCandidates.length === 0}>
              <Download aria-hidden="true" />
              {isBulkExporting ? 'Exporting?' : `Export cleared ZIPs (${bulkExportCandidates.length})`}
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1 rounded-md bg-background p-1" role="group" aria-label="Submission status filters">
          {([['all', 'All'], ['pending', 'Pending'], ['cleared', 'Cleared']] as const).map(([tab, label]) => (
            <button type="button" key={tab} aria-pressed={activeTab === tab} onClick={() => setActiveTab(tab)}
              className="min-h-10 rounded-md px-2.5 text-sm font-medium text-muted-foreground hover:bg-muted aria-pressed:bg-brand-wash aria-pressed:text-brand-ink">
              {label} <span className="tabular-nums">({tabCounts[tab]})</span>
            </button>
          ))}
        </div>

        {bulkExportProgress && (
          <div
            className={`mb-4 rounded-md border p-3 ${
              bulkExportProgress.stage === 'failed'
                ? 'border-red-200 bg-red-50'
                : isBulkExporting
                  ? 'border-orange-200 bg-orange-50'
                  : 'border-green-200 bg-green-50'
            }`}
            aria-live="polite"
          >
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm font-medium text-gray-900">
                {bulkExportProgress.message}
              </p>
              <p className="text-xs font-medium text-gray-600">
                {bulkExportDetail} - {bulkExportPercent}%
              </p>
            </div>
            <div
              className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white"
              role="progressbar"
              aria-label="Archive export progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={bulkExportPercent}
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  bulkExportProgress.stage === 'failed'
                    ? 'bg-red-600'
                    : isBulkExporting
                      ? 'bg-orange-600'
                      : 'bg-green-600'
                }`}
                style={{ width: `${bulkExportPercent}%` }}
              />
            </div>
          </div>
        )}
        
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
          <div>
            <label htmlFor="submission-search" className="mb-1.5 block text-sm font-medium">Search submissions</label>
            <input id="submission-search" type="search" placeholder="Name, ID, email or title" value={searchInput}
              onChange={(event) => handleFilterChange('searchTerm', event.target.value)} className="field-control" />
          </div>
          <div>
            <label htmlFor="filter-research-type" className="mb-1.5 block text-sm font-medium">Research type</label>
            <select id="filter-research-type" value={filters.researchType || 'all'}
              onChange={(event) => handleFilterChange('researchType', event.target.value)} className="field-control">
              <option value="all">All research types</option>
              {uniqueResearchTypes.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="submission-sort" className="mb-1.5 block text-sm font-medium">Sort by</label>
            <select id="submission-sort" value={sort} onChange={(event) => setSort(event.target.value)} className="field-control">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name">Student name</option>
            </select>
          </div>
        </div>
      </div>

      {paginatedSubmissions.length === 0 ? (
        <div className="px-4 py-6 sm:p-5">
          <StatusMessage>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{searchInput || filters.researchType !== 'all'
                ? 'No submissions match your search and filters.'
                : activeTab === 'pending' ? 'No pending submissions.'
                : activeTab === 'cleared' ? 'No cleared submissions.' : 'No submissions yet.'}</span>
              {(searchInput || filters.researchType !== 'all') && (
                <Button type="button" variant="outline" size="sm" onClick={() => { setSearchInput(''); setFilters({ researchType: 'all' }); }}>Clear filters</Button>
              )}
            </div>
          </StatusMessage>
        </div>
      ) : (
        <table className="data-table table-fixed md:table-auto">
          <caption className="sr-only">Clearance submissions</caption>
          <thead><tr>
            <th scope="col">Student</th>
            <th scope="col" className="hidden md:table-cell">Course or program</th>
            <th scope="col" className="hidden lg:table-cell">Research type</th>
            <th scope="col" className="w-28 md:w-auto">Status</th>
            <th scope="col" className="w-[4.75rem]"><span className="sr-only sm:not-sr-only">Actions</span></th>
          </tr></thead>
          <tbody>
            {paginatedSubmissions.map((submission) => (
              <tr key={submission.id}>
                <td className="[overflow-wrap:anywhere]">
                  <button type="button" className="portal-link text-left font-semibold"
                    onClick={() => onViewSubmission(submission)}>
                    {submission.name}
                  </button>
                  <p className="mt-0.5 text-xs text-muted-foreground">{submission.studentId}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground md:hidden">{submission.level === 'undergrad' ? 'Undergraduate' : 'Graduate'}</p>
                </td>
                <td className="hidden max-w-[22rem] [overflow-wrap:anywhere] md:table-cell">
                  {submission.course}
                  <p className="mt-0.5 text-xs text-muted-foreground">{submission.level === 'undergrad' ? 'Undergraduate' : 'Graduate'}</p>
                </td>
                <td className="hidden max-w-[14rem] [overflow-wrap:anywhere] lg:table-cell">
                  {getResearchTypeLabel(submission.researchType)}
                  {!isNotApplicableResearchType(submission.researchType) && submission.adviser && <p className="mt-0.5 text-xs text-muted-foreground">{submission.adviser}</p>}
                </td>
                <td><StatusBadge status={submission.status} /></td>
                <td>
                  <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Actions for ${submission.name}`} data-submission-action={submission.id}>
                        <EllipsisVertical aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => onViewSubmission(submission)}><Eye aria-hidden="true" /> View</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleEditClick(submission)}><Edit aria-hidden="true" /> Edit</DropdownMenuItem>
                      {submission.status !== 'Cleared' && (
                        <DropdownMenuItem onClick={() => handleClearClick(submission)}><CheckCircle aria-hidden="true" /> {submission.level === 'undergrad' ? 'All clear' : 'Mark as cleared'}</DropdownMenuItem>
                      )}
                      <DropdownMenuItem onClick={() => handleDownloadClick(submission)}
                        disabled={submission.isExported || !hasStoredFile(submission) || downloadingSubmissionIds.has(submission.id)}>
                        <Download aria-hidden="true" />
                        {downloadingSubmissionIds.has(submission.id) ? 'Saving?' : submission.isExported ? 'Already downloaded' : hasStoredFile(submission) ? 'Save ZIP' : 'No archive attached'}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleDeleteClick(submission)}
                        className="text-error-ink focus:bg-error-surface focus:text-error-ink"><Trash2 aria-hidden="true" /> Delete</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {filteredSubmissions.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-4">
          <p role="status" className="text-sm tabular-nums text-muted-foreground">
            {(currentPage - 1) * ITEMS_PER_PAGE + 1}?{Math.min(currentPage * ITEMS_PER_PAGE, filteredSubmissions.length)} of {filteredSubmissions.length}
          </p>
          {totalPages > 1 && (
            <nav aria-label="Submission pagination" className="flex items-center gap-2">
              <Button type="button" size="icon" variant="outline" onClick={() => setCurrentPage((page) => Math.max(page - 1, 1))}
                disabled={currentPage === 1} aria-label="Previous page"><ChevronLeft aria-hidden="true" /></Button>
              <span className="text-sm tabular-nums">Page {currentPage} of {totalPages}</span>
              <Button type="button" size="icon" variant="outline" onClick={() => setCurrentPage((page) => Math.min(page + 1, totalPages))}
                disabled={currentPage === totalPages} aria-label="Next page"><ChevronRight aria-hidden="true" /></Button>
            </nav>
          )}
        </div>
      )}

      {dialogProps && <ConfirmationDialog {...dialogProps} />}

      {/* Edit Dialog */}
      {editDialogOpen && <EditSubmissionDialog
        isOpen={editDialogOpen}
        onOpenChange={(open) => {
          setEditDialogOpen(open);
          if (!open) {
            setSelectedSubmission(null); // Reset selected submission when dialog closes
          }
        }}
        submission={selectedSubmission}
        onUpdate={(updatedSubmission?: Student) => {
          // Update local state immediately (optimistic update) - no parent reload needed
          if (updatedSubmission && selectedSubmission) {
            setLocalSubmissions(prevSubmissions => 
              prevSubmissions.map(s => 
                s.id === selectedSubmission.id ? updatedSubmission : s
              )
            );
          }
        }}
      />}

      {/* Delete Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={deleteDialogOpen}
        onOpenChange={(open) => {
          setDeleteDialogOpen(open);
          if (!open) {
            setSelectedSubmission(null); // Reset selected submission when dialog closes
          }
        }}
        title="Delete Submission"
        description={`Are you sure you want to delete ${selectedSubmission?.name}'s submission?\n\nThis action cannot be undone. The submission and all associated files will be permanently removed from the system.`}
        confirmText="Delete"
        cancelText="Cancel"
        onConfirm={handleDeleteConfirm}
        variant="destructive"
      />
    </section>
  );
} 
