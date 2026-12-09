import assert from "node:assert/strict";
import { test } from "node:test";
import { BULK_CLEAR_BATCH_SIZE, BULK_CLEAR_WRITE_CONCURRENCY, parseBulkClearItems, splitBulkClearBatches, settleBulkClearWrites } from "../src/lib/submissions/bulk-clearance.ts";

const row = (id = "TEST-1", version = 0) => ({ id, version });

test("bulk clearance validates unique IDs and exact integer versions", () => {
  assert.deepEqual(parseBulkClearItems([row(), row("TEST-2", 3)]), [row(), row("TEST-2", 3)]);
  for (const invalid of [null, [], [row(), row()], [row("bad/id")], [row("ok", -1)], [row("ok", 1.5)], [row("ok", 2147483648)], [{ id: "ok" }], Array.from({ length: BULK_CLEAR_BATCH_SIZE + 1 }, (_, i) => row(`id-${i}`))]) {
    assert.throws(() => parseBulkClearItems(invalid));
  }
});

test("batch splitting preserves order, including the final partial batch", () => {
  const values = Array.from({ length: 41 }, (_, i) => row(`id-${i}`));
  const batches = splitBulkClearBatches(values);
  assert.deepEqual(batches.map((batch) => batch.length), [20, 20, 1]);
  assert.deepEqual(batches.flat(), values);
  assert.deepEqual(splitBulkClearBatches([]), []);
});

test("bounded writes preserve input order and isolate errors", async () => {
  let active = 0;
  let peak = 0;
  const results = await settleBulkClearWrites(Array.from({ length: 17 }, (_, i) => i), async (index) => {
    active++;
    peak = Math.max(peak, active);
    try {
      await new Promise((resolve) => setTimeout(resolve, index % 3));
      if (index === 6) throw new Error("conflict");
      return index;
    } finally { active--; }
  });
  assert.equal(peak, BULK_CLEAR_WRITE_CONCURRENCY);
  assert.equal(results.length, 17);
  assert.equal(results[6].status, "rejected");
  assert.deepEqual(results[16], { status: "fulfilled", value: 16 });
});
