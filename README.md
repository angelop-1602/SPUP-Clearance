# SPUP Research Clearance Portal

The CPRINT portal accepts undergraduate and graduate clearance requests, lets students track their status, and gives staff separate coordinator and administrator workflows. The application uses Next.js App Router, Supabase Auth, Postgres, Realtime, and a private Storage bucket.

## Local setup

1. Install Node.js 22.18 or newer and run `npm ci`.
2. Create a separate Supabase development project and follow [Supabase setup](supabase/README.md).
3. Copy `.env.example` to `.env.local` and enter development credentials.
4. Run `npm run dev` and open `http://localhost:3000`.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project API URL. Included in the browser build. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key for browser Auth and Storage access under Supabase policies. Included in the browser build. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only service role or compatible secret key. Grants privileged database and Storage access and signs short-lived submission receipts. Rotating it invalidates pending receipts. |
| `APP_ORIGIN` | Optional complete application origin, for example `https://clearance.example.edu` without a trailing slash. Configure it for a canonical production hostname or when the reverse proxy changes the origin seen by Next.js. |
| `TRUSTED_CLIENT_IP_HEADER` | Optional header overwritten by a trusted ingress with a single client IP. A shared rate limit remains in effect with this unset. Never use a header clients can set or preserve. |

## Workflows and access

- Students use `/undergraduate` or `/graduate`. The browser prepares a ZIP, receives an upload token tied to an expiring receipt, uploads to private Storage, and finalizes the request. A confirmed retry can reuse the same receipt. New submissions support up to 40 non-empty files and 50 MB total. Capstone and Not Applicable graduate requests may be submitted without files.
- `/track` accepts new and legacy submission IDs. It returns the ID, status, and date. Staff use the authenticated screens for personal and research details.
- `/coordinators` accepts provisioned coordinator or administrator accounts for student and leader lookups. Coordinator accounts have no admin API access.
- `/admin` and `/admin/duplicates` require an administrator allowlist entry. The dashboard and duplicate review use the same protected APIs. Staff can review pending archives and mark completed exports for cloud cleanup after a successful local save. Folder-based ZIP exports use Chrome or Edge with the File System Access API and require a secure context.
- Staff sign in through the configured Supabase Azure provider with a Microsoft work or school account. See [Supabase staff sign-in setup](supabase/README.md#configure-microsoft-sign-in).

## Validation

Run the checks with the same lockfile intended for deployment. Run the standalone TypeScript check after the build or with no build regenerating `.next/types`.

```sh
npm ci
npm run lint
npm test
npm run build
npx --no-install tsc --noEmit --incremental false
npm audit
```

Use synthetic data in the development project for Auth, user roles, uploads, tracking, clearance, archive export, and duplicate review. The [SQL regression checks](supabase/tests/portal_hardening.sql) run inside a rolled-back transaction. See [the improvement report](IMPROVEMENT_REPORT.md) for the checks run during the audit.

## Release and operations

- Use HTTPS and a trusted reverse proxy. Set build-time public Supabase values and runtime secrets for the same environment. Apply the database migration first in staging and reload the PostgREST schema cache if the migration's RPCs are unavailable.
- Review and provision coordinator access before launching the protected lookup. Avoid broad or shared staff accounts. Limit enrollment to authorized staff and enforce the institution's session and MFA policy at the Auth and application boundaries.
- Before a public release, verify the deployment's streaming response limits, Storage access, Realtime delivery, rate limits at the ingress, and folder export in the staff browser. Grant production deployment and migration approval separately.
- Monitor API errors and throttling, Auth sign-in failures, Storage growth, and the archive cleanup queue. Keep both database and private Storage backups and test restores in isolation. Treat legacy or uploaded archives as untrusted files and use an approved malware-scanning process.
- This project builds using `next/font` with Geist. Environments that restrict outbound build traffic need the fonts available through an approved build setup.
