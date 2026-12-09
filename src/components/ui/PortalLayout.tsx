import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, className }: {
  title: string;
  description?: string;
  className?: string;
}) {
  return (
    <div className={cn("page-heading", className)}>
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </div>
  );
}

export function PortalFooter() {
  return (
    <footer className="border-t border-line">
      <div className="portal-width flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-5 text-sm text-muted-foreground">
        <span>St. Paul University Philippines · CPRINT</span>
        <a href="mailto:cprint@spup.edu.ph" className="portal-link">Contact CPRINT</a>
      </div>
    </footer>
  );
}

export function StatusMessage({ children, tone = "neutral", className }: {
  children: ReactNode;
  tone?: "neutral" | "error";
  className?: string;
}) {
  return (
    <div role={tone === "error" ? "alert" : "status"}
      className={cn("status-message", tone === "error" && "border-error-border bg-error-surface text-error-ink", className)}>
      {children}
    </div>
  );
}

export function AdminLoading({ label = "Loading submissions…" }: { label?: string }) {
  return (
    <section aria-busy="true" className="portal-surface space-y-4 p-4 sm:p-5">
      <p role="status" className="text-sm font-medium text-muted-foreground">{label}</p>
      <div aria-hidden="true" className="space-y-3 motion-safe:animate-pulse">
        <div className="flex gap-3"><div className="h-10 flex-1 rounded-md bg-muted" /><div className="h-10 w-1/3 rounded-md bg-muted" /></div>
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="grid min-h-12 grid-cols-3 items-center gap-4 border-t border-line py-2">
            <div className="space-y-2"><div className="h-3 w-4/5 rounded bg-muted" /><div className="h-2 w-1/2 rounded bg-muted" /></div>
            <div className="h-3 w-3/4 rounded bg-muted" /><div className="ml-auto h-5 w-16 rounded-full bg-muted" />
          </div>
        ))}
      </div>
    </section>
  );
}

export function DialogLoading() {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4">
      <StatusMessage className="bg-surface">Opening submission…</StatusMessage>
    </div>
  );
}

export function MetricStrip({ items, isLoading }: {
  items: Array<{ label: string; value: number; pending?: boolean }>;
  isLoading?: boolean;
}) {
  return (
    <dl className={cn("metric-strip", items.length === 3 && "lg:grid-cols-3")} aria-label="Submission totals" aria-busy={isLoading}>
      {items.map(({ label, value, pending }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className={cn(pending && "text-pending-ink")}>{isLoading ? "—" : value.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  );
}
