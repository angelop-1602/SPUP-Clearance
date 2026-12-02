"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/PortalLayout";

export default function PortalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="main-content" tabIndex={-1} className="portal-width portal-section max-w-2xl">
      <section className="portal-surface space-y-5 p-6 sm:p-8">
        <PageHeader title="This page couldn’t load" description="Check your connection and try again. If the problem continues, contact CPRINT." />
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={reset}>Try again</Button>
          <Button asChild variant="outline"><Link href="/">Back to home</Link></Button>
        </div>
      </section>
    </main>
  );
}
