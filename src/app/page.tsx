import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ClipboardList, GraduationCap, Search } from "lucide-react";

const submissionLinks = [
  {
    href: "/undergraduate",
    label: "Undergraduate",
    description: "For bachelor’s degree clearance.",
    icon: GraduationCap,
  },
  {
    href: "/graduate",
    label: "Graduate School",
    description: "For master’s and doctoral degree clearance.",
    icon: ClipboardList,
  },
] as const;

export default function Home() {
  return (
    <main id="main-content" tabIndex={-1} className="clearance-landing bg-background">
      <div className="clearance-identity bg-brand-ink text-white">
        <div className="w-full max-w-sm text-center md:text-left">
          <Image
            src="/spup-logo.webp"
            alt="St. Paul University Philippines"
            width={84}
            height={84}
            className="mx-auto h-auto w-[clamp(3rem,10vmin,5.25rem)] md:mx-0"
            priority
            unoptimized
          />

          <h1 className="mt-3 text-[clamp(1.85rem,6.5vmin,4.5rem)] leading-[1.05] font-semibold tracking-tight xl:mt-5">
            CPRINT <span className="block">Student Clearance</span>
          </h1>
        </div>
      </div>

      <nav aria-label="Clearance services" className="clearance-actions">
        <div className="w-full max-w-lg">
          <h2 className="mb-3 text-lg font-semibold tracking-tight text-foreground sm:text-xl">Start a submission</h2>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            {submissionLinks.map(({ href, label, description, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="flex min-h-12 flex-col gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-sm font-semibold leading-tight text-brand-ink transition-colors hover:border-primary hover:bg-brand-wash sm:px-3 lg:gap-2 lg:p-4 lg:text-base"
              >
                <Icon className="size-4 shrink-0 text-primary lg:size-6" aria-hidden="true" />
                <span className="flex items-center justify-between gap-1">
                  {label}
                  <ArrowRight className="hidden size-4 shrink-0 text-primary sm:block" aria-hidden="true" />
                </span>
                <span className="text-xs leading-relaxed font-normal text-muted-foreground lg:text-sm">
                  {description}
                </span>
              </Link>
            ))}
          </div>
          <Link
            href="/track"
            className="mt-3 flex min-h-12 items-center gap-2.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-brand-ink sm:px-4 lg:min-h-14 lg:text-base"
          >
            <Search className="size-5 shrink-0" aria-hidden="true" />
            Track Submission
            <ArrowRight className="ml-auto size-4 shrink-0" aria-hidden="true" />
          </Link>
          <Link href="/coordinators" prefetch={false} className="portal-link mt-1 inline-flex min-h-11 items-center rounded-sm text-sm">
            Coordinator lookup
          </Link>
        </div>
      </nav>
    </main>
  );
}
