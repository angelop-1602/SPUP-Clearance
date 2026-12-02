# Clearance portal UI/UX improvements

## Homepage design follow-up

The current homepage pairs a solid SPUP green identity panel with a light area for clearance actions. On phones, the actions appear directly below the title. Undergraduate and Graduate School share a row, Track Submission spans the two columns, and Coordinator lookup appears below. Browser checks opened all four destinations and found no horizontal or vertical scrolling across eight viewport sizes from 320 × 568 to 1920 × 1080, including two phone landscape sizes. An axe scan at 390 × 844 reported zero violations in the rules run.

The homepage screenshots in this report and the [reference-based design review](design-qa.md) record earlier iterations.

## Baseline and priorities

The portal supports public student submissions and tracking, Microsoft sign-in for staff, coordinator lookup, and administrator review, clearance, archive export, and duplicate resolution. The team’s existing SPUP crest, green and yellow palette, Geist typography, and Next.js/Radix controls form the design baseline.

1. **High — Access and feedback.** Inspect sign-in, loading, denied access, failed search, and error recovery. Make these states visible in context and preserve entered information.
2. **High — Record review.** Simplify dashboard metrics, keep lists legible at high density, and keep row actions and pagination usable at 320 pixels. Give destructive decisions explicit labels.
3. **High — Form accessibility.** Associate fields with their labels and descriptions, expose upload errors promptly, and review keyboard navigation, focus return, and narrow-screen reflow.
4. **Medium — Shared design system.** Align page headings, navigation, spacing, controls, tables, dialogs, and status treatments with the existing SPUP visual identity.
5. **Medium — Validation.** Compare rendered states before and after, test all six requested widths, check representative role journeys, and run automated accessibility and build checks.

Baseline captures are taken from the unchanged application. Authorized staff states use an isolated synthetic backend for testing. Deployed data and configuration are outside the visual test environment.

## Findings and changes

| Priority | Observed issue | Implemented improvement |
| --- | --- | --- |
| High | Access, lookup, and submission errors left users without a clear next action. | Microsoft sign-in retains visible feedback and a way back to public tasks. Staff session verification has a bounded wait. Coordinator search distinguishes initial, loading, empty, and failed results, with retry. The portal has route-level recovery and a 404 page. |
| High | The mobile dashboard stacked four metric cards ahead of the work queue. It also maintained separate mobile and desktop representations of records. | A compact metric strip puts pending work first. One responsive table preserves comparison and row actions. Status filters, research-type filtering, sorting, and 10-row pagination help staff narrow the queue. |
| High | Some status and action colors failed automated contrast checks, and long checklist headings could extend beyond a 320 px viewport. | Semantic status colors pair with plain-language labels. Focus outlines and input boundaries have higher contrast. Long checklist titles wrap in their column. |
| High | File errors, request progress, and editing or discarding a draft lacked consistent feedback. | Submission progress and errors appear beside the related action. A failed submission preserves the form. Successful submissions provide a copyable ID and a prefilled tracking link. Edit and bulk action confirmations explain the effect of each choice. |
| Medium | Headings, navigation, controls, and feedback used inconsistent styling. | Shared page layout, semantic tokens, table styling, buttons and fields, dialog primitives, statuses, and navigation apply across student, coordinator, and administrator screens. |
| Medium | Detail and edit dialogs loaded with dashboards even when users did not open them. | Staff detail and edit dialogs load on demand, with an accessible loading state. The dashboard renders one page of rows at a time. |

## Updated design system

- Kept the SPUP crest, green and gold identity, and Geist typography. The shared palette includes a green action color (`#115b39`), pale neutral background (`#f5f7f4`), white surfaces, and distinct pending, cleared, and error foreground and surface pairs.
- Centralized tokens and layout styles in [globals.css](src/app/globals.css). Headings use a compact scale, shared content widths and padding, and modest radii and elevation. Text, icon, and button treatments identify actions and states.
- [PortalLayout](src/components/ui/PortalLayout.tsx) supplies common headings, footers, state messages, compact metrics, and dialog loading states. [Navigation](src/components/ui/Navigation.tsx), [StatusBadge](src/components/ui/StatusBadge.tsx), and [ConfirmationDialog](src/components/ui/ConfirmationDialog.tsx) supply consistent interaction patterns. Existing Radix controls handle dialogs and menus.
- Labels, a skip link, semantic table headings, visible keyboard focus, and reduced-motion styles support accessible navigation. Form controls generally use a minimum height of 44 px. Status and error messages carry text alongside any color cue. Light mode is the supported visual theme.

## Screens and workflows

| Area | Updated workflow |
| --- | --- |
| Home | Separate new undergraduate and graduate submissions from tracking an existing request. Keep coordinator lookup in the main navigation. |
| Undergraduate and graduate | Use common form and upload controls. Jump directly to the document checklist, keep fields during a failed request, surface upload errors, and track a successful request from its confirmation. |
| Tracking | Use a labelled submission ID form and distinguish its initial, loading, error, and result states. |
| Microsoft sign-in | Use the same navigation and page shell as the public portal. Signed-in users without the relevant role receive a visible access message. |
| Coordinator lookup | Keep lookup separate from administrative editing. The results table preserves identity, submission date, reference ID, and status in a layout that reflows on mobile. |
| Administrator dashboard | Group status counts, filters, sort, pagination, and bulk actions. Labels distinguish clearing the filtered pending records from exporting eligible cleared archives. |
| Submission details, file preview, and edit | Align dialog headings, progress, file actions, and form controls. Provide explicit choices before discarding an edited draft. |
| Duplicate submissions | Preserve grouped records and review actions in a compact table that shows the matching identity and individual submissions. |
| Route errors | Provide a way to recover from a route error or return to the portal from an unknown route. |

## Main files changed

- Shared styling and shell in `src/app/globals.css`, `layout.tsx`, and `src/components/ui/`, including navigation, status badges, input, select, button, dialog, and confirmation primitives.
- Public pages and journeys in `src/app/page.tsx`, `track/page.tsx`, `error.tsx`, `not-found.tsx`, and the shared `src/components/forms/` and `src/components/tracking/` modules.
- Staff interfaces in `src/app/admin/`, `src/app/coordinators/page.tsx`, and `src/components/admin/`.
- Supporting interaction state in `src/hooks/useConfirmation.ts` and `src/services/studentSubmission.ts`.

## Before and after

Screenshots show the portal rendered in Chromium at 390 × 900 and 1440 × 1000. Student submissions and staff identities in the captures are synthetic test fixtures.

| Screen | Mobile | Desktop |
| --- | --- | --- |
| Home | [Before](ui-ux-evidence/before/01-home-390.webp) · [After](ui-ux-evidence/after/01-home-390.webp) | [Before](ui-ux-evidence/before/01-home-1440.webp) · [After](ui-ux-evidence/after/01-home-1440.webp) |
| Undergraduate submission | [Before](ui-ux-evidence/before/02-undergraduate-390.webp) · [After](ui-ux-evidence/after/02-undergraduate-390.webp) | [Before](ui-ux-evidence/before/02-undergraduate-1440.webp) · [After](ui-ux-evidence/after/02-undergraduate-1440.webp) |
| Graduate submission | [Before](ui-ux-evidence/before/03-graduate-390.webp) · [After](ui-ux-evidence/after/03-graduate-390.webp) | [Before](ui-ux-evidence/before/03-graduate-1440.webp) · [After](ui-ux-evidence/after/03-graduate-1440.webp) |
| Tracking form | [Before](ui-ux-evidence/before/04-tracking-390.webp) · [After](ui-ux-evidence/after/04-tracking-390.webp) | [Before](ui-ux-evidence/before/04-tracking-1440.webp) · [After](ui-ux-evidence/after/04-tracking-1440.webp) |
| Microsoft sign-in | [Before](ui-ux-evidence/before/05-sign-in-390.webp) · [After](ui-ux-evidence/after/05-sign-in-390.webp) | [Before](ui-ux-evidence/before/05-sign-in-1440.webp) · [After](ui-ux-evidence/after/05-sign-in-1440.webp) |
| Tracking result | [Before](ui-ux-evidence/before/06-tracking-result-390.webp) · [After](ui-ux-evidence/after/06-tracking-result-390.webp) | [Before](ui-ux-evidence/before/06-tracking-result-1440.webp) · [After](ui-ux-evidence/after/06-tracking-result-1440.webp) |
| Administrator dashboard | [Before](ui-ux-evidence/before/07-dashboard-390.webp) · [After](ui-ux-evidence/after/07-dashboard-390.webp) | [Before](ui-ux-evidence/before/07-dashboard-1440.webp) · [After](ui-ux-evidence/after/07-dashboard-1440.webp) |
| Submission details | [Before](ui-ux-evidence/before/08-submission-detail-390.webp) · [After](ui-ux-evidence/after/08-submission-detail-390.webp) | [Before](ui-ux-evidence/before/08-submission-detail-1440.webp) · [After](ui-ux-evidence/after/08-submission-detail-1440.webp) |
| Edit submission | [Before](ui-ux-evidence/before/09-edit-submission-390.webp) · [After](ui-ux-evidence/after/09-edit-submission-390.webp) | [Before](ui-ux-evidence/before/09-edit-submission-1440.webp) · [After](ui-ux-evidence/after/09-edit-submission-1440.webp) |
| Duplicate submissions | [Before](ui-ux-evidence/before/10-duplicates-390.webp) · [After](ui-ux-evidence/after/10-duplicates-390.webp) | [Before](ui-ux-evidence/before/10-duplicates-1440.webp) · [After](ui-ux-evidence/after/10-duplicates-1440.webp) |
| Coordinator lookup | [Before](ui-ux-evidence/before/11-coordinator-390.webp) · [After](ui-ux-evidence/after/11-coordinator-390.webp) | [Before](ui-ux-evidence/before/11-coordinator-1440.webp) · [After](ui-ux-evidence/after/11-coordinator-1440.webp) |

Additional screenshots cover [page not found](ui-ux-evidence/after/12-not-found-390.webp), [submission retry](ui-ux-evidence/after/13-submission-error-390.webp), [submission received](ui-ux-evidence/after/14-submission-received-390.webp), [bulk clearance confirmation](ui-ux-evidence/after/15-bulk-clear-confirmation-390.webp), [discard edits confirmation](ui-ux-evidence/after/16-discard-edits-390.webp), [coordinator lookup recovery](ui-ux-evidence/after/17-coordinator-error-390.webp), and [denied staff access](ui-ux-evidence/after/18-unauthorized-390.webp).

## Performance

At 390 px wide, the top of the dashboard submission queue moved from approximately 725 px to 447 px in the before-and-after viewport captures. The queue now renders 10 rows per page and shares the same table across breakpoints. This pagination reduces the number of visible rows and leaves the existing server fetch scope intact.

| Route | Baseline first-load JS | Updated first-load JS | Change |
| --- | ---: | ---: | ---: |
| Home | 111 kB | 111 kB | 0 kB |
| Administrator dashboard | 253 kB | 240 kB | −13 kB |
| Duplicate submissions | 219 kB | 214 kB | −5 kB |
| Coordinator lookup | 187 kB | 199 kB | +12 kB |
| Undergraduate and graduate | 155 kB | 158 kB | +3 kB |
| Tracking | 122 kB | 125 kB | +3 kB |

Figures are rounded Next.js production build estimates of first-load JavaScript. Interaction latency and field Core Web Vitals were outside this measurement.

## Validation

| Check | Result |
| --- | --- |
| Build and static checks | Production build, standalone TypeScript check, ESLint, and Git whitespace check passed. |
| Existing automated tests | All four passed, covering tracking IDs, undergraduate participant clearance, participant keys, and archive-preview validation. |
| Responsive layout | Chromium checked 18 rendered screens or states at 320, 390, 768, 1024, 1440, and 1920 px, plus 768 × 390 landscape. No unexpected document-level horizontal scroll across 126 combinations. |
| Automated accessibility | 36 axe scans across 18 states at 390 and 1440 px reported zero violations in the WCAG A/AA rules run. Three baseline staff states had contrast violations. A follow-up pass identified and resolved low-contrast checklist text on submission pages. [WCAG 2.2](https://www.w3.org/TR/WCAG22/) |
| Keyboard | Opened the mobile menu with Enter. Used the staff row menu to open a dialog, closed it with Escape, and verified that focus returned to the row action. |
| Student workflow | Verified an empty-file error, a failed submission with the form preserved, retry and success, and the handoff to a prefilled tracking form. Also rendered both forms and verified a tracking result. |
| Staff workflows | Verified fixture-backed Microsoft PKCE, administrator dashboard pagination and sorting, search and reset, cancellation of bulk clearance, detail and edit dialogs, duplicate groups, and edit-draft retention. Verified coordinator search success, empty results, failure and retry, and a 403 on the administrator endpoint for a coordinator account. Verified the denied-access screen for a signed-in user without a staff role. |
| Browser stability | No uncaught page errors in the captured Chromium run. The coordinator lookup failure was injected to verify recovery. |

Machine-readable results are available for [the baseline](ui-ux-evidence/before/metrics.json) and [the updated build](ui-ux-evidence/after/metrics.json).

## Remaining limits and final assessment

- The fixture covers role boundaries and representative interactions locally. Live Microsoft authentication, real storage uploads, ZIP export with the native folder picker, file preview compatibility, and live record mutations were outside this run.
- Visual and keyboard validation used Chromium. Screen-reader testing, Safari and Firefox checks, and real-device testing remain before a full accessibility sign-off.
- The four existing Node tests remain the automated regression suite in the repository. The Chromium scenario ran in a temporary test harness. Production systems and student records were outside its scope.
- The updated portal gives students a clearer submission-to-tracking path, coordinators a recoverable search workflow, and administrators a denser table with explicit action scope. It retains the existing SPUP identity and uses one set of layout and interaction patterns across the portal.

