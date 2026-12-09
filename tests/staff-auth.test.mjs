import test from 'node:test';
import assert from 'node:assert/strict';
import { verifiedStaffIdentity } from '../src/lib/api/verified-staff-identity.ts';
import { resolveStaffSession } from '../src/lib/submissions/staff-bootstrap.ts';
import { QueuePageCache } from '../src/lib/submissions/queue-cache.ts';

const uid = '12345678-1234-1234-1234-123456789abc';
const email = 'admin@example.invalid';
const identity = { id: uid, email };
const claims = { sub: uid, role: 'authenticated', email };
function fakeAuth(claimResponse, userResponse = { data: { user: identity }, error: null }) {
  const calls = [];
  return {
    calls,
    async getClaims() { calls.push('claims'); return claimResponse; },
    async getUser() { calls.push('live'); return userResponse; },
  };
}

test('read mode accepts only the SDK-verified claims identity', async () => {
  const auth = fakeAuth({ data: { claims }, error: null });
  assert.deepEqual(await verifiedStaffIdentity(auth, 'claims'), identity);
  assert.deepEqual(auth.calls, ['claims']);
});
test('invalid, absent, anonymous, or non-user claims fail closed without fallback', async () => {
  for (const response of [
    { data: null, error: null },
    { data: { claims }, error: new Error('invalid token') },
    { data: { claims: { ...claims, role: 'service_role' } }, error: null },
    { data: { claims: { ...claims, is_anonymous: true } }, error: null },
    { data: { claims: { ...claims, sub: 'bad' } }, error: null },
  ]) {
    const auth = fakeAuth(response);
    assert.equal(await verifiedStaffIdentity(auth, 'claims'), null);
    assert.deepEqual(auth.calls, ['claims']);
  }
});
test('sensitive operations retain live user verification', async () => {
  const auth = fakeAuth({ data: { claims }, error: null });
  assert.deepEqual(await verifiedStaffIdentity(auth, 'live'), identity);
  assert.deepEqual(auth.calls, ['live']);
  const revoked = fakeAuth({ data: { claims }, error: null }, { data: { user: null }, error: new Error('revoked') });
  assert.equal(await verifiedStaffIdentity(revoked, 'live'), null);
  assert.deepEqual(revoked.calls, ['live']);
});
test('combined response avoids the separate identity request and seeds the page cache', async () => {
  const signal = new AbortController().signal;
  let verified = 0;
  const user = { uid, email };
  const page = { rows: [{ id: 'sample' }], hasMore: false };
  const result = await resolveStaffSession(signal, async () => { verified++; return user; }, async () => ({ user, page }));
  assert.deepEqual(result, { user, page });
  assert.equal(verified, 0);
  const cache = new QueuePageCache();
  cache.prime('first', result.page);
  assert.deepEqual(await cache.load('first', () => { throw new Error('unnecessary request'); }), page);
});
test('explicit denial does not fall back to identity-only request', async () => {
  const result = await resolveStaffSession(new AbortController().signal, () => { throw new Error('must not retry denial'); }, async () => ({ user: null }));
  assert.deepEqual(result, { user: null });
});
test('queue failure falls back to identity-only and warm startup only verifies identity', async () => {
  let calls = 0;
  const verify = async () => { calls++; return { uid, email }; };
  const signal = new AbortController().signal;
  assert.deepEqual(await resolveStaffSession(signal, verify, async () => { throw new Error('queue unavailable'); }), { user: { uid, email } });
  assert.deepEqual(await resolveStaffSession(signal, verify), { user: { uid, email } });
  assert.equal(calls, 2);
});
test('aborted auth events cannot publish or fall back after a late response', async () => {
  const controller = new AbortController();
  await assert.rejects(resolveStaffSession(controller.signal, () => { throw new Error('must not verify'); }, async () => {
    controller.abort();
    return { user: { uid, email }, page: { rows: [], hasMore: false } };
  }), { name: 'AbortError' });
});
test('primed page expires, is bounded and can be cleared', async () => {
  let time = 0;
  const cache = new QueuePageCache(1, 10, () => time);
  cache.prime('first', 1);
  cache.prime('second', 2);
  assert.equal(cache.peek('first'), undefined);
  assert.equal(cache.peek('second'), 2);
  time = 11;
  assert.equal(cache.peek('second'), undefined);
  cache.prime('third', 3);
  cache.clear();
  assert.equal(cache.peek('third'), undefined);
});
