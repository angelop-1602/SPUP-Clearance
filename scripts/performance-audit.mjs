import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

export const PUBLIC_ROUTES = ['/', '/undergraduate', '/graduate', '/track', '/coordinators', '/admin', '/admin/duplicates'];
const PRIVATE_ROUTES = [
  ['/api/admin/me', 'GET'],
  ['/api/admin/submissions', 'GET'],
  ['/api/admin/submissions/stream', 'GET'],
  ['/api/admin/submissions/page', 'POST'],
  ['/api/admin/submissions/changes', 'POST'],
  ['/api/coordinator-lookup', 'GET'],
  ['/api/coordinator-lookup', 'POST'],
];

export function auditOrigin(value) {
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Use an HTTPS origin or HTTP localhost, without credentials, a path, query or fragment.');
  }
  return url.origin;
}

export function summarize(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const quantile = (p) => Math.round(sorted[Math.ceil(p * sorted.length) - 1]);
  return { samples: sorted.length, min: Math.round(sorted[0]), p50: quantile(0.5), p95: quantile(0.95), max: Math.round(sorted.at(-1)) };
}

export function inspectResponse(response, protectedRoute) {
  if (protectedRoute) {
    const cache = response.headers.get('cache-control') ?? '';
    return ([401, 403].includes(response.status) && /(?:^|,)\s*no-store\s*(?:,|$)/i.test(cache) &&
      /application\/json/i.test(response.headers.get('content-type') ?? '')) ? null : 'Expected JSON denial (401/403) and no-store';
  }
  return response.status === 200 && /text\/html/i.test(response.headers.get('content-type') ?? '') &&
    response.headers.get('x-content-type-options')?.toLowerCase() === 'nosniff' &&
    response.headers.get('x-frame-options')?.toUpperCase() === 'DENY' ? null : 'Expected HTML 200 and security headers';
}

async function probe(origin, path, method, protectedRoute, fetcher) {
  const start = performance.now();
  try {
    const response = await fetcher(origin + path, {
      method, redirect: 'manual', cache: 'no-store', credentials: 'omit',
      signal: AbortSignal.timeout(20_000),
      ...(method === 'POST' ? { headers: { 'Content-Type': 'application/json' }, body: '{}' } : {}),
    });
    const headersMs = performance.now() - start;
    const issue = inspectResponse(response, protectedRoute);
    // Never read, retain or print a protected response body, even if access is unexpectedly allowed.
    if (protectedRoute || issue) {
      await response.body?.cancel();
      return { status: response.status, issue, headersMs };
    }
    let bytes = 0;
    if (response.body) {
      const reader = response.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > 5 * 1024 * 1024) {
            await reader.cancel();
            return { status: response.status, issue: 'HTML exceeds 5 MiB audit cap', headersMs };
          }
        }
      } finally { reader.releaseLock(); }
    }
    return { status: response.status, issue: null, headersMs, totalMs: performance.now() - start, bytes };
  } catch (error) {
    return { status: null, issue: `Request failed (${error?.name === 'TimeoutError' ? 'timeout' : 'network or stream error'})` };
  }
}

export async function runAudit(value, samples = 3, fetcher = fetch) {
  const origin = auditOrigin(value);
  if (!Number.isInteger(samples) || samples < 1 || samples > 10) throw new Error('Samples must be an integer from 1 to 10.');
  const results = [];
  // Sequential requests only: do not load-test a production deployment.
  for (const path of PUBLIC_ROUTES) {
    const attempts = [];
    for (let i = 0; i < samples; i++) attempts.push(await probe(origin, path, 'GET', false, fetcher));
    const ok = attempts.filter((attempt) => !attempt.issue);
    results.push({ path, method: 'GET', passed: ok.length === samples, failures: attempts.filter((a) => a.issue).map((a) => ({ status: a.status, issue: a.issue })), headersMs: summarize(ok.map((a) => a.headersMs)), totalMs: summarize(ok.map((a) => a.totalMs)), htmlBytes: ok.length ? ok.at(-1).bytes : null });
  }
  for (const [path, method] of PRIVATE_ROUTES) {
    const result = await probe(origin, path, method, true, fetcher);
    results.push({ path, method, passed: !result.issue, status: result.status, issue: result.issue });
  }
  return { origin, samples, measuredAt: new Date().toISOString(), passed: results.every((r) => r.passed), results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [origin, count = '3', ...extra] = process.argv.slice(2);
    if (!origin || extra.length || !/^\d+$/.test(count)) throw new Error('Usage: npm run audit:performance -- https://your-app.example 3');
    const report = await runAudit(origin, Number(count));
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.passed ? 0 : 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Audit failed');
    process.exitCode = 1;
  }
}
