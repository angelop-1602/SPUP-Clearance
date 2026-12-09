"use client";

import { toast } from "sonner";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { readJsonResponse, RequestError } from "@/services/http";
import type { AdminUser, CoordinatorSubmission, Student } from "@/types";
import type { UndergradParticipantKey } from "@/utils/undergradClearance";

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
    signal,
  }));
  return submissions.map((submission) => ({ ...submission, submittedAt: new Date(submission.submittedAt) }));
}

export function subscribeToSubmissions(
  callback: (submissions: Student[]) => void,
  onError: (status?: number) => void,
) {
  const controller = new AbortController();
  const supabase = createSupabaseBrowserClient();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false;
  let dirty = false;

  const emit = async () => {
    if (inFlight || controller.signal.aborted) return;
    inFlight = true;
    dirty = false;

    try {
      const { submissions } = await readJsonResponse<{ submissions: ApiStudent[] }>(
        await fetch("/api/admin/submissions", { cache: "no-store", signal: controller.signal }),
      );
      if (!controller.signal.aborted) callback(submissions.map(normalizeStudent));
    } catch (error) {
      if (!controller.signal.aborted) onError(error instanceof RequestError ? error.status : undefined);
    } finally {
      inFlight = false;
      if (dirty) refresh();
    }
  };

  const refresh = () => {
    if (controller.signal.aborted) return;
    dirty = true;
    if (inFlight || timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      void emit();
    }, 350);
  };

  const channel = supabase.channel("admin-submissions")
    .on("postgres_changes", { event: "*", schema: "public", table: "submissions" }, refresh)
    .subscribe((status: string) => { if (status === "SUBSCRIBED") refresh(); });

  void emit();
  window.addEventListener("focus", refresh);

  return {
    refresh,
    dispose() {
      controller.abort();
      clearTimeout(timer);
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

export async function adminLogout() {
  const { error } = await createSupabaseBrowserClient().auth.signOut({ scope: "local" });
  if (error) throw new Error("Sign-out failed. Please try again.");
}

export function onAuthStateChange(
  callback: (user: AdminUser | null) => void,
  area: StaffArea = "admin",
  onError?: () => void,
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
    void getStaffSession(area, controller.signal).then((user) => {
      if (!controller.signal.aborted) callback(user);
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
