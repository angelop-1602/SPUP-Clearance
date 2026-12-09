"use client";

import { toast } from "sonner";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { readJsonResponse, RequestError } from "@/services/http";
import { changedSubmissionIds, mergeSubmissionChanges, MAX_CHANGED_SUBMISSIONS } from "@/lib/submissions/realtime-sync";
import { splitBulkClearBatches } from "@/lib/submissions/bulk-clearance";
import type { AdminUser, CoordinatorSubmission, Student } from "@/types";
import { readSubmissionSnapshot, type SnapshotProgress } from "@/lib/submissions/snapshot-stream";
import type { UndergradParticipantKey } from "@/utils/undergradClearance";
import { resolveStaffSession, type StaffBootstrap } from "@/lib/submissions/staff-bootstrap";

type ApiStudent = Omit<Student, "submittedAt" | "updatedAt" | "exportedAt"> & {
  submittedAt: string;
  updatedAt?: string | null;
  exportedAt?: string | null;
};
type StaffArea = "admin" | "coordinator";

function normalizeStudent(value: ApiStudent): Student {
  return {
    ...value,
    submittedAt: new Date(value.submittedAt),
    updatedAt: value.updatedAt ? new Date(value.updatedAt) : undefined,
    exportedAt: value.exportedAt ? new Date(value.exportedAt) : undefined,
  };
}

export async function searchCoordinatorSubmissions(searchTerm: string, signal: AbortSignal) {
  const { submissions } = await readJsonResponse<{
    submissions: Array<Omit<CoordinatorSubmission, "submittedAt"> & { submittedAt: string }>;
  }>(await fetch("/api/coordinator-lookup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ search: searchTerm }),
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  }));
  return submissions.map((submission) => ({ ...submission, submittedAt: new Date(submission.submittedAt) }));
}

export function subscribeToSubmissions(
  callback: (submissions: Student[] | ((previous: Student[]) => Student[])) => void,
  onError: (status?: number) => void,
  onProgress?: (progress: SnapshotProgress<Student> | null) => void,
) {
  const controller = new AbortController();
  const supabase = createSupabaseBrowserClient();
  const pendingIds = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false;
  let needsFull = true;
  let hasSnapshot = false;
  let connectedOnce = false;
  let startedSnapshot = false;
  let lastFull = 0;
  let attemptedStream = false;

  const loadFullSnapshot = async (signal: AbortSignal): Promise<Student[]> => {
    if (!attemptedStream) {
      attemptedStream = true;
      try {
        const response = await fetch("/api/admin/submissions/stream", { cache: "no-store", signal });
        if (!response.ok) {
          await readJsonResponse<never>(response);
        }
        const rows = await readSubmissionSnapshot<ApiStudent>(response, (progress) => {
          if (!signal.aborted) onProgress?.({ rows: progress.rows.map(normalizeStudent), loaded: progress.loaded });
        });
        return rows.map(normalizeStudent);
      } catch (error) {
        if (!signal.aborted) onProgress?.(null);
        // Never fall back around an authorization failure or an aborted request.
        if (signal.aborted || (error instanceof RequestError && (error.status === 401 || error.status === 403))) throw error;
        // A proxy, old deployment or interrupted stream can use the existing JSON API.
      }
    }
    const { submissions } = await readJsonResponse<{ submissions: ApiStudent[] }>(
      await fetch("/api/admin/submissions", { cache: "no-store", signal }),
    );
    return submissions.map(normalizeStudent);
  };

  const schedule = (delay = 350) => {
    if (controller.signal.aborted || inFlight || timer !== undefined) return;
    if (!needsFull && pendingIds.size === 0) return;
    timer = setTimeout(() => {
      timer = undefined;
      void emit();
    }, delay);
  };

  const emit = async () => {
    if (inFlight || controller.signal.aborted) return;
    if (!needsFull && pendingIds.size === 0) return;
    inFlight = true;
    const full = needsFull || !hasSnapshot;
    const ids = full ? [] : [...pendingIds].slice(0, MAX_CHANGED_SUBMISSIONS);
    if (full) {
      startedSnapshot = true;
      needsFull = false;
      pendingIds.clear();
    } else {
      ids.forEach((id) => pendingIds.delete(id));
    }

    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(full ? 30_000 : 15_000)]);
      const rows = full
        ? await loadFullSnapshot(signal)
        : (await readJsonResponse<{ submissions: ApiStudent[] }>(await fetch("/api/admin/submissions/changes", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids }), cache: "no-store", signal,
        }))).submissions.map(normalizeStudent);
      if (controller.signal.aborted) return;
      if (full) {
        onProgress?.(null);
        hasSnapshot = true;
        lastFull = Date.now();
        callback(rows);
      } else {
        callback((previous) => mergeSubmissionChanges(previous, ids, rows));
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (full) onProgress?.(null);
      const status = error instanceof RequestError ? error.status : undefined;
      if (status === 401 || status === 403) {
        needsFull = false;
        pendingIds.clear();
        controller.abort();
        onError(status);
      } else if (!full) {
        // One full reconciliation recovers a failed or incompatible delta.
        needsFull = true;
      } else {
        // Do not loop continuously on a failed full request.
        // A later event, explicit retry, focus or periodic check can recover.
        onError(status);
      }
    } finally {
      inFlight = false;
      schedule();
    }
  };

  const refresh = () => {
    if (controller.signal.aborted) return;
    needsFull = true;
    schedule();
  };

  const channel = supabase.channel("admin-submissions")
    .on("postgres_changes", { event: "*", schema: "public", table: "submissions" }, (payload: { new: unknown; old: unknown }) => {
      if (controller.signal.aborted) return;
      const ids = changedSubmissionIds(payload);
      if (!ids) {
        refresh();
        return;
      }
      ids.forEach((id) => pendingIds.add(id));
      // Large bursts are cheaper and safer to reconcile as one snapshot.
      if (pendingIds.size > MAX_CHANGED_SUBMISSIONS * 3) {
        pendingIds.clear();
        needsFull = true;
      }
      schedule();
    })
    .subscribe((status: string) => {
      if (status !== "SUBSCRIBED" || controller.signal.aborted) return;
      if (connectedOnce || startedSnapshot) refresh();
      else {
        // When the socket connects promptly, start only one initial fetch.
        clearTimeout(timer);
        timer = undefined;
        schedule(0);
      }
      connectedOnce = true;
    });

  // Do not block the dashboard indefinitely on the realtime handshake.
  schedule(350);
  window.addEventListener("focus", refresh);
  const reconciliation = setInterval(() => {
    if (document.visibilityState === "visible" && Date.now() - lastFull >= 120_000) refresh();
  }, 120_000);

  return {
    refresh,
    dispose() {
      controller.abort();
      clearTimeout(timer);
      clearInterval(reconciliation);
      window.removeEventListener("focus", refresh);
      void supabase.removeChannel(channel);
    },
  };
}

function submissionUrl(id: string, suffix = "") {
  return `/api/admin/submissions/${encodeURIComponent(id)}${suffix}`;
}

async function changeSubmission(id: string, suffix: string, method: "PATCH" | "DELETE", body?: object, headers: Record<string, string> = {}) {
  const result = await readJsonResponse<{ submission?: ApiStudent; storageCleanupPending?: boolean }>(
    await fetch(submissionUrl(id, suffix), {
      method,
      headers: body ? { ...headers, "Content-Type": "application/json" } : headers,
      ...(body && { body: JSON.stringify(body) }),
    }),
  );
  if (result.storageCleanupPending) {
    toast.warning("The record was updated. Cloud archive cleanup is pending.");
  }
  return result.submission ? normalizeStudent(result.submission) : undefined;
}

export async function updateSubmissionStatus(id: string, status: Student["status"]) {
  return changeSubmission(id, "/status", "PATCH", { status });
}

export async function updateSubmissionDetails(id: string, updates: Partial<Student>) {
  return changeSubmission(id, "", "PATCH", updates);
}

export async function updateUndergradParticipantClearance(
  id: string,
  participantKey: UndergradParticipantKey,
  isCleared: boolean,
  version: number,
) {
  return changeSubmission(id, "/participants", "PATCH", { participantKey, isCleared, version });
}

export async function setUndergradAllClear(id: string, isCleared = true) {
  return changeSubmission(id, "/participants", "PATCH", { all: true, isCleared });
}

// A failed request can have committed some writes. Never retry it blindly.
export async function bulkClearSubmissions(
  submissions: readonly Student[],
  onProgress?: (completed: number, total: number) => void,
) {
  const cleared = new Map<string, Student>();
  let completed = 0;
  for (const batch of splitBulkClearBatches(submissions)) {
    const requested = new Set(batch.map((row) => row.id));
    try {
      const response = await fetch("/api/admin/submissions/bulk-clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: batch.map(({ id, version }) => ({ id, version })) }),
        cache: "no-store",
        signal: AbortSignal.timeout(60_000),
      });
      const result = await readJsonResponse<{ cleared: ApiStudent[] }>(response);
      if (!Array.isArray(result.cleared)) throw new Error("Invalid bulk clearance response");
      for (const row of result.cleared) {
        if (requested.has(row.id) && row.status === "Cleared") cleared.set(row.id, normalizeStudent(row));
      }
    } catch {
      // Stop on network/auth/server errors; reconcile via the existing refresh callback.
      break;
    }
    completed += batch.length;
    onProgress?.(completed, submissions.length);
  }
  return { cleared: [...cleared.values()], unconfirmedCount: submissions.length - cleared.size };
}

export async function markSubmissionAsExported(id: string, deleteFromStorage: boolean) {
  return changeSubmission(id, "/export", "PATCH", { deleteFromStorage });
}

export async function deleteSubmission(id: string, version: number) {
  return changeSubmission(id, "", "DELETE", undefined, { "If-Match": `"${version}"` });
}

export function getSubmissionDownloadPath(id: string) {
  return submissionUrl(id, "/download");
}

async function getStaffSession(area: StaffArea, signal?: AbortSignal): Promise<AdminUser | null> {
  const timeout = AbortSignal.timeout(12_000);
  const response = await fetch(area === "admin" ? "/api/admin/me" : "/api/coordinator-lookup", {
    cache: "no-store",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (response.status === 401 || response.status === 403) return null;
  const { user } = await readJsonResponse<{ user: AdminUser }>(response);
  return user;
}

export type AdminQueueBootstrap = { rows: Student[]; hasMore: boolean };

async function getAdminBootstrap(signal: AbortSignal): Promise<StaffBootstrap<AdminUser, AdminQueueBootstrap>> {
  const response = await fetch("/api/admin/submissions/page", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: "{}", cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
  });
  if (response.status === 401 || response.status === 403) return { user: null };
  const data = await readJsonResponse<{ user: AdminUser; submissions: ApiStudent[]; hasMore: boolean }>(response);
  if (!data.user || typeof data.user.uid !== "string" || typeof data.user.email !== "string" ||
      !Array.isArray(data.submissions) || data.submissions.length > 10 || typeof data.hasMore !== "boolean") {
    throw new Error("Invalid administrator bootstrap response");
  }
  return { user: data.user, page: { rows: data.submissions.map(normalizeStudent), hasMore: data.hasMore } };
}

export async function adminLogout() {
  const { error } = await createSupabaseBrowserClient().auth.signOut({ scope: "local" });
  if (error) throw new Error("Sign-out failed. Please try again.");
}

export function onAuthStateChange(
  callback: (user: AdminUser | null, initialPage?: AdminQueueBootstrap) => void,
  area: StaffArea = "admin",
  onError?: () => void,
  shouldBootstrapAdmin?: (uid: string) => boolean,
) {
  const supabase = createSupabaseBrowserClient();
  let pending: AbortController | undefined;
  const { data } = supabase.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
    pending?.abort();
    if (event === "SIGNED_OUT" || !session) {
      callback(null);
      return;
    }
    const controller = new AbortController();
    pending = controller;
    const bootstrap = area === "admin" && shouldBootstrapAdmin?.(session.user.id)
      ? () => getAdminBootstrap(controller.signal) : undefined;
    void resolveStaffSession(controller.signal, () => getStaffSession(area, controller.signal), bootstrap).then(({ user, page }) => {
      if (!controller.signal.aborted) callback(user, page);
    }).catch(() => {
      if (!controller.signal.aborted) {
        callback(null);
        onError?.();
      }
    });
  });
  return () => {
    pending?.abort();
    data.subscription.unsubscribe();
  };
}
