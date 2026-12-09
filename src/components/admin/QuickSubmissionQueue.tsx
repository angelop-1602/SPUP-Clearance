"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import dynamic from "next/dynamic";
import { useAdminData } from "@/components/admin/AdminSessionProvider";
import { AdminLoading, DialogLoading, PageHeader, StatusMessage } from "@/components/ui/PortalLayout";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { DEFAULT_QUEUE_FILTERS, MAX_QUEUE_PAGE, QUEUE_PAGE_SIZE, QUEUE_RESEARCH_TYPES, type QueueFilters } from "@/lib/submissions/queue-query";
import { readJsonResponse } from "@/services/http";
import type { Student } from "@/types";

const SubmissionCard = dynamic(() => import("@/components/admin/SubmissionCard").then((module) => module.SubmissionCard), { loading: DialogLoading });
const dateFormat = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });
type ApiRow = Omit<Student, "submittedAt" | "updatedAt" | "exportedAt"> & {
  submittedAt: string;
  updatedAt?: string | null;
  exportedAt?: string | null;
};
type Result = { key: string; revision: number; rows: Student[]; hasMore: boolean };

export function QuickSubmissionQueue() {
  const { openFullWorkspace, onAuthorizationLost } = useAdminData();
  const [draft, setDraft] = useState<QueueFilters>(DEFAULT_QUEUE_FILTERS);
  const [filters, setFilters] = useState<QueueFilters>(DEFAULT_QUEUE_FILTERS);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [failure, setFailure] = useState<{ key: string; revision: number; message: string } | null>(null);
  const fetching = useRef(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const key = new URLSearchParams({ ...filters, page: String(page) }).toString();
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const current = result?.key === key ? result : null;
  const error = failure?.key === key && failure.revision === revision ? failure.message : null;
  const loading = !error && current?.revision !== revision;
  const selected = current?.rows.find((row) => row.id === selectedId);

  useEffect(() => {
    const controller = new AbortController();
    fetching.current = true;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
    void (async () => {
      try {
        const response = await fetch("/api/admin/submissions/page", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.fromEntries(new URLSearchParams(key))), cache: "no-store", signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          setResult(null);
          onAuthorizationLost();
          return;
        }
        const data = await readJsonResponse<{ submissions: ApiRow[]; hasMore: boolean }>(response);
        if (controller.signal.aborted) return;
        const rows = data.submissions.map((row): Student => ({
          ...row,
          submittedAt: new Date(row.submittedAt),
          updatedAt: row.updatedAt ? new Date(row.updatedAt) : undefined,
          exportedAt: row.exportedAt ? new Date(row.exportedAt) : undefined,
        }));
        setFailure(null);
        setResult({ key, revision, rows, hasMore: data.hasMore });
      } catch {
        if (!controller.signal.aborted) setFailure({ key, revision, message: "Could not load this page. Check your filters or connection, then retry." });
      } finally {
        if (!controller.signal.aborted) fetching.current = false;
      }
    })();
    return () => { controller.abort(); fetching.current = false; };
  }, [key, revision, onAuthorizationLost]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    const schedule = () => {
      if (disposed || timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (fetching.current) schedule();
        else refresh();
      }, 750);
    };
    const channel = supabase.channel("admin-quick-queue")
      .on("postgres_changes", { event: "*", schema: "public", table: "submissions" }, schedule)
      .subscribe((status: string) => { if (status === "SUBSCRIBED") schedule(); });
    const periodic = setInterval(() => { if (document.visibilityState === "visible") schedule(); }, 120_000);
    window.addEventListener("focus", schedule);
    return () => {
      disposed = true;
      clearTimeout(timer);
      clearInterval(periodic);
      window.removeEventListener("focus", schedule);
      void supabase.removeChannel(channel);
    };
  }, [refresh]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSelectedId(null);
    setPage(1);
    setFilters({ ...draft, search: draft.search.trim() });
    refresh();
  }

  function changePage(next: number) {
    setSelectedId(null);
    setPage(next);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Clearance dashboard" description="Browse and inspect submissions without loading the entire database." />
        <Button type="button" onClick={openFullWorkspace}>Full management</Button>
      </div>
      <p className="text-sm text-muted-foreground">Full management includes dashboard totals, editing, bulk clearance and archive export. Duplicate review also uses the complete dataset.</p>
      <section className="portal-surface" aria-labelledby="quick-queue-heading" aria-busy={loading}>
        <div className="space-y-4 border-b border-line p-4 sm:p-5">
          <h2 id="quick-queue-heading" className="text-lg font-semibold tracking-tight">Quick submission queue</h2>
          <form onSubmit={applyFilters} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1 text-sm font-medium">Search text
              <input type="search" maxLength={160} value={draft.search} onChange={(event) => setDraft((previous) => ({ ...previous, search: event.target.value }))} placeholder="Enter a search term" className="field-control block w-full" />
            </label>
            <label className="space-y-1 text-sm font-medium">Search by
              <select value={draft.field} onChange={(event) => setDraft((previous) => ({ ...previous, field: event.target.value as QueueFilters["field"] }))} className="field-control block w-full">
                <option value="name">Student name</option><option value="student_id">Student ID</option><option value="email">Email</option><option value="research_title">Research title</option>
              </select>
            </label>
            <label className="space-y-1 text-sm font-medium">Status
              <select value={draft.status} onChange={(event) => setDraft((previous) => ({ ...previous, status: event.target.value as QueueFilters["status"] }))} className="field-control block w-full">
                <option value="all">All statuses</option><option value="Submitted">Pending review</option><option value="Cleared">Cleared</option>
              </select>
            </label>
            <label className="space-y-1 text-sm font-medium">Research type
              <select value={draft.researchType} onChange={(event) => setDraft((previous) => ({ ...previous, researchType: event.target.value as QueueFilters["researchType"] }))} className="field-control block w-full">
                {QUEUE_RESEARCH_TYPES.map((type) => <option key={type} value={type}>{type === "all" ? "All research types" : type}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-sm font-medium">Sort by
              <select value={draft.sort} onChange={(event) => setDraft((previous) => ({ ...previous, sort: event.target.value as QueueFilters["sort"] }))} className="field-control block w-full">
                <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name</option>
              </select>
            </label>
            <div className="flex flex-wrap items-end gap-2">
              <Button type="submit">Apply filters</Button>
              <Button type="button" variant="outline" onClick={() => { setDraft(DEFAULT_QUEUE_FILTERS); setFilters(DEFAULT_QUEUE_FILTERS); setPage(1); setSelectedId(null); refresh(); }}>Reset</Button>
            </div>
          </form>
        </div>
        {error && <div className="p-4"><StatusMessage tone="error">{error} <button type="button" className="portal-link" onClick={refresh}>Retry</button></StatusMessage></div>}
        {!current && loading && <div className="p-4"><AdminLoading label="Loading submission page…" /></div>}
        {current && (
          <>
            {current.rows.length === 0 ? <div className="p-4"><StatusMessage>No submissions on this page. Try another filter or go back a page.</StatusMessage></div> : (
              <table className="data-table table-fixed sm:table-auto">
                <caption className="sr-only">Current page of clearance submissions</caption>
                <thead><tr><th scope="col">Student</th><th scope="col" className="hidden sm:table-cell">Research type</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead>
                <tbody>{current.rows.map((row) => (
                  <tr key={row.id}>
                    <td className="[overflow-wrap:anywhere]"><p className="font-medium">{row.name}</p><p className="text-xs text-muted-foreground">{row.studentId} · {dateFormat.format(row.submittedAt)}</p><p className="text-xs text-muted-foreground sm:hidden">{row.researchType}</p></td>
                    <td className="hidden [overflow-wrap:anywhere] sm:table-cell">{row.researchType}</td>
                    <td><StatusBadge status={row.status} /></td>
                    <td><Button type="button" variant="outline" size="sm" disabled={!!error} onClick={() => setSelectedId(row.id)}>View<span className="sr-only"> {row.name}</span></Button></td>
                  </tr>
                ))}</tbody>
              </table>
            )}
          </>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-4 sm:p-5">
          <p role="status" className="text-sm text-muted-foreground">Page {page.toLocaleString()} · Up to {QUEUE_PAGE_SIZE} records{loading ? " · Updating…" : ""}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={refresh}>Refresh</Button>
            <Button type="button" variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => changePage(page - 1)}>Previous</Button>
            <Button type="button" variant="outline" size="sm" disabled={!current?.hasMore || page >= MAX_QUEUE_PAGE || loading || !!error} onClick={() => changePage(page + 1)}>Next</Button>
          </div>
        </div>
      </section>
      {selected && <SubmissionCard submission={selected} onClose={() => setSelectedId(null)} onUpdate={refresh} />}
    </div>
  );
}
