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
import { QUEUE_PREFETCH_PAGES } from "@/lib/submissions/queue-cache";
import type { QueuePreviewPage } from "@/lib/submissions/queue-session-preview";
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
type RestoredPage = QueuePreviewPage & { key: string };

function pageKey(filters: QueueFilters, page: number) {
  return new URLSearchParams({ ...filters, page: String(page) }).toString();
}

// Persist only the unfiltered newest queue; do not persist search terms.
function defaultPageNumber(key: string): number | undefined {
  const page = Number(new URLSearchParams(key).get("page"));
  return key === pageKey(DEFAULT_QUEUE_FILTERS, page) ? page : undefined;
}

export function QuickSubmissionQueue() {
  const { queueCache, queuePreview, openFullWorkspace, onAuthorizationLost } = useAdminData();
  const [draft, setDraft] = useState<QueueFilters>(DEFAULT_QUEUE_FILTERS);
  const [filters, setFilters] = useState<QueueFilters>(DEFAULT_QUEUE_FILTERS);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const key = pageKey(filters, page);
  const [result, setResult] = useState<Result | null>(() => {
    const cached = queueCache.peek(key);
    return cached ? { key, revision, ...cached } : null;
  });
  const [restored, setRestored] = useState<RestoredPage | null>(() => {
    const cached = queuePreview.read(1);
    return cached ? { key, ...cached } : null;
  });
  const [failure, setFailure] = useState<{ key: string; revision: number; message: string } | null>(null);
  const fetching = useRef(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const refresh = useCallback(() => {
    queueCache.clear();
    queuePreview.clearPages();
    setRevision((value) => value + 1);
  }, [queueCache, queuePreview]);
  const live = result?.key === key ? result : null;
  const current = live ?? (restored?.key === key ? restored : null);
  const error = failure?.key === key && failure.revision === revision ? failure.message : null;
  const loading = !error && live?.revision !== revision;
  const selected = live?.rows.find((row) => row.id === selectedId);

  useEffect(() => {
    let disposed = false;
    fetching.current = true;
    const load = (targetKey: string) => queueCache.load(targetKey, async (signal) => {
      const response = await fetch("/api/admin/submissions/page", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new URLSearchParams(targetKey))), cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      });
      signal.throwIfAborted();
      if (response.status === 401 || response.status === 403) {
        queueCache.clear();
        onAuthorizationLost();
        throw new Error("Administrator access lost");
      }
      const data = await readJsonResponse<{ submissions: ApiRow[]; hasMore: boolean }>(response);
      const rows = data.submissions.map((row): Student => ({
        ...row,
        submittedAt: new Date(row.submittedAt),
        updatedAt: row.updatedAt ? new Date(row.updatedAt) : undefined,
        exportedAt: row.exportedAt ? new Date(row.exportedAt) : undefined,
      }));
      signal.throwIfAborted();
      const defaultPage = defaultPageNumber(targetKey);
      if (defaultPage !== undefined) queuePreview.write(defaultPage, { rows, hasMore: data.hasMore });
      return { rows, hasMore: data.hasMore };
    });

    void (async () => {
      let data: { rows: Student[]; hasMore: boolean };
      try {
        data = await load(key);
        if (disposed) return;
        setFailure(null);
        setResult({ key, revision, ...data });
        setRestored(null);
      } catch {
        if (!disposed) {
          setRestored(null);
          setFailure({ key, revision, message: "Could not load this page. Check your filters or connection, then retry." });
        }
        return;
      } finally {
        if (!disposed) fetching.current = false;
      }

      // Yield to the visible page; only prefetch a small sequential window.
      const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
      for (let offset = 1; offset <= QUEUE_PREFETCH_PAGES && data.hasMore && page + offset <= MAX_QUEUE_PAGE; offset++) {
        if (disposed || document.visibilityState !== "visible" || connection?.saveData) break;
        try {
          data = await load(pageKey(filters, page + offset));
        } catch {
          // A speculative failure must not replace the visible page or show a toast.
          break;
        }
      }
    })();
    return () => { disposed = true; fetching.current = false; };
  }, [key, revision, filters, page, queueCache, queuePreview, onAuthorizationLost]);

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

  function navigateTo(nextFilters: QueueFilters, nextPage: number) {
    const nextKey = pageKey(nextFilters, nextPage);
    setSelectedId(null);
    if (nextKey === key) {
      refresh();
      return;
    }
    const cached = queueCache.peek(nextKey);
    setFailure(null);
    setResult(cached ? { key: nextKey, revision, ...cached } : null);
    const defaultPage = defaultPageNumber(nextKey);
    const preview = cached || defaultPage === undefined ? undefined : queuePreview.read(defaultPage);
    setRestored(preview ? { key: nextKey, ...preview } : null);
    setFilters(nextFilters);
    setPage(nextPage);
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigateTo({ ...draft, search: draft.search.trim() }, 1);
  }

  function changePage(next: number) {
    navigateTo(filters, next);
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
              <Button type="button" variant="outline" onClick={() => { setDraft(DEFAULT_QUEUE_FILTERS); navigateTo(DEFAULT_QUEUE_FILTERS, 1); }}>Reset</Button>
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
                    <td><Button type="button" variant="outline" size="sm" disabled={loading || !!error} onClick={() => setSelectedId(row.id)}>View<span className="sr-only"> {row.name}</span></Button></td>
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
            <Button type="button" variant="outline" size="sm" disabled={page <= 1 || (loading && !current)} onClick={() => changePage(page - 1)}>Previous</Button>
            <Button type="button" variant="outline" size="sm" disabled={!current?.hasMore || page >= MAX_QUEUE_PAGE || (loading && !current) || !!error} onClick={() => changePage(page + 1)}>Next</Button>
          </div>
        </div>
      </section>
      {selected && <SubmissionCard submission={selected} onClose={() => setSelectedId(null)} onUpdate={refresh} />}
    </div>
  );
}
