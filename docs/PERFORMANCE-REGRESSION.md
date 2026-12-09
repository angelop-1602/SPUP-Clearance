# Performance and regression audit — Phase 5

## Scope and safety

This phase adds a repeatable audit and acceptance procedure, not another change to production runtime code. The audit makes sequential, anonymous requests to the supplied deployment origin. It measures public HTML response headers and complete HTML transfer, and checks protected read endpoints for JSON 401/403 and no-store. The two POST endpoints for queue data and changes, and the coordinator search POST, are read-only and receive `{}`; no mutation routes are called. No cookies, signed links, credentials, student data, or response bodies are written to the report. Use only an authorized deployment. Deployment Protection may return a Vercel login page or denial instead of application responses; use a permitted public staging deployment or local production build. Do not bypass protection.

## 1. Repeatable local or deployed audit

```powershell
npm ci
npm run lint
npm test
npm run build
npm run audit:performance -- https://cprint-clearance.vercel.app 3
```

For local testing, start the production build in another terminal with `npm start` and use `http://localhost:3000`. Use the same sample count, machine, network, and comparable time of day for comparisons. Save JSON without npm's banner:

```powershell
node scripts/performance-audit.mjs https://cprint-clearance.vercel.app 5 | Set-Content -Encoding utf8 "$HOME\Downloads\clearance-audit.json"
```

Use 1–10 samples per public route (default 3); requests are sequential, not a load test. Nonzero exit means one or more checks failed or an invalid configuration. Investigate failures instead of treating them as performance measurements. Header timing includes the client network and server time, not a pure backend metric. Total HTML time excludes JS, CSS, images, hydration and user interaction. HTML bytes are decoded response bytes, not necessarily compressed network bytes. Nearest-rank p95 from 3–10 samples is only a small-sample indicator, not a statistically stable tail-latency estimate.

## 2. Browser measurements

Use Chrome or Edge in a clean browser profile. Open DevTools Network, disable cache, record a cold load, then repeat warm navigation with cache enabled. Repeat at least five times; record median and range. Keep the network profile and device consistent. Compare an available previous deployment only if authorized and safe; otherwise label the result as a new baseline.

| Measurement | Where | Suggested acceptance target |
| --- | --- | --- |
| Public page LCP | Lighthouse / Performance | <=2.5 s under comparable conditions |
| Interaction latency | Performance interaction trace | <=200 ms for tested interactions (not field INP) |
| CLS | Lighthouse / Performance | <=0.1 |
| Initial admin quick queue | Network: POST `/api/admin/submissions/page` | <=10 returned rows; record timing and bytes |
| Auth and DB duration | `Server-Timing` on successful queue/search API | Record auth, db, total; investigate slowest stage |
| Quick queue navigation | Network + Performance | No full snapshot until Full management or Duplicate review is opened |
| Archive preview | Network | One shared archive request per open submission, no stale preview |
| Compression | Performance recording | Form remains responsive; compression progress visible |

These are goals, not guaranteed measurements. Browser and field Core Web Vitals differ. Do not export raw HAR files or screenshots containing student names, IDs, cookies, Authorization headers, signed URLs or research details; record aggregate timings and counts only.

## 3. Authenticated regression acceptance (staging with synthetic records)

- [ ] Public undergraduate/graduate forms load; mobile and desktop layouts usable.
- [ ] Microsoft sign-in succeeds for authorized admin and coordinator; unauthorized test account denied.
- [ ] Coordinator cannot access admin API, records or archives; sign-out clears private session state.
- [ ] Quick queue search by each field, wildcard escaping, status/research filters, ordering and page boundaries work. Empty results and errors recover.
- [ ] Quick queue loads only current page; Full management and Duplicate review load complete data on demand. Totals and duplicates agree with synthetic fixtures.
- [ ] Realtime insert, update and delete synchronize; disconnect/reconnect reconciles; no stale records after sign-out.
- [ ] Undergraduate individual and all-member clearance, graduate status updates, and stale record-version conflicts behave correctly.
- [ ] Bulk clearance covers >20 test rows, includes a stale version and missing record, reports failures and reconciles results. Never use real student records for destructive testing.
- [ ] Submit test documents including duplicate names, Unicode, near-limit and invalid sizes; test no-file workflow when permitted. Compression feedback progresses; finalized tracking ID works; retry does not duplicate accepted record.
- [ ] Preview PDF/image/text; unsupported file skips archive fetch; rapid switching and closing cancel stale operations; failed retrieval can retry; oversized or corrupt archives are rejected.
- [ ] Single and bulk ZIP export save files successfully before marking exported; cancelled or failed save does not mark exported. Test keep-cloud and remove-cloud confirmation with disposable test files only.
- [ ] Verify Phase 3A SQL migration in staging and confirm the production application still searches correctly; check index validity and query plans with synthetic inputs, not real names.

## 4. Release decision

Run the full lint/test/build pipeline and anonymous audit on the preview. Review the authenticated checklist with an authorized operator. Use a separate staging Supabase project for writes. If a regression is observed, do not merge or promote; investigate the affected phase and use a reviewed Git revert if rollback is necessary. Do not remove the Phase 3A indexes just to revert application code. Record deployment commit, date, environment, sample counts, measurements, and outstanding issues. The repository tests and audit do not replace authenticated browser checks or database validation.
