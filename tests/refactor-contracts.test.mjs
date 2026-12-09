import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeQueueResponse, normalizeStudent } from '../src/lib/submissions/queue-response.ts';
import { fetchSnapshotPage, snapshotPage } from '../src/lib/submissions/snapshot-page.ts';

const user = { uid: 'test-user', email: 'test@example.invalid' };
const apiRow = { id: 'test', name: 'Synthetic Student', submittedAt: '2026-01-01T00:00:00Z', updatedAt: null, exportedAt: '2026-01-02T00:00:00Z', status: 'Cleared', groupMembers: [] };
const dbRow = (id) => ({ id, submitted_at: '2026-01-01T00:00:00.123456+00:00' });

test('queue decoding preserves identity, row fields and date conversion', () => {
  const { user: verified, page } = decodeQueueResponse({ user, submissions: [apiRow], hasMore: true }, 10);
  assert.deepEqual(verified, user);
  assert.equal(page.hasMore, true);
  assert.deepEqual(page.rows, [normalizeStudent(apiRow)]);
  assert.equal(page.rows[0].submittedAt.toISOString(), '2026-01-01T00:00:00.000Z');
  assert.equal(page.rows[0].updatedAt, undefined);
  assert.equal(page.rows[0].exportedAt.toISOString(), '2026-01-02T00:00:00.000Z');
  assert.equal(apiRow.updatedAt, null);
  assert.equal(page.rows[0].status, 'Cleared');
});

test('queue decoding rejects malformed identity, pages, and dates', () => {
  const payload = { user, submissions: [], hasMore: false };
  assert.deepEqual(decodeQueueResponse(payload, 10).page, { rows: [], hasMore: false });
  for (const invalid of [null, {}, { ...payload, user: null }, { ...payload, hasMore: 'false' }, { ...payload, submissions: Array(11).fill(apiRow) }, { ...payload, submissions: [{ ...apiRow, submittedAt: 'invalid' }] }]) {
    assert.throws(() => decodeQueueResponse(invalid, 10));
  }
});

test('snapshot pagination preserves exact timestamps and handles last and empty pages', () => {
  const rows = [dbRow('b'), dbRow('a')];
  assert.deepEqual(snapshotPage(rows, 2), { rows, next: rows[1], done: false });
  assert.equal(snapshotPage(rows, 3).done, true);
  assert.deepEqual(snapshotPage([], 500, rows[1]), { rows: [], next: undefined, done: true });
  assert.throws(() => snapshotPage(rows, 1), /page size/);
  assert.throws(() => snapshotPage(rows, 2, rows[1]), /did not advance/);
});

function fakeSupabase(result) {
  const calls = [];
  const builder = {};
  for (const name of ['from', 'select', 'order', 'limit', 'rpc']) builder[name] = (...args) => { calls.push([name, ...args]); return builder; };
  builder.abortSignal = (signal) => { calls.push(['signal', signal]); return Promise.resolve(result); };
  return { builder, calls };
}

test('stream first page and JSON fallback retain their original query contracts', async () => {
  const signal = new AbortController().signal;
  const row = dbRow('a');
  const { builder, calls } = fakeSupabase({ data: [row], error: null });
  const first = await fetchSnapshotPage(builder, signal, undefined, 50);
  assert.equal(first.done, true);
  assert.deepEqual(calls, [['from', 'submissions'], ['select', '*'], ['order', 'submitted_at', { ascending: false }], ['order', 'id', { ascending: false }], ['limit', 50], ['signal', signal]]);
  calls.length = 0;
  await fetchSnapshotPage(builder, signal);
  assert.deepEqual(calls, [['rpc', 'list_clearance_submissions', {}], ['signal', signal]]);
  calls.length = 0;
  const cursor = dbRow('b');
  await fetchSnapshotPage(builder, signal, cursor, 50);
  assert.deepEqual(calls, [['rpc', 'list_clearance_submissions', { before_time: cursor.submitted_at, before_id: 'b' }], ['signal', signal]]);
});

test('snapshot queries reject database failures and cancellation without leaking upstream details', async () => {
  const { builder, calls } = fakeSupabase({ data: null, error: { message: 'private test detail' } });
  await assert.rejects(fetchSnapshotPage(builder, new AbortController().signal), { message: 'Submission snapshot query failed' });
  const controller = new AbortController();
  controller.abort();
  calls.length = 0;
  await assert.rejects(fetchSnapshotPage(builder, controller.signal), { name: 'AbortError' });
  assert.equal(calls.length, 0);
  const late = new AbortController();
  builder.abortSignal = () => { late.abort(); return Promise.resolve({ data: [], error: null }); };
  await assert.rejects(fetchSnapshotPage(builder, late.signal), { name: 'AbortError' });
});
