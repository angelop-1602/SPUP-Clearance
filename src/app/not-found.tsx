import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Navigation } from "@/components/ui/Navigation";
import { PageHeader, PortalFooter } from "@/components/ui/PortalLayout";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Navigation showAdminLink={false} />
      <main id="main-content" tabIndex={-1} className="portal-width portal-section flex-1">
        <section className="portal-surface max-w-xl space-y-5 p-5 sm:p-7">
          <PageHeader title="Page not found" description="Check the address or return to the clearance portal." />
          <Button asChild><Link href="/">Back to home</Link></Button>
        </section>
      </main>
      <PortalFooter />
    </div>
  );
}
