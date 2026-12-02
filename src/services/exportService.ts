"use client";

import { Student } from '@/types';
import { getSubmissionDownloadPath } from '@/services/submissions';

/**
 * Export Service for downloading and managing cleared submissions
 */

interface BulkExportFailure {
  submission: Student;
  error: string;
}

export interface BulkFolderExportResult {
  exported: Student[];
  failed: BulkExportFailure[];
}

export type BulkExportStage =
  | 'selecting-folder'
  | 'preparing'
  | 'downloading'
  | 'extracting'
  | 'writing'
  | 'marking'
  | 'completed'
  | 'failed';

export interface BulkExportProgress {
  stage: BulkExportStage;
  current: number;
  total: number;
  submission?: Student;
  message: string;
  bytesLoaded?: number;
  bytesTotal?: number;
  filesWritten?: number;
  filesTotal?: number;
}

export interface BulkFolderExportOptions {
  onProgress?: (progress: BulkExportProgress) => void;
}

interface DownloadProgress {
  loaded: number;
  total?: number;
}

function sanitizePathSegment(value: string, fallback: string) {
  const safe = value
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '_')
    .replace(/^\.+|\.+$/g, '')
    .trim();

  return safe || fallback;
}

function getTimestampForFolderName() {
  const now = new Date();
  const pad = (value: number) => value.toString().padStart(2, '0');

  return [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
  ].join('-') + `_${pad(now.getHours())}-${pad(now.getMinutes())}`;
}

function getSubmissionFolderName(submission: Student) {
  const safeName = sanitizePathSegment(submission.name, 'Student').slice(0, 50);
  const safeStudentId = sanitizePathSegment(submission.studentId, 'No_ID').slice(0, 30);
  const safeSubmissionId = sanitizePathSegment(submission.id, 'Submission').slice(0, 45);

  return `${safeName}_${safeStudentId}_${safeSubmissionId}`;
}

function getSubmissionZipFileName(submission: Student) {
  return `${getSubmissionFolderName(submission)}.zip`;
}

async function saveSubmissionZip(
  root: FileSystemDirectoryHandle,
  submission: Student,
  onProgress?: (progress: DownloadProgress) => void
) {
  const response = await fetch(getSubmissionDownloadPath(submission.id), { cache: 'no-store' });
  if (!response.ok || !response.body) {
    throw new Error(`Could not download ZIP (${response.status})`);
  }

  const total = Number(response.headers.get('content-length')) || undefined;
  let loaded = 0;
  try {
    const file = await root.getFileHandle(getSubmissionZipFileName(submission), { create: true });
    const writable = await file.createWritable();
    const progress = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        loaded += chunk.byteLength;
        onProgress?.({ loaded, total });
        controller.enqueue(chunk);
      },
      flush() {
        if (total && loaded !== total) throw new Error('The ZIP download was incomplete.');
      },
    });
    await response.body.pipeThrough(progress).pipeTo(writable);
  } catch (error) {
    if (!response.body.locked) await response.body.cancel().catch(() => undefined);
    throw error;
  }
}

/**
 * Downloads a submission ZIP and writes the completed ZIP file into a
 * user-selected directory using the File System Access API.
 *
 * The caller should only mark the submission as downloaded after this resolves.
 */
export async function downloadSubmissionAsZipFile(
  submission: Student,
  options: BulkFolderExportOptions = {}
): Promise<void> {
  if (typeof window === 'undefined') {
    throw new Error('This action must run in the browser.');
  }

  // Feature detection for File System Access API
  // @ts-expect-error: showDirectoryPicker is experimental but present in Chromium
  if (typeof window.showDirectoryPicker !== 'function') {
    throw new Error('ZIP export requires a Chromium browser (showDirectoryPicker not available).');
  }

  if (!submission) {
    throw new Error('Invalid submission data.');
  }

  const sanitizedName = sanitizePathSegment(submission.name, 'Student');
  const safeId = (() => {
    const base = sanitizedName || 'Student';
    const trimmed = base.slice(0, 27);
    return `sub-${trimmed}`; // <= 31 chars
  })();

  options.onProgress?.({
    stage: 'selecting-folder',
    current: 0,
    total: 1,
    submission,
    message: `Choose where to save ${submission.name}'s ZIP file.`,
  });

  // Ask for the folder first so cancellation never starts a network transfer.
  // @ts-expect-error: showDirectoryPicker is experimental but present in Chromium
  const rootDirHandle: FileSystemDirectoryHandle = await window.showDirectoryPicker({
    id: safeId,
    mode: 'readwrite'
  });

  options.onProgress?.({
    stage: 'preparing',
    current: 0,
    total: 1,
    submission,
    message: `Preparing ZIP file for ${submission.name}.`,
  });

  options.onProgress?.({
    stage: 'downloading',
    current: 1,
    total: 1,
    submission,
    message: `Downloading ZIP for ${submission.name}.`,
  });

  await saveSubmissionZip(rootDirHandle, submission, ({ loaded, total }) => {
    options.onProgress?.({
      stage: 'downloading',
      current: 1,
      total: 1,
      submission,
      message: `Downloading ZIP for ${submission.name}.`,
      bytesLoaded: loaded,
      bytesTotal: total,
    });
  });

  options.onProgress?.({
    stage: 'completed',
    current: 1,
    total: 1,
    submission,
    message: `Finished saving ${submission.name}'s ZIP file.`,
  });
}

export async function bulkDownloadSubmissionsAsZipFiles(
  submissions: Student[],
  options: BulkFolderExportOptions = {}
): Promise<BulkFolderExportResult> {
  if (typeof window === 'undefined') {
    throw new Error('This action must run in the browser.');
  }

  // @ts-expect-error: showDirectoryPicker is experimental but present in Chromium
  if (typeof window.showDirectoryPicker !== 'function') {
    throw new Error('Bulk ZIP export requires a Chromium browser.');
  }

  if (submissions.length === 0) {
    return { exported: [], failed: [] };
  }

  options.onProgress?.({
    stage: 'selecting-folder',
    current: 0,
    total: submissions.length,
    message: 'Choose a destination folder for the ZIP export.',
  });

  // @ts-expect-error: showDirectoryPicker is experimental but present in Chromium
  const targetDirHandle: FileSystemDirectoryHandle = await window.showDirectoryPicker({
    id: 'cprint-clearance-bulk-export',
    mode: 'readwrite'
  });

  options.onProgress?.({
    stage: 'preparing',
    current: 0,
    total: submissions.length,
    message: 'Creating the export folder for ZIP files.',
  });

  const exportRoot = await targetDirHandle.getDirectoryHandle(
    `CPRINT_Clearance_Export_${getTimestampForFolderName()}`,
    { create: true }
  );
  const result: BulkFolderExportResult = {
    exported: [],
    failed: [],
  };

  for (const [index, submission] of submissions.entries()) {
    const current = index + 1;

    try {
      options.onProgress?.({
        stage: 'downloading',
        current,
        total: submissions.length,
        submission,
        message: `Downloading ZIP for ${submission.name}.`,
      });

      await saveSubmissionZip(exportRoot, submission, ({ loaded, total }) => {
        options.onProgress?.({
          stage: 'downloading',
          current,
          total: submissions.length,
          submission,
          message: `Downloading ZIP for ${submission.name}.`,
          bytesLoaded: loaded,
          bytesTotal: total,
        });
      });

      result.exported.push(submission);
      options.onProgress?.({
        stage: 'completed',
        current,
        total: submissions.length,
        submission,
        message: `Finished saving ${submission.name}'s ZIP file.`,
      });
    } catch (error) {
      result.failed.push({
        submission,
        error: error instanceof Error ? error.message : 'Unknown export error',
      });
      options.onProgress?.({
        stage: 'failed',
        current,
        total: submissions.length,
        submission,
        message: `Could not export ${submission.name}. Continuing with the next submission.`,
      });
    }
  }

  return result;
}
