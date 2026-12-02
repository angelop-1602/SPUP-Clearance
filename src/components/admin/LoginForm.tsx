"use client";

import { useEffect, useState } from "react";
import type { StaffDestination } from "@/lib/staff-sign-in";
import Link from "next/link";
import { Navigation } from "@/components/ui/Navigation";
import { Button } from "@/components/ui/button";
import { PageHeader, PortalFooter, StatusMessage } from "@/components/ui/PortalLayout";

export function LoginForm({ area = "admin" }: { area?: StaffDestination }) {
  const [error, setError] = useState("");
  const [isRedirecting, setIsRedirecting] = useState(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("sign_in");
    if (!result) return;

    setError(result === "denied"
      ? "This Microsoft account does not have access to this staff area."
      : "Microsoft sign-in could not be completed. Please try again.");
    url.searchParams.delete("sign_in");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) setIsRedirecting(false);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <Navigation currentPage={area === "coordinator" ? "coordinators" : "home"} showAdminLink={area === "coordinator"} />
      <main id="main-content" tabIndex={-1} className="portal-width portal-section flex-1">
      <div className="mx-auto max-w-md space-y-5 sm:pt-10">
        <PageHeader title={area === "coordinator" ? "Coordinator sign-in" : "Admin sign-in"}
          description="Use a Microsoft work or school account with access to this staff area." />
        <form action={`/auth/sign-in?area=${area}`} method="post"
          onSubmit={() => setIsRedirecting(true)} aria-busy={isRedirecting}
          className="portal-surface space-y-4 p-5 sm:p-6">
          {error && <StatusMessage tone="error">{error}</StatusMessage>}
          <Button type="submit" disabled={isRedirecting} className="w-full">
            {isRedirecting ? "Opening Microsoft sign-in…" : "Sign in with Microsoft"}
          </Button>
          <Link href="/" className="portal-link inline-flex min-h-9 items-center text-sm">Back to student clearance</Link>
        </form>
      </div>
      </main>
      <PortalFooter />
    </div>
  );
}
