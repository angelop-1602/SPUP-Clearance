import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditOrigin, summarize, inspectResponse, runAudit, PUBLIC_ROUTES } from '../scripts/performance-audit.mjs';

test('audit accepts origins only and allows HTTP only on loopback', () => {
  assert.equal(auditOrigin('https://example.invalid/'), 'https://example.invalid');
  assert.equal(auditOrigin('http://localhost:3000'), 'http://localhost:3000');
  for (const url of ['http://example.invalid', 'https://user:secret@example.invalid', 'https://example.invalid/path', 'https://example.invalid/?token=secret', 'https://example.invalid/#fragment']) {
    assert.throws(() => auditOrigin(url));
  }
});

test('summary uses nearest-rank percentiles without modifying samples', () => {
  const values = [100, 1, 10];
  assert.deepEqual(summarize(values), { samples: 3, min: 1, p50: 10, p95: 100, max: 100 });
  assert.deepEqual(values, [100, 1, 10]);
  assert.equal(summarize([]), null);
});

test('protected responses must deny access and prevent caching', () => {
  const headers = { 'content-type': 'application/json', 'cache-control': 'private, no-store' };
  assert.equal(inspectResponse(new Response('{}', { status: 401, headers }), true), null);
  assert.ok(inspectResponse(new Response('{}', { status: 200, headers }), true));
  assert.ok(inspectResponse(new Response('{}', { status: 403, headers: { 'content-type': 'application/json' } }), true));
});

test('audit uses bounded read-only probes without credentials or redirects', async () => {
  const calls = [];
  let protectedCancelled = 0;
  const mock = async (url, options) => {
    calls.push({ url, options });
    if (url.includes('/api/')) return new Response(new ReadableStream({ cancel() { protectedCancelled++; } }), { status: 401, headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' } });
    return new Response('<html></html>', { headers: { 'content-type': 'text/html', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' } });
  };
  const report = await runAudit('https://example.invalid', 2, mock);
  assert.equal(report.passed, true);
  assert.equal(calls.length, PUBLIC_ROUTES.length * 2 + 7);
  assert.equal(protectedCancelled, 7);
  assert.ok(calls.every(({ options }) => options.credentials === 'omit' && options.redirect === 'manual' && !options.headers?.Authorization));
  assert.equal(report.results[0].htmlBytes, 13);
  await assert.rejects(runAudit('https://example.invalid', 11, mock));
});

test('unexpected protected access is reported without reading its body', async () => {
  const mock = async (url) => url.includes('/api/')
    ? new Response('SYNTHETIC_PRIVATE_DATA', { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' } })
    : new Response('html', { headers: { 'content-type': 'text/html', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' } });
  const report = await runAudit('https://example.invalid', 1, mock);
  assert.equal(report.passed, false);
  assert.ok(!JSON.stringify(report).includes('SYNTHETIC_PRIVATE_DATA'));
});
