"use client";

import { useEffect, useState } from "react";
import { LoginForm } from "@/components/admin/LoginForm";
import { Navigation } from "@/components/ui/Navigation";
import { PageHeader, PortalFooter, StatusMessage } from "@/components/ui/PortalLayout";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Button } from "@/components/ui/button";
import { useDebounce } from "@/hooks/useDebounce";
import { adminLogout, onAuthStateChange, searchCoordinatorSubmissions } from "@/services/submissions";
import type { AdminUser, CoordinatorSubmission } from "@/types";
import { toast } from "sonner";

const dateFormat = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });

function normalizeValue(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

export default function CoordinatorsPage() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const query = normalizeValue(searchTerm);
  const debouncedQuery = useDebounce(query, 400);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{
    query: string;
    retry: number;
    rows: CoordinatorSubmission[] | null;
  } | null>(null);
  const uid = user?.uid;

  useEffect(() => onAuthStateChange((session) => {
    setUser(session);
    setIsLoadingAuth(false);
  }, "coordinator", () => toast.error("Could not verify access. Please try signing in again.")), []);

  useEffect(() => {
    if (!uid || debouncedQuery.length < 2) return;
    const controller = new AbortController();

    searchCoordinatorSubmissions(debouncedQuery, controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) setResult({ query: debouncedQuery, retry, rows });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ query: debouncedQuery, retry, rows: null });
      });

    return () => controller.abort();
  }, [debouncedQuery, retry, uid]);

  if (isLoadingAuth) return <main id="main-content" tabIndex={-1} className="portal-width portal-section"><StatusMessage>Checking staff access…</StatusMessage></main>;
  if (!user) return <LoginForm area="coordinator" />;

  async function handleSignOut() {
    try {
      await adminLogout();
      setUser(null);
      setSearchTerm("");
      setResult(null);
    } catch {
      toast.error("Sign-out failed. Please try again.");
    }
  }

  const currentResult = result?.query === query && result.retry === retry ? result : null;

  return (
    <div className="flex min-h-dvh flex-col">
      <Navigation currentPage="coordinators" showAdminLink={false} user={user} onLogout={handleSignOut} />
      <main id="main-content" tabIndex={-1} className="portal-width portal-section flex-1 space-y-5">
        <PageHeader title="Coordinator Submission Lookup" description="Check whether a student or group leader has submitted a clearance request." />
        <div role="search" className="portal-surface p-4 sm:p-6">
          <label htmlFor="coordinator-search" className="mb-2 block text-sm font-semibold">Student name or ID</label>
          <input id="coordinator-search" type="search" maxLength={160} autoComplete="off"
            value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)}
            aria-describedby="coordinator-search-help" className="field-control max-w-xl"
            placeholder="e.g. Juan Dela Cruz or 2021-12345" />
          <p id="coordinator-search-help" className="mt-2 text-sm text-muted-foreground">Enter at least two characters of the student or leader name, or student ID.</p>
        </div>
        {query.length < 2 ? (
          <StatusMessage>Search results will appear here.</StatusMessage>
        ) : !currentResult ? (
          <StatusMessage>Searching submissions…</StatusMessage>
        ) : currentResult.rows === null ? (
          <StatusMessage tone="error">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>Could not load submissions. Check your connection and try again.</span>
              <Button type="button" variant="outline" size="sm" onClick={() => setRetry((attempt) => attempt + 1)}>Retry search</Button>
            </div>
          </StatusMessage>
        ) : currentResult.rows.length === 0 ? (
          <StatusMessage>No matching submissions. Try another name or student ID.</StatusMessage>
        ) : (
          <section className="portal-surface" aria-labelledby="lookup-results">
            <div className="border-b border-line px-4 py-3 sm:px-5">
              <h2 id="lookup-results" className="font-semibold">Search results</h2>
              <p role="status" className="mt-1 text-sm text-muted-foreground">{currentResult.rows.length} matching {currentResult.rows.length === 1 ? "submission" : "submissions"}</p>
            </div>
            <table className="data-table table-fixed sm:table-auto">
              <caption className="sr-only">Matching clearance submissions</caption>
              <thead><tr>
                <th scope="col">Student</th>
                <th scope="col" className="w-28 sm:w-auto">Status</th>
                <th scope="col" className="hidden md:table-cell">Submitted</th>
                <th scope="col" className="hidden sm:table-cell">Submission ID</th>
              </tr></thead>
              <tbody>
                {currentResult.rows.map((row) => (
                  <tr key={row.id}>
                    <td className="[overflow-wrap:anywhere]">
                      <p className="font-medium">{row.name}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{row.studentId} · {row.level === "undergrad" ? "Undergraduate" : "Graduate"}</p>
                      <p className="mt-1 text-xs text-muted-foreground md:hidden">{dateFormat.format(row.submittedAt)}</p>
                      <p className="mt-1 text-xs text-muted-foreground sm:hidden"><span className="sr-only">Submission ID </span><span className="font-mono">{row.id}</span></p>
                    </td>
                    <td><StatusBadge status={row.status} /></td>
                    <td className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{dateFormat.format(row.submittedAt)}</td>
                    <td className="hidden [overflow-wrap:anywhere] font-mono text-xs text-muted-foreground sm:table-cell">{row.id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </main>
      <PortalFooter />
    </div>
  );
}
