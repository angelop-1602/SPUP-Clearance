import test from "node:test";
import assert from "node:assert/strict";
import { QueueSessionPreview, QUEUE_PREVIEW_STORAGE_KEY, QUEUE_PREVIEW_TTL_MS, clearQueueSessionPreview } from "../src/lib/submissions/queue-session-preview.ts";

function makeStorage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
}
const sample = { rows: [{ id: "synthetic", name: "Test Student", studentId: "TEST", status: "Submitted",
  researchType: "Thesis", submittedAt: new Date("2026-01-01T00:00:00Z"),
  email: "private@example.invalid", zipPath: "private.zip", version: 7 }], hasMore: true };

test("restore the same verified user's page across instances, retaining only display fields", () => {
  const storage = makeStorage();
  const first = new QueueSessionPreview("admin-a", storage, () => 1000);
  first.activate(); first.write(1, sample); first.write(2, sample);
  const second = new QueueSessionPreview("admin-a", storage, () => 2000);
  second.activate();
  assert.deepEqual(second.read(1)?.rows[0], { id: "synthetic", name: "Test Student", studentId: "TEST", status: "Submitted", researchType: "Thesis", submittedAt: new Date("2026-01-01T00:00:00Z") });
  assert.equal(second.read(2)?.hasMore, true);
  assert.doesNotMatch(storage.getItem(QUEUE_PREVIEW_STORAGE_KEY), /private@example|private\.zip|"version"/);
});
test("expiry is based on server response write time, not subsequent reads", () => {
  const storage = makeStorage(); let now = 100;
  const cache = new QueueSessionPreview("admin-a", storage, () => now);
  cache.activate(); cache.write(1, sample);
  now += QUEUE_PREVIEW_TTL_MS - 1; cache.activate(); assert.ok(cache.read(1));
  now++; assert.equal(cache.read(1), undefined);
});
test("different identities cannot read or repopulate the previous owner's preview", () => {
  const storage = makeStorage();
  const a = new QueueSessionPreview("admin-a", storage);
  const b = new QueueSessionPreview("admin-b", storage);
  a.activate(); a.write(1, sample); assert.equal(b.read(1), undefined);
  b.activate(); assert.equal(a.read(1), undefined); a.write(1, sample);
  assert.equal(b.read(1), undefined); b.write(1, sample); assert.ok(b.read(1));
});
test("invalidation and logout clear preview; late writes after logout cannot recreate it", () => {
  const storage = makeStorage(); const cache = new QueueSessionPreview("admin-a", storage);
  cache.activate(); cache.write(1, sample); cache.clearPages(); assert.equal(cache.read(1), undefined);
  cache.write(1, sample); clearQueueSessionPreview(storage); cache.write(1, sample);
  assert.equal(cache.read(1), undefined); assert.equal(storage.getItem(QUEUE_PREVIEW_STORAGE_KEY), null);
});
test("reject malformed and oversized pages; handle blocked session storage", () => {
  const storage = makeStorage(); const cache = new QueueSessionPreview("admin-a", storage);
  storage.setItem(QUEUE_PREVIEW_STORAGE_KEY, "{"); assert.equal(cache.read(1), undefined);
  cache.activate(); cache.write(13, sample); cache.write(1, { ...sample, rows: Array(11).fill(sample.rows[0]) });
  assert.equal(cache.read(13), undefined); assert.equal(cache.read(1), undefined);
  cache.write(1, { ...sample, rows: [sample.rows[0], sample.rows[0]] }); assert.equal(cache.read(1), undefined);
  const blocked = { getItem() { throw Error("blocked"); }, setItem() { throw Error("blocked"); }, removeItem() { throw Error("blocked"); } };
  const fallback = new QueueSessionPreview("admin-a", blocked); fallback.activate(); fallback.write(1, sample); fallback.clearPages(); assert.equal(fallback.read(1), undefined);
});
