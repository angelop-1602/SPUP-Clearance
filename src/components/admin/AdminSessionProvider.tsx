"use client";

import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { LoginForm } from "@/components/admin/LoginForm";
import { AdminLoading, PageHeader } from "@/components/ui/PortalLayout";
import { onAuthStateChange, subscribeToSubmissions } from "@/services/submissions";
import type { AdminUser, Student } from "@/types";
import { QueuePageCache } from "@/lib/submissions/queue-cache";
import type { SnapshotProgress } from "@/lib/submissions/snapshot-stream";

type LoadState = "loading" | "ready" | "error";
type AdminData = {
  queueCache: QueuePageCache<{ rows: Student[]; hasMore: boolean }>;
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
function AuthorizedAdmin({ children, user, onLogout, isDuplicates }: {
  children: ReactNode;
  user: AdminUser;
  onLogout: () => void;
  isDuplicates: boolean;
}) {
  const [queueCache] = useState(() => new QueuePageCache<{ rows: Student[]; hasMore: boolean }>());
  useEffect(() => () => queueCache.clear(), [queueCache]);
  const [fullWorkspace, setFullWorkspace] = useState(false);
  const [snapshotRequested, setSnapshotRequested] = useState(isDuplicates);
  const snapshotEnabled = snapshotRequested || isDuplicates;
  const openFullWorkspace = useCallback(() => {
    queueCache.clear();
    setSnapshotRequested(true);
    setFullWorkspace(true);
  }, [queueCache]);
  const closeFullWorkspace = useCallback(() => {
    queueCache.clear();
    setFullWorkspace(false);
  }, [queueCache]);
  useEffect(() => {
    if (isDuplicates) {
      queueCache.clear();
      setSnapshotRequested(true);
    }
  }, [isDuplicates, queueCache]);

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
        queueCache.clear();
        setSubmissions([]);
        onLogout();
        return;
      }
      setLoadState("error");
    }, setPreview);
    refreshRef.current = subscription.refresh;
    return () => {
      refreshRef.current = () => {};
      subscription.dispose();
    };
  }, [onLogout, snapshotEnabled, queueCache]);

  return (
    <AdminDataContext.Provider value={{ queueCache, submissions, setSubmissions, loadState, preview, refresh, fullWorkspace, openFullWorkspace, closeFullWorkspace, onAuthorizationLost: onLogout }}>
      <AdminLayout user={user} onLogout={onLogout} currentPage={isDuplicates ? "admin-duplicates" : "admin"}>
        {children}
      </AdminLayout>
    </AdminDataContext.Provider>
  );
}

export function AdminSessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const isDuplicates = usePathname() === "/admin/duplicates";
  const clearUser = useCallback(() => setUser(null), []);

  useEffect(() => onAuthStateChange((verifiedUser) => {
    setUser(verifiedUser);
    setIsChecking(false);
  }, "admin", () => toast.error("Could not verify administrator access.")), []);

  if (isChecking) return (
    <main id="main-content" tabIndex={-1} className="portal-width portal-section space-y-5">
      <PageHeader title={isDuplicates ? "Duplicate Submissions" : "Clearance dashboard"} />
      <AdminLoading label="Checking administrator access…" />
    </main>
  );
  if (!user) return <LoginForm area={isDuplicates ? "duplicates" : "admin"} />;
  return <AuthorizedAdmin key={user.uid} user={user} onLogout={clearUser} isDuplicates={isDuplicates}>{children}</AuthorizedAdmin>;
}
