"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type JSZip from "jszip";
import { readZipEntry, validatePreviewArchive } from "@/lib/uploads/preview";
import { createPreviewSession } from "@/lib/uploads/preview-session";
import { toast } from "sonner";
import Image from "next/image";
import { Student } from "@/types";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { useConfirmation } from "@/hooks/useConfirmation";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { restoreSubmissionFocus } from "@/components/admin/restoreSubmissionFocus";
import { getResearchTypeLabel, isNotApplicableResearchType } from "@/utils/researchType";
import { downloadSubmissionAsZipFile } from "@/services/exportService";
import type { BulkExportProgress } from "@/services/exportService";
import {
  getSubmissionDownloadPath,
  markSubmissionAsExported,
  setUndergradAllClear,
  updateSubmissionStatus,
  updateUndergradParticipantClearance,
} from "@/services/submissions";
import { getUndergradClearanceState } from "@/utils/undergradClearance";
import {
  getExportProgressDetail,
  getExportProgressPercent,
} from "@/utils/exportProgress";

interface SubmissionCardProps {
  submission: Student;
  onClose: () => void;
  onUpdate: () => void;
}

type PreviewType = "none" | "pdf" | "image" | "text" | "unsupported";

const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "gif", "bmp", "webp"]);
const TEXT_EXTENSIONS = new Set(["txt", "md", "csv", "json", "log", "xml", "yaml", "yml", "tsv"]);
const MAX_ARCHIVE_PREVIEW_BYTES = 50 * 1024 * 1024;

function hasStoredFile(submission: Student): boolean {
  return Boolean(submission.zipPath);
}

function getFileExtension(path: string): string {
  const fileName = path.split("/").pop() ?? path;
  const dotIndex = fileName.lastIndexOf(".");
  if (dotIndex < 0) return "";
  return fileName.slice(dotIndex + 1).toLowerCase();
}

function getPreviewType(path: string): PreviewType {
  const extension = getFileExtension(path);
  if (extension === "pdf") return "pdf";
  if (IMAGE_EXTENSIONS.has(extension)) return "image";
  if (TEXT_EXTENSIONS.has(extension)) return "text";
  return "unsupported";
}

function hasPdfSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

function getMimeType(path: string, type: PreviewType): string {
  if (type === "pdf") return "application/pdf";
  if (type === "image") {
    const extension = getFileExtension(path);
    if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
    if (extension === "png") return "image/png";
    if (extension === "gif") return "image/gif";
    if (extension === "bmp") return "image/bmp";
    if (extension === "webp") return "image/webp";
    return "image/*";
  }
  if (type === "text") return "text/plain";
  return "application/octet-stream";
}

export function SubmissionCard(props: SubmissionCardProps) {
  // Never reuse an archive or private preview across submission/storage identities.
  const { id, zipPath, isExported } = props.submission;
  return <SubmissionCardContent key={JSON.stringify([id, zipPath, Boolean(isExported)])} {...props} />;
}

function SubmissionCardContent({ submission, onClose, onUpdate }: SubmissionCardProps) {
  const { confirm, dialogProps } = useConfirmation();
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isUpdatingClearance, setIsUpdatingClearance] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<BulkExportProgress | null>(null);

  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [loadedEntries, setLoadedEntries] = useState<{ path: string }[] | null>(null);
  const zipEntries = loadedEntries ?? (submission.fileList ?? []).map((path) => ({ path }));
  const [archiveSession] = useState(() => createPreviewSession<JSZip>());
  const previewRequest = useRef<AbortController | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const [filesError, setFilesError] = useState<string | null>(null);

  const [selectedPreviewPath, setSelectedPreviewPath] = useState("");
  const [previewType, setPreviewTypeState] = useState<PreviewType>("none");
  const [previewText, setPreviewText] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isPreviewDialogOpen, setIsPreviewDialogOpen] = useState(false);

  const undergradClearance = useMemo(() => {
    if (submission.level !== "undergrad") return null;
    return getUndergradClearanceState(submission);
  }, [submission]);
  const isNotApplicable = isNotApplicableResearchType(submission.researchType);

  const releasePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setPreviewUrl(null);
  }, []);

  useEffect(() => {
    return () => {
      previewRequest.current?.abort();
      archiveSession.reset();
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    };
  }, [archiveSession]);

  useEffect(() => {
    if (!isDownloading) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDownloading]);

  const formatDate = (date?: Date) => {
    if (!date) return "N/A";
    return new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  };

  const handleStatusUpdate = async (newStatus: "Submitted" | "Cleared") => {
    setIsUpdatingStatus(true);
    try {
      await updateSubmissionStatus(submission.id, newStatus);
      toast.success(`Status updated to ${newStatus}`);
      onUpdate();
    } catch (error) {
      console.error("Error updating status:", error);
      toast.error("Failed to update status. Please try again.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const loadZipContents = useCallback((): Promise<JSZip | null> => archiveSession.load(async (scopeSignal) => {
    const signal = AbortSignal.any([scopeSignal, AbortSignal.timeout(60_000)]);
    setIsLoadingFiles(true);
    setFilesError(null);

    try {
      const response = await fetch(getSubmissionDownloadPath(submission.id), { cache: "no-store", signal });
      if (!response.ok || !response.body) throw new Error("The archive could not be loaded.");
      const length = Number(response.headers.get("content-length"));
      if (length > MAX_ARCHIVE_PREVIEW_BYTES) {
        await response.body.cancel().catch(() => undefined);
        throw new Error("This archive is too large to preview. Download the ZIP to open it.");
      }
      const reader = response.body.getReader();
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let byteLength = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          byteLength += value.byteLength;
          if (byteLength > MAX_ARCHIVE_PREVIEW_BYTES) {
            await reader.cancel().catch(() => undefined);
            throw new Error("This archive is too large to preview. Download the ZIP to open it.");
          }
          chunks.push(new Uint8Array(value));
        }
      } finally {
        reader.releaseLock();
      }
      signal.throwIfAborted();
      // Assemble once, avoiding an intermediate Blob and its additional copy.
      const bytes = new Uint8Array(byteLength);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      chunks.length = 0;
      validatePreviewArchive(bytes);
      const { default: Zip } = await import("jszip");
      signal.throwIfAborted();
      const loadedZip = await Zip.loadAsync(bytes);
      signal.throwIfAborted();
      const entries: { path: string }[] = [];
      loadedZip.forEach((relativePath, entry) => {
        if (!entry.dir) entries.push({ path: relativePath });
      });

      entries.sort((a, b) => a.path.localeCompare(b.path));

      setLoadedEntries(entries);
      return loadedZip;
    } catch (error: unknown) {
      if (!scopeSignal.aborted) {
        setFilesError(error instanceof Error ? error.message : "Failed to load submitted files.");
      }
      // Reject so the shared cache permits a later retry.
      throw error;
    } finally {
      if (!scopeSignal.aborted) setIsLoadingFiles(false);
    }
  }).catch(() => null), [archiveSession, submission.id]);

  const handlePreviewFile = useCallback(async (path: string) => {
    previewRequest.current?.abort();
    const controller = new AbortController();
    previewRequest.current = controller;
    const signal = AbortSignal.any([controller.signal, archiveSession.signal]);
    setSelectedPreviewPath(path);
    setPreviewError(null);
    setPreviewText("");
    setIsLoadingPreview(true);
    releasePreviewUrl();

    try {
      // An unsupported extension does not need to download the whole archive.
      let type = getPreviewType(path);
      if (type === "unsupported") {
        setPreviewTypeState(type);
        return;
      }
      const activeZip = await loadZipContents();
      signal.throwIfAborted();
      if (!activeZip) {
        throw new Error("Could not load ZIP archive for preview.");
      }

      const file = activeZip.file(path);
      if (!file) throw new Error("File not found in ZIP archive.");

      const bytes = await readZipEntry(file, type === "text" ? 256 * 1024 : 20 * 1024 * 1024, signal);
      signal.throwIfAborted();
      if (hasPdfSignature(bytes)) {
        type = "pdf";
      } else if (type === "pdf") {
        throw new Error("The file content is not a PDF.");
      }
      setPreviewTypeState(type);

      if (type === "text") {
        const text = new TextDecoder("utf-8").decode(bytes);
        setPreviewText(text);
        return;
      }

      const blob = new Blob([bytes], { type: getMimeType(path, type) });
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setPreviewUrl(url);
    } catch (error: unknown) {
      if (!signal.aborted) setPreviewError(error instanceof Error ? error.message : "Failed to preview file.");
    } finally {
      if (!signal.aborted) setIsLoadingPreview(false);
    }
  }, [archiveSession, loadZipContents, releasePreviewUrl]);

  const openPreviewDialog = (path: string) => {
    setIsPreviewDialogOpen(true);
    void handlePreviewFile(path);
  };

  const closePreviewDialog = () => {
    previewRequest.current?.abort();
    setIsLoadingPreview(false);
    setIsPreviewDialogOpen(false);
    setSelectedPreviewPath("");
    setPreviewTypeState("none");
    setPreviewText("");
    setPreviewError(null);
    releasePreviewUrl();
  };

  const downloadEntry = async (relativePath: string) => {
    const signal = archiveSession.signal;
    try {
      const activeZip = await loadZipContents();
      signal.throwIfAborted();
      if (!activeZip) {
        throw new Error("Could not load ZIP archive for download.");
      }
      const file = activeZip.file(relativePath);
      if (!file) return;

      const bytes = await readZipEntry(file, MAX_ARCHIVE_PREVIEW_BYTES, signal);
      signal.throwIfAborted();
      const blob = new Blob([bytes]);
      const sanitizedName = submission.name.replace(/[^a-zA-Z0-9\s]/g, "").replace(/\s+/g, "_");
      const baseName = relativePath.split("/").pop() || "file";
      const fileName = `${sanitizedName}_${submission.id}_${baseName}`;
      const url = URL.createObjectURL(blob);

      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch (error) {
      if (!signal.aborted) {
        console.error("Failed to download entry", error);
        toast.error("Failed to download file.");
      }
    }
  };

  const handleDownloadZip = async () => {
    if (submission.isExported) {
      toast.info("This submission was already downloaded.");
      return;
    }

    if (!hasStoredFile(submission)) {
      toast.info("No file is attached to this submission.");
      return;
    }

    setIsDownloading(true);
    setDownloadProgress({
      stage: "preparing",
      current: 0,
      total: 1,
      submission,
      message: `Preparing ${submission.name}'s ZIP file.`,
    });
    const toastId = `download-${submission.id}`;
    toast.loading(`Choose where to save ${submission.name}'s ZIP file...`, { id: toastId });

    try {
      await downloadSubmissionAsZipFile(submission, {
        onProgress: (progress) => {
          setDownloadProgress(progress);
          toast.loading(progress.message, { id: toastId });
        },
      });

      if (submission.status !== "Cleared") {
        toast.success("ZIP saved for review. The cloud archive was kept.", { id: toastId });
        return;
      }

      const shouldDelete = await confirm({
        title: "Remove the cloud copy?",
        description: `${submission.name}'s ZIP is saved locally. The submission will be marked downloaded either way.`,
        confirmText: "Remove cloud copy",
        cancelText: "Keep cloud copy",
        variant: "destructive",
      });

      setDownloadProgress({
        stage: "marking",
        current: 1,
        total: 1,
        submission,
        message: shouldDelete
          ? `Deleting confirmed cloud files for ${submission.name}.`
          : `Marking ${submission.name}'s download while keeping cloud files.`,
      });
      await markSubmissionAsExported(submission.id, shouldDelete);
      toast.success(
        shouldDelete
          ? `Downloaded ${submission.name}'s submission and requested cloud archive cleanup.`
          : `Downloaded ${submission.name}'s submission. Stored documents were kept.`,
        { id: toastId }
      );
      setDownloadProgress({
        stage: "completed",
        current: 1,
        total: 1,
        submission,
        message: `Finished downloading ${submission.name}.`,
      });
      onUpdate();
    } catch (error) {
      console.error("Download error:", error);
      const message = error instanceof DOMException && error.name === "AbortError"
        ? "Download cancelled. The submission was not marked downloaded."
        : error instanceof Error
          ? error.message
          : "Failed to download file. Please try again.";
      setDownloadProgress({
        stage: "failed",
        current: 0,
        total: 1,
        submission,
        message,
      });
      toast.error(message, { id: toastId });
    } finally {
      setIsDownloading(false);
    }
  };

  const handleToggleParticipantClearance = async (
    participantKey: "leader" | `member:${number}`,
    nextState: boolean
  ) => {
    setIsUpdatingClearance(true);
    try {
      await updateUndergradParticipantClearance(submission.id, participantKey, nextState, submission.version);
      toast.success("Participant clearance updated.");
      onUpdate();
    } catch (error) {
      console.error("Failed to update participant clearance:", error);
      toast.error(error instanceof Error ? error.message : "Could not update participant clearance.");
      onUpdate();
    } finally {
      setIsUpdatingClearance(false);
    }
  };

  const handleAllClear = async () => {
    setIsUpdatingClearance(true);
    try {
      await setUndergradAllClear(submission.id, true);
      toast.success("All participants marked as cleared.");
      onUpdate();
    } catch (error) {
      console.error("Failed to set all clear:", error);
      toast.error("Failed to set all-clear state.");
    } finally {
      setIsUpdatingClearance(false);
    }
  };

  const downloadPercent = downloadProgress ? getExportProgressPercent(downloadProgress) : 0;
  const downloadDetail = downloadProgress ? getExportProgressDetail(downloadProgress) : "";

  return (
    <>
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="block max-h-[94dvh] overflow-y-auto p-0 sm:max-w-6xl" showCloseButton={false}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restoreSubmissionFocus(submission.id);
        }}>
        <div className="flex flex-col items-center border-b border-line bg-brand-wash px-4 pt-5 sm:px-6">
          <div className="flex w-full items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col items-start">
              <DialogTitle className="text-xl text-gray-900">Submission details</DialogTitle>
              <DialogDescription className="mt-1 break-all text-xs">ID {submission.id}</DialogDescription>
            </div>
            <DialogClose className="min-h-11 rounded-md px-3 text-sm font-medium text-brand-ink hover:bg-surface/70">Close</DialogClose>
          </div>

          <div className="flex flex-wrap justify-between items-center my-4 w-full gap-4">
            <div className="flex items-center space-x-3">
              <span className="text-sm font-medium text-gray-700">Status:</span>
              <StatusBadge status={submission.status} />
            </div>

            <div className="flex space-x-2">
              {submission.isExported ? (
                <div className="flex items-center space-x-2 px-4 py-2 bg-gray-100 rounded-md">
                  <span className="text-sm text-gray-600">Already downloaded</span>
                </div>
              ) : hasStoredFile(submission) ? (
                <Button
                  type="button"
                  onClick={handleDownloadZip}
                  disabled={isDownloading}
                  className="bg-primary hover:bg-primary/80 text-white px-4 py-2 rounded-md text-sm font-medium transition-colors"
                >
                  {isDownloading ? "Saving?" : "Save ZIP"}
                </Button>
              ) : (
                <div className="flex items-center space-x-2 px-4 py-2 bg-gray-100 rounded-md">
                  <span className="text-sm text-gray-600">No ZIP file attached</span>
                </div>
              )}
            </div>
          </div>

          {downloadProgress && (
            <div
              className={`mb-4 w-full rounded-md border p-3 ${
                downloadProgress.stage === "failed"
                  ? "border-red-200 bg-red-50"
                  : isDownloading
                    ? "border-orange-200 bg-orange-50"
                    : "border-green-200 bg-green-50"
              }`}
              aria-live="polite"
            >
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm font-medium text-gray-900">
                  {downloadProgress.message}
                </p>
                <p className="text-xs font-medium text-gray-600">
                  {downloadDetail} - {downloadPercent}%
                </p>
              </div>
              <div
                className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white"
                role="progressbar"
                aria-label="Archive export progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={downloadPercent}
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    downloadProgress.stage === "failed"
                      ? "bg-red-600"
                      : isDownloading
                        ? "bg-orange-600"
                        : "bg-green-600"
                  }`}
                  style={{ width: `${downloadPercent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="space-y-6 p-4 sm:p-6">
          <div className="grid min-w-0 grid-cols-1 gap-5 [overflow-wrap:anywhere] md:grid-cols-3">
            <div className="space-y-4">
              <h3 className="text-lg font-medium text-gray-900 border-b border-gray-200 pb-2">Submission Metadata</h3>
              <div className="space-y-3 text-sm">
                <div>
                  <p className="font-medium text-gray-700">Submission ID</p>
                  <p className="text-gray-900 font-mono break-all">{submission.id}</p>
                </div>
                <div>
                  <p className="font-medium text-gray-700">Status</p>
                  <div className="mt-1"><StatusBadge status={submission.status} /></div>
                </div>
                <div>
                  <p className="font-medium text-gray-700">Academic Level</p>
                  <p className="text-gray-900 capitalize">{submission.level}</p>
                </div>
                <div>
                  <p className="font-medium text-gray-700">Submitted At</p>
                  <p className="text-gray-900">{formatDate(submission.submittedAt)}</p>
                </div>
                <div>
                  <p className="font-medium text-gray-700">Last Updated</p>
                  <p className="text-gray-900">{formatDate(submission.updatedAt)}</p>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-lg font-medium text-gray-900 border-b border-gray-200 pb-2">Basic Information</h3>
              <div className="space-y-3 text-sm">
                <div>
                  <p className="font-medium text-gray-700">{submission.level === "undergrad" ? "Leader Name" : "Full Name"}</p>
                  <p className="text-gray-900">{submission.name || "N/A"}</p>
                </div>
                <div>
                  <p className="font-medium text-gray-700">Email</p>
                  <p className="text-gray-900">{submission.email || "N/A"}</p>
                </div>
                <div>
                  <p className="font-medium text-gray-700">Student ID</p>
                  <p className="text-gray-900">{submission.studentId || "N/A"}</p>
                </div>
                <div>
                  <p className="font-medium text-gray-700">Course</p>
                  <p className="text-gray-900">{submission.course || "N/A"}</p>
                </div>
                <div>
                  <p className="font-medium text-gray-700">Graduation</p>
                  <p className="text-gray-900">{submission.graduationMonth || "N/A"} {submission.graduationYear || ""}</p>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-lg font-medium text-gray-900 border-b border-gray-200 pb-2">Research Information</h3>
              <div className="space-y-3 text-sm">
                <div>
                  <p className="font-medium text-gray-700">Research Type</p>
                  <p className="text-gray-900">{getResearchTypeLabel(submission.researchType)}</p>
                </div>
                <div>
                  <p className="font-medium text-gray-700">Research Title</p>
                  <p className="text-gray-900">
                    {isNotApplicable ? "N/A" : submission.researchTitle || "N/A"}
                  </p>
                </div>
                <div>
                  <p className="font-medium text-gray-700">Adviser</p>
                  <p className="text-gray-900">
                    {isNotApplicable ? "N/A" : submission.adviser || "N/A"}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {undergradClearance && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-gray-200 pb-2">
                <h3 className="text-lg font-medium text-gray-900">Undergraduate Clearance Progress</h3>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-600">{undergradClearance.clearedCount} / {undergradClearance.totalCount} cleared</span>
                  <button
                    type="button"
                    onClick={() => { void handleAllClear(); }}
                    disabled={isUpdatingClearance || undergradClearance.allCleared}
                    className="min-h-9 rounded-md px-3 py-1.5 text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 disabled:bg-gray-400 disabled:cursor-not-allowed"
                  >
                    {undergradClearance.allCleared ? "All Cleared" : "All Clear"}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {undergradClearance.participants.map((participant) => (
                  <div key={participant.key} className="border border-gray-200 rounded-md p-3 bg-gray-50">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-gray-900">{participant.name}</p>
                        <p className="text-xs text-gray-600">{participant.role === "leader" ? "Leader" : "Member"} - {participant.studentId}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => { void handleToggleParticipantClearance(participant.key, !participant.isCleared); }}
                        disabled={isUpdatingClearance}
                        className={`min-h-9 rounded-md px-2.5 py-1 text-xs font-medium ${participant.isCleared ? "bg-pending-surface text-pending-ink hover:bg-pending-border" : "bg-cleared-surface text-cleared-ink hover:bg-cleared-border"} disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed`}
                      >
                        {participant.isCleared ? "Mark Submitted" : "Mark Cleared"}
                      </button>
                    </div>
                    <div className="mt-2"><StatusBadge status={participant.isCleared ? "Cleared" : "Submitted"} /></div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h3 className="text-lg font-medium text-gray-900 border-b border-gray-200 pb-2">Submitted Files</h3>
            {submission.isExported ? (
              <p className="text-sm text-gray-600">
                {submission.zipPath ? "Archive retained in cloud storage after export." : "Archive removed from active storage."}
              </p>
            ) : !hasStoredFile(submission) ? (
              <p className="text-sm text-gray-600">No submitted files are attached to this submission.</p>
            ) : (
              <div className="space-y-4">
                {isLoadingFiles && <p className="text-sm text-gray-600">Loading submitted files...</p>}
                {filesError && <p className="text-sm text-red-600">{filesError}</p>}
                {!isLoadingFiles && !filesError && zipEntries.length > 0 && (
                  <p className="text-xs text-gray-500">
                    Tip: First preview/download may take a moment while the ZIP archive is loaded.
                  </p>
                )}

                {!isLoadingFiles && !filesError && zipEntries.length === 0 && (
                  <div className="border border-gray-200 rounded-md p-4 bg-gray-50">
                    <p className="text-sm text-gray-700 mb-3">
                      File list is not loaded yet for this submission.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        void loadZipContents();
                      }}
                      className="px-3 py-2 rounded-md text-sm font-medium text-white bg-primary hover:bg-primary/90"
                    >
                      Load Submitted Files
                    </button>
                  </div>
                )}

                {!isLoadingFiles && !filesError && zipEntries.length > 0 && (
                  <div className="border border-gray-200 rounded-md max-h-80 overflow-auto">
                    <ul className="divide-y divide-gray-200">
                      {zipEntries.map((entry) => (
                        <li key={entry.path} className="p-3 text-sm flex items-start justify-between gap-2">
                          <span className="font-mono text-gray-900 break-all">{entry.path}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => openPreviewDialog(entry.path)}
                              className="min-h-9 rounded-md px-2 py-1 text-xs font-medium text-white bg-primary hover:bg-primary/90"
                            >
                              Preview
                            </button>
                            <button
                              type="button"
                              onClick={() => { void downloadEntry(entry.path); }}
                              className="min-h-9 rounded-md px-2 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700"
                            >
                              Download
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
            <button onClick={onClose} className="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors">
              Close
            </button>

            {submission.level === "grad" && submission.status === "Submitted" && (
              <button
                onClick={() => { void handleStatusUpdate("Cleared"); }}
                disabled={isUpdatingStatus}
                className={`px-4 py-2 rounded-md text-sm font-medium text-white transition-colors ${isUpdatingStatus ? "bg-gray-400 cursor-not-allowed" : "bg-primary hover:bg-primary/80"}`}
              >
                {isUpdatingStatus ? "Updating..." : "Mark as Cleared"}
              </button>
            )}

            {submission.level === "grad" && submission.status === "Cleared" && (
              <button
                onClick={() => { void handleStatusUpdate("Submitted"); }}
                disabled={isUpdatingStatus}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${isUpdatingStatus ? "bg-muted text-muted-foreground cursor-not-allowed" : "bg-pending-surface text-pending-ink hover:bg-pending-border"}`}
              >
                {isUpdatingStatus ? "Updating..." : "Mark as Submitted"}
              </button>
            )}
          </div>

          <Dialog open={isPreviewDialogOpen} onOpenChange={(open) => { if (!open) closePreviewDialog(); }}>
            <DialogContent showCloseButton={false} className="flex h-[86dvh] flex-col gap-0 p-0 sm:max-w-5xl">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
                  <div>
                    <DialogTitle className="text-gray-900">Document preview</DialogTitle>
                    <DialogDescription className="mt-1">Preview images, text, and supported PDFs.</DialogDescription>
                  </div>
                  <button
                    type="button"
                    onClick={closePreviewDialog}
                    className="px-3 py-1.5 text-sm rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
                  >
                    Close Preview
                  </button>
                </div>

                <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
                  <div className="max-h-32 lg:max-h-none lg:w-80 border-b lg:border-b-0 lg:border-r border-gray-200 overflow-auto">
                    <ul className="divide-y divide-gray-200">
                      {zipEntries.map((entry) => (
                        <li key={`preview-${entry.path}`}>
                          <button
                            type="button"
                            onClick={() => {
                              void handlePreviewFile(entry.path);
                            }}
                            className={`w-full text-left px-3 py-2 text-sm ${
                              selectedPreviewPath === entry.path
                                ? "bg-blue-50 text-blue-700"
                                : "hover:bg-gray-50 text-gray-700"
                            }`}
                          >
                            <span className="font-mono break-all">{entry.path}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex-1 p-4 overflow-auto">
                    <p className="text-xs text-gray-500 mb-2 break-all">
                      {selectedPreviewPath
                        ? `Preview: ${selectedPreviewPath}`
                        : "Select a file from the list."}
                    </p>

                    {isLoadingPreview && (
                      <p role="status" className="text-sm text-gray-600">Loading preview...</p>
                    )}

                    {previewError && (
                      <p role="alert" className="text-sm text-error-ink">{previewError}</p>
                    )}

                    {!isLoadingPreview && !previewError && previewType === "none" && (
                      <p className="text-sm text-gray-500">
                        Select a file from the left panel to preview.
                      </p>
                    )}

                    {!isLoadingPreview &&
                      !previewError &&
                      previewType === "unsupported" && (
                        <p className="text-sm text-gray-500">
                          Preview is not available for this file type. Use Download.
                        </p>
                      )}

                    {!isLoadingPreview &&
                      !previewError &&
                      previewType === "pdf" &&
                      previewUrl && (
                        <>
                          <iframe title="PDF preview" src={previewUrl} sandbox=""
                            className="h-[56vh] w-full rounded-md border border-gray-200" />
                          <button type="button" onClick={() => { void downloadEntry(selectedPreviewPath); }}
                            className="mt-2 text-sm font-medium text-primary underline">Download PDF</button>
                        </>
                      )}

                    {!isLoadingPreview &&
                      !previewError &&
                      previewType === "image" &&
                      previewUrl && (
                        <div className="bg-gray-50 border border-gray-200 rounded-md p-2">
                          <Image
                            src={previewUrl}
                            alt="File preview"
                            width={1200}
                            height={800}
                            unoptimized
                            className="max-h-[62vh] w-full object-contain"
                          />
                        </div>
                      )}

                    {!isLoadingPreview &&
                      !previewError &&
                      previewType === "text" && (
                        <pre className="text-xs text-gray-800 whitespace-pre-wrap break-words bg-gray-50 border border-gray-200 rounded-md p-3 max-h-[62vh] overflow-auto">
                          {previewText}
                        </pre>
                      )}
                  </div>
                </div>
            </DialogContent>
          </Dialog>
        </div>
      </DialogContent>
    </Dialog>
    {dialogProps && <ConfirmationDialog {...dialogProps} />}
    </>
  );
}

