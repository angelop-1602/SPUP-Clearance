# Clearance portal improvement report

## Initial assessment and prioritized plan

The portal uses Next.js App Router, browser-based Supabase Auth and Realtime, and server-side service-role access to Postgres and private Storage. It supports undergraduate and graduate submissions, public tracking, coordinator lookup, and administrator review, duplicate reconciliation, archive export, and deletion. The starting Git worktree contained an untracked `AGENTS.md` supplied by the owner.

| Severity | Finding | Planned work |
| --- | --- | --- |
| Critical | An authenticated download proxy accepts arbitrary outbound URLs. Public coordinator search discloses student identifiers and tracking IDs. | Stream downloads from the configured Storage client by submission ID. Require a dedicated coordinator or administrator role. |
| High | Public tracking returns student and group-member data. Public finalization trusts a caller-supplied archive path and can remove the referenced file on failure. | Minimize tracking responses, issue cryptographically random IDs, bind finalization to a signed intent, and make retries safe. |
| High | Direct authenticated database writes bypass administrative validation. Read-modify-write clearance can lose concurrent changes. Storage and metadata writes can diverge. | Restrict writes to server routes, make concurrent changes conditional, and persist archive cleanup for retry. |
| High | Public upload preparation has no rate limit, rewrites bucket settings on each request, and accepts unbounded metadata. | Bound inputs and storage, apply durable rate limits, and configure the bucket through SQL. |
| Critical | Baseline dependency audit reported three critical, ten high, and two moderate package findings. | Apply compatible security updates and audit the resulting dependency tree. |
| Medium | Public routes load the submission and Supabase client stacks unnecessarily. Realtime reloads all admin data per event and download export buffers entire archives. | Load client modules on demand, coalesce refreshes, and stream archive writes. |
| Medium | Submission errors discard entered data. Mobile navigation, form feedback, and staff lookup states need work. | Preserve form state on failure, improve accessible states, and check rendered routes. |
| Low | Four lint warnings, legacy UI modules, duplicate helpers, and starter documentation obscure the supported workflows. | Remove confirmed dead code, clean up lint, add regression tests, and document deployment and operations. |

Baseline production build passed. Lint passed with four warnings. The first standalone type check overlapped the build's regeneration of `.next/types` and will be rerun with that directory stable. There was no test script. Baseline first-load JavaScript was 112 kB home, 244 kB each submission page, 214 kB tracking, 204 kB coordinator lookup, 280 kB admin, and 245 kB duplicate review.

## Executive summary

The audit removed the arbitrary-URL download proxy, closed public access to student and group records, and moved staff mutations behind role-checked server APIs. A signed upload receipt and a database transaction make retries safe. Version checks protect clearance, editing, and deletion from stale writers. Public pages load less client JavaScript, and staff ZIP exports stream to a selected folder.

The changes are local. The existing application data was not used for tests. Production release requires a staged migration, provisioning coordinator accounts, and verification against the target Supabase project and deployment environment.

## Findings and completed work

| Severity | Finding | Result |
| --- | --- | --- |
| Critical | The archive download proxy accepted arbitrary URLs from authenticated callers. | Removed the proxy and the browser-facing signed download endpoint. The replacement resolves by submission ID, fetches only the URL issued by configured Storage, rejects redirects, and streams an attachment with no-store and nosniff headers. |
| Critical | Anonymous coordinator search returned student names, IDs, and tracking identifiers. | Provisioned roles in the schema and gated lookup on verified Auth plus coordinator or admin membership. Search takes a bounded JSON body and matches literal text in one query. |
| Critical | The dependency baseline reported three critical, ten high, and two moderate findings. | Updated within the existing major versions. The final npm audit reported zero findings. |
| High | Tracking returned personal and academic details, including group members. | Tracking queries and returns the submission ID, status, and date. Legacy IDs still resolve. New IDs use 20 cryptographically random alphanumeric characters. |
| High | An invalid or repeated finalization could delete an archive, and an interrupted response could lead to duplicate submissions. | Bound the exact normalized payload, file manifest, ID, and Storage path to an expiring receipt. Verified the Storage object's metadata and ZIP header. Transactional receipt claims make finalization idempotent and prevent replay after deletion. Failed finalization leaves the archive available for retry. |
| High | Direct authenticated Postgres writes bypassed application checks, and parallel clearance or edits could overwrite changes. | Restricted browser roles to authorized reads. Routed changes through validated API handlers. Added optimistic version checks and recomputed undergraduate status from participant state. Stale references return conflict responses. |
| High | Deleting Storage before writing the record could leave mismatched state, and Storage failures were ignored. | Committed cleanup queue entries with export or deletion and attempted Storage cleanup afterward. Transient failures remain queued and surface a warning. A ZIP saved before clearance stays available for review. |
| High | Opening a legacy Not Applicable record in the editor could clear hidden values when an unrelated field was saved. | Applied research-field clearing only when the editor explicitly changes the research type. Verified that updating a legacy course preserves the hidden adviser and title. |
| High | Public storage preparation had no durable throttling and rewrote bucket settings each time. | Added database-backed quotas by route, optional trusted-ingress client limits, and a retry header. Moved private bucket settings to SQL and capped new ZIPs at 50 MB. Added bounded request JSON, file names, file count, field lengths, and archive preview decompression. |
| Medium | Database offsets could drift, Realtime caused redundant full reloads, and bulk mutations used unbounded parallelism. | Introduced a compound index and keyset pagination, coalesced refresh requests, preserved displayed data during reload failures, and bounded bulk mutations to six concurrent requests. |
| Medium | App routes eagerly loaded ZIP and Supabase code. Folder exports buffered whole archives. | Moved student upload, tracking, and ZIP review behind separate service boundaries. Used dynamic archive imports and browser stream backpressure for folder saves. |
| Medium | Submission failure discarded form fields and file selections. Navigation and review dialogs needed better keyboard and mobile behavior. | Kept submission inputs and upload receipts across recoverable errors. Improved current-page cues, visible focus, live errors, mobile wrapping, tracking focus, and accessible detail and preview dialogs. |
| Low | Legacy upload UI, duplicate class-name helpers, unused scripts and packages, and starter docs complicated maintenance. | Removed unreferenced code, assets and packages. Moved linting to the ESLint CLI and documented configuration, validation, roles, migration, and maintenance. |

## Measured performance

These are the Next.js production build's first-load JavaScript estimates. They measure built bundles. Production request latency and throughput were not benchmarked.

| Route | Baseline | After | Change |
| --- | ---: | ---: | ---: |
| Home | 112 kB | 111 kB | −1 kB |
| Undergraduate submission | 244 kB | 155 kB | −89 kB |
| Graduate submission | 244 kB | 155 kB | −89 kB |
| Public tracking | 214 kB | 122 kB | −92 kB |
| Coordinator lookup | 204 kB | 188 kB | −16 kB |
| Admin dashboard | 280 kB | 254 kB | −26 kB |
| Admin duplicate review | 245 kB | 220 kB | −25 kB |

The navigation logo fell from 144,828 bytes to 7,280 bytes, a 95% reduction. The source PNG remains in the repository. Coordinator lookup uses one database request for matching rows instead of two. Archive export writes chunks to disk as they arrive. These changes avoid whole-file accumulation in the export flow. Large-dataset and deployed streaming performance still need measurement.

On a 50,000-row synthetic PostgreSQL 17 fixture, fetching 500 rows beyond position 40,000 visited 40,500 index entries with an offset and 500 with the keyset cursor. One `EXPLAIN ANALYZE` run measured 7.907 ms for offset and 0.258 ms for keyset. Cache conditions and the synthetic fixture limit direct timing comparisons with production.

## Dependencies and compatibility

- Next.js and `eslint-config-next` advanced from 15.5.12 to 15.5.29. React and React DOM advanced from 19.1.0 to 19.1.10. Tailwind and its PostCSS plugin updated within version 4. Compatible transitive patches were applied, and the PostCSS override resolves Next.js's vulnerable nested version. [Next.js 15.5.29 release](https://github.com/vercel/next.js/releases/tag/v15.5.29)
- Removed unused `file-saver`, `@types/file-saver`, and `tus-js-client`. No runtime dependencies were added. Node.js 22.18 is the documented minimum to use native TypeScript test imports.
- The repository's browser uses JSON submission finalization and the authorized archive download route. The unused legacy multipart endpoint and the arbitrary-URL proxy were retired. Any integrations outside the repository using these interfaces need to migrate.
- The application keeps the original academic forms, staff review, duplicate detection, and optional graduate file rules. Public tracking intentionally returns less data. Coordinators now need provisioned accounts. A 50 MB ZIP cap applies only to new uploads. Existing archives remain readable through staff access.

## Validation

- The baseline production build and rerun of TypeScript with a stable generated directory passed. Baseline lint reported four warnings. The updated build, standalone TypeScript check, ESLint, unit tests, npm audit, and Git whitespace check were run separately.
- Four Node regression tests cover old and new tracking IDs, undergraduate clearance state and participant keys, and bounded ZIP reads. The Node 26 run emits a module-type warning for native TypeScript imports and completes successfully.
- SQL regression checks cover grants, per-client and shared throttling, coordinator matching, idempotent receipt claims, write versions, archive cleanup queuing, and denial of deleted-record replay. They passed in isolated PostgreSQL 17, PGlite, and the local Supabase database. Reapplying the schema and migration and rerunning the assertions also passed.
- The browser and HTTP fixture passed signed-in coordinator lookup, administrator access, unauthenticated and wrong-role denials, request-origin rejection, input validation, tracking privacy, and recovery after a forced write failure. It also passed keyboard dismissal and focus restoration in the staff dialogs, text preview, duplicate review, and page-width checks at 390, 768, and 1280 pixels. A test folder picker verified that the browser streamed the exact ZIP bytes to its destination writer.
- A separate Supabase CLI project ran the real Auth, PostgREST, PostgreSQL, Storage, and Realtime services locally. Synthetic tests passed signed upload, simultaneous finalization, tracking, coordinator and administrator authorization, direct browser write denial, Realtime dashboard refresh, participant clearance, streamed archive byte integrity, export cleanup, and stale-deletion handling.
- The historical Firebase debug log was checked for common private-key and credential patterns without exposing matched content. `.env.local` stays ignored. The new `.env.example` contains placeholders only.

## Remaining work before production

| Severity | Remaining item |
| --- | --- |
| High | Apply the verified migration in the target staging environment and provision coordinator accounts. Confirm that the hosted Auth, Storage, Realtime, and ingress settings match the isolated test environment. Verify the deployment's streaming limits and native folder picker on staff devices. |
| High | Review available historical access logs for the previously public lookup and tracking endpoints under the institution's privacy incident process. Historical access was outside the local code and test evidence. |
| High | Establish the institution's staff account, MFA, archive safety, and malware review procedures. The ZIP content is treated as untrusted. Header checks, bounded sizes, and sandboxed previews do not replace malware scanning. |
| Medium | Assign ownership for cleanup queue failures and set the institution's orphan-upload retention policy. Schedule approved cleanup and backup restore exercises. See the Supabase runbook. |
| Medium | The admin dashboard and duplicate detector still use the complete record list for existing cross-record operations. Evaluate measured dataset growth before moving bulk filtering and duplicate grouping to dedicated server queries. |
| Medium | Tune shared rate budgets for peak graduation periods and configure the ingress overwrite header before relying on per-client limits. The shared ceiling always applies. |
| Low | Confirm archive preview compatibility across staff browsers, particularly sandboxed PDF rendering. A PDF download remains available. Plan the next supported Next.js major upgrade within the framework's maintenance window. [Next.js support policy](https://nextjs.org/support-policy) |

## Files changed

The source file inventory below excludes the supplied `AGENTS.md`.

<details>
<summary>Show all changed files</summary>

### Modified

- `.gitignore`
- `README.md`
- `eslint.config.mjs`
- `next.config.ts`
- `package-lock.json`
- `package.json`
- `src/app/admin/duplicates/page.tsx`
- `src/app/admin/page.tsx`
- `src/app/api/admin/me/route.ts`
- `src/app/api/admin/submissions/[id]/export-link/route.ts`
- `src/app/api/admin/submissions/[id]/export/route.ts`
- `src/app/api/admin/submissions/[id]/participants/route.ts`
- `src/app/api/admin/submissions/[id]/route.ts`
- `src/app/api/admin/submissions/[id]/status/route.ts`
- `src/app/api/admin/submissions/route.ts`
- `src/app/api/coordinator-lookup/route.ts`
- `src/app/api/submissions/[id]/tracking/route.ts`
- `src/app/api/submissions/route.ts`
- `src/app/api/submissions/upload-url/route.ts`
- `src/app/coordinators/page.tsx`
- `src/app/globals.css`
- `src/app/layout.tsx`
- `src/app/track/page.tsx`
- `src/components/admin/AdminLayout.tsx`
- `src/components/admin/AdminTable.tsx`
- `src/components/admin/EditSubmissionDialog.tsx`
- `src/components/admin/LoginForm.tsx`
- `src/components/admin/SubmissionCard.tsx`
- `src/components/forms/MultiFileUpload.tsx`
- `src/components/forms/StudentForm.tsx`
- `src/components/forms/SubmissionFlowPage.tsx`
- `src/components/tracking/SubmissionStatus.tsx`
- `src/components/tracking/TrackingForm.tsx`
- `src/components/ui/Navigation.tsx`
- `src/components/ui/StatusBadge.tsx`
- `src/components/ui/dropdown-menu.tsx`
- `src/lib/api/admin.ts`
- `src/lib/submissions/records.ts`
- `src/lib/supabase/server.ts`
- `src/lib/uploads/archive.ts`
- `src/lib/uploads/constants.ts`
- `src/lib/uploads/server.ts`
- `src/services/exportService.ts`
- `src/services/submissions.ts`
- `src/types/index.ts`
- `src/utils/documentId.ts`
- `src/utils/undergradClearance.ts`
- `supabase/README.md`
- `supabase/schema.sql`

### Added

- `.env.example`
- `IMPROVEMENT_REPORT.md`
- `public/spup-logo.webp`
- `src/app/api/admin/submissions/[id]/download/route.ts`
- `src/components/admin/restoreSubmissionFocus.ts`
- `src/lib/api/http.ts`
- `src/lib/api/rate-limit.ts`
- `src/lib/submissions/intent.ts`
- `src/lib/submissions/validation.ts`
- `src/lib/uploads/cleanup.ts`
- `src/lib/uploads/preview.ts`
- `src/services/http.ts`
- `src/services/studentSubmission.ts`
- `src/services/tracking.ts`
- `supabase/migrations/202612020001_portal_hardening.sql`
- `supabase/tests/portal_hardening.sql`
- `tests/portal.test.mjs`

### Removed

- `middleware.ts`
- `public/file.svg`
- `public/globe.svg`
- `public/next.svg`
- `public/vercel.svg`
- `public/window.svg`
- `src/app/api/admin/submissions/[id]/signed-url/route.ts`
- `src/app/api/download-submission/route.ts`
- `src/components/forms/DocumentUpload.tsx`
- `src/components/ui/CustomAlert.tsx`
- `src/components/ui/DownloadConfirmationDialog.tsx`
- `src/components/ui/LoadingSpinner.tsx`
- `src/hooks/useAuth.ts`
- `src/utils/cn.ts`
- `tailwind.config.ts`

</details>

## Follow-up · Microsoft staff sign-in

The administrator, duplicate-review, and coordinator sign-in screens now use the Azure provider configured in Supabase. The server starts the OAuth flow, exchanges the authorization code via PKCE, and checks the existing staff allowlists before opening the requested area. The app uses a single `/auth/callback` URL. Staff role records continue to use Supabase Auth UUIDs.

Lint, TypeScript, the four existing regression tests, and a production build passed. An isolated browser fixture verified the Azure redirect parameters, PKCE verifier, session cookie, return destinations, and denial of an authenticated account without a staff role. Live Microsoft account sign-in remains to be checked against the configured tenant.

This follow-up added `src/app/auth/sign-in/route.ts`, `src/app/auth/callback/route.ts`, and `src/lib/staff-sign-in.ts`. It updated `src/components/admin/LoginForm.tsx`, the three staff pages, `src/services/submissions.ts`, and the setup documentation.
