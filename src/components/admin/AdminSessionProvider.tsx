"use client";

import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { LoginForm } from "@/components/admin/LoginForm";
import { AdminLoading, PageHeader } from "@/components/ui/PortalLayout";
import { onAuthStateChange, subscribeToSubmissions, type AdminQueueBootstrap } from "@/services/submissions";
import type { AdminUser, Student } from "@/types";
import { QueuePageCache } from "@/lib/submissions/queue-cache";
import { DEFAULT_QUEUE_FILTERS } from "@/lib/submissions/queue-query";
import { QueueSessionPreview, clearQueueSessionPreview } from "@/lib/submissions/queue-session-preview";
import type { SnapshotProgress } from "@/lib/submissions/snapshot-stream";

type LoadState = "loading" | "ready" | "error";
type AdminData = {
  queueCache: QueuePageCache<{ rows: Student[]; hasMore: boolean }>;
  queuePreview: QueueSessionPreview;
  submissions: Student[];
  setSubmissions: Dispatch<SetStateAction<Student[]>>;
  loadState: LoadState;
  preview: SnapshotProgress<Student> | null;
  refresh: () => void;
  fullWorkspace: boolean;
  openFullWorkspace: () => void;
  closeFullWorkspace: () => void;
  onAuthorizationLost: () => void;
};
const AdminDataContext = createContext<AdminData | null>(null);

export function useAdminData() {
  const value = useContext(AdminDataContext);
  if (!value) throw new Error("Admin data is only available after authorization");
  return value;
}

// A keyed component keeps private records scoped to the verified user and
// discards them on logout, identity change, or departure from the admin area.
function AuthorizedAdmin({ children, user, onLogout, isDuplicates, initialPage }: {
  children: ReactNode;
  user: AdminUser;
  onLogout: () => void;
  isDuplicates: boolean;
  initialPage?: AdminQueueBootstrap;
}) {
  const [queueCache] = useState(() => {
    const cache = new QueuePageCache<AdminQueueBootstrap>();
    if (initialPage) cache.prime(new URLSearchParams({ ...DEFAULT_QUEUE_FILTERS, page: "1" }).toString(), initialPage);
    return cache;
  });
  const [queuePreview] = useState(() => new QueueSessionPreview(user.uid));
  useEffect(() => () => queueCache.clear(), [queueCache]);
  const endSession = useCallback(() => {
    queueCache.clear();
    clearQueueSessionPreview();
    onLogout();
  }, [queueCache, onLogout]);
  const [fullWorkspace, setFullWorkspace] = useState(false);
  const [snapshotRequested, setSnapshotRequested] = useState(isDuplicates);
  const snapshotEnabled = snapshotRequested || isDuplicates;
  const openFullWorkspace = useCallback(() => {
    queueCache.clear();
    queuePreview.clearPages();
    setSnapshotRequested(true);
    setFullWorkspace(true);
  }, [queueCache, queuePreview]);
  const closeFullWorkspace = useCallback(() => {
    queueCache.clear();
    queuePreview.clearPages();
    setFullWorkspace(false);
  }, [queueCache, queuePreview]);
  useEffect(() => {
    if (isDuplicates) {
      queueCache.clear();
      queuePreview.clearPages();
      setSnapshotRequested(true);
    }
  }, [isDuplicates, queueCache, queuePreview]);

  const [submissions, setSubmissions] = useState<Student[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [preview, setPreview] = useState<SnapshotProgress<Student> | null>(null);
  const refreshRef = useRef<() => void>(() => {});
  const refresh = useCallback(() => refreshRef.current(), []);

  useEffect(() => {
    if (!snapshotEnabled) return;
    const subscription = subscribeToSubmissions((rows) => {
      setSubmissions(rows);
      setPreview(null);
      setLoadState("ready");
    }, (status) => {
      setPreview(null);
      if (status === 401 || status === 403) {
        setSubmissions([]);
        endSession();
        return;
      }
      setLoadState("error");
    }, setPreview);
    refreshRef.current = subscription.refresh;
    return () => {
      refreshRef.current = () => {};
      subscription.dispose();
    };
  }, [endSession, snapshotEnabled]);

  return (
    <AdminDataContext.Provider value={{ queueCache, queuePreview, submissions, setSubmissions, loadState, preview, refresh, fullWorkspace, openFullWorkspace, closeFullWorkspace, onAuthorizationLost: endSession }}>
      <AdminLayout user={user} onLogout={endSession} currentPage={isDuplicates ? "admin-duplicates" : "admin"}>
        {children}
      </AdminLayout>
    </AdminDataContext.Provider>
  );
}

export function AdminSessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const [bootstrap, setBootstrap] = useState<{ uid: string; page: AdminQueueBootstrap } | null>(null);
  const verifiedUid = useRef<string | null>(null);
  const isDuplicates = usePathname() === "/admin/duplicates";
  const clearUser = useCallback(() => { clearQueueSessionPreview(); verifiedUid.current = null; setBootstrap(null); setUser(null); }, []);

  useEffect(() => onAuthStateChange((verifiedUser, initialPage) => {
    if (verifiedUser) {
      const preview = new QueueSessionPreview(verifiedUser.uid);
      preview.activate();
      if (initialPage) {
        preview.write(1, initialPage);
        setBootstrap({ uid: verifiedUser.uid, page: initialPage });
      } else if (verifiedUid.current !== verifiedUser.uid) setBootstrap(null);
    } else {
      clearQueueSessionPreview();
      setBootstrap(null);
    }
    verifiedUid.current = verifiedUser?.uid ?? null;
    setUser(verifiedUser);
    setIsChecking(false);
  }, "admin", () => toast.error("Could not verify administrator access."), (uid) => {
    // The browser identity only chooses the request strategy. No preview is
    // displayed until the server independently verifies identity and role.
    return verifiedUid.current !== uid && window.location.pathname === "/admin" &&
      !new QueueSessionPreview(uid).read(1);
  }), []);

  if (isChecking) return (
    <main id="main-content" tabIndex={-1} className="portal-width portal-section space-y-5">
      <PageHeader title={isDuplicates ? "Duplicate Submissions" : "Clearance dashboard"} />
      <AdminLoading label="Checking administrator access…" />
    </main>
  );
  if (!user) return <LoginForm area={isDuplicates ? "duplicates" : "admin"} />;
  return <AuthorizedAdmin key={user.uid} user={user} onLogout={clearUser} isDuplicates={isDuplicates} initialPage={bootstrap?.uid === user.uid ? bootstrap.page : undefined}>{children}</AuthorizedAdmin>;
}
