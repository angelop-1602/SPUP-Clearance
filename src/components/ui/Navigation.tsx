import Link from "next/link";
import Image from "next/image";
import { ChevronDown } from "lucide-react";
import type { AdminUser } from "@/types";

const publicLinks = [
  { page: "undergraduate", href: "/undergraduate", label: "Undergraduate" },
  { page: "graduate", href: "/graduate", label: "Graduate" },
  { page: "track", href: "/track", label: "Track submission" },
  { page: "coordinators", href: "/coordinators", label: "Coordinator lookup" },
] as const;

const adminLinks = [
  { page: "admin", href: "/admin", label: "Dashboard" },
  { page: "admin-duplicates", href: "/admin/duplicates", label: "Duplicate review" },
] as const;

interface NavigationProps {
  currentPage?: "home" | (typeof publicLinks)[number]["page"] | (typeof adminLinks)[number]["page"];
  showAdminLink?: boolean;
  user?: AdminUser | null;
  onLogout?: () => void;
}

export function Navigation({ currentPage = "home", showAdminLink = true, user, onLogout }: NavigationProps) {
  const isAdmin = currentPage === "admin" || currentPage === "admin-duplicates";
  const links = isAdmin ? adminLinks : publicLinks;
  const currentLabel = links.find(({ page }) => page === currentPage)?.label ?? "Menu";
  const linkClass = "flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-muted aria-[current=page]:bg-brand-wash aria-[current=page]:text-brand-ink";

  const navigation = (
    <>
      {links.map(({ page, href, label }) => (
        <Link key={page} href={href} prefetch={page === "coordinators" ? false : isAdmin ? Boolean(user) : undefined} aria-current={currentPage === page ? "page" : undefined} className={linkClass}>
          {label}
        </Link>
      ))}
      {showAdminLink && !isAdmin && <Link href="/admin" prefetch={false} className={linkClass}>Admin sign-in</Link>}
      {user && onLogout && <button type="button" onClick={onLogout}
        className="min-h-11 rounded-md px-3 text-left text-sm font-medium text-primary hover:bg-brand-wash">Sign out</button>}
    </>
  );

  return (
    <header className="border-b border-line bg-surface">
      <div className="h-1 bg-primary" />
      <div className="portal-width flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
        <Link href="/" className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-md text-foreground">
          <Image src="/spup-logo.webp" alt="St. Paul University Philippines" width={36} height={36}
            className="size-9 shrink-0 object-contain" priority unoptimized />
          <span className="text-sm font-semibold tracking-tight sm:text-base">CPRINT Student Clearance</span>
        </Link>
        <nav aria-label={isAdmin ? "Administration" : "Main navigation"} className="hidden items-center gap-1 lg:flex">
          {navigation}
        </nav>
        <details className="group w-full lg:hidden">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-md border border-line px-3 text-sm font-medium text-foreground [&::-webkit-details-marker]:hidden">
            <span>{currentLabel === "Menu" ? "Menu" : `Menu · ${currentLabel}`}</span>
            <ChevronDown className="size-4 text-muted-foreground group-open:rotate-180" aria-hidden="true" />
          </summary>
          <nav aria-label={isAdmin ? "Administration" : "Main navigation"} className="grid gap-1 pt-2 sm:grid-cols-2">
            {navigation}
          </nav>
        </details>
      </div>
    </header>
  );
}
