import assert from "node:assert/strict";
import { test } from "node:test";
import { changedSubmissionIds, isSyncSubmissionId, mergeSubmissionChanges } from "../src/lib/submissions/realtime-sync.ts";

const row = (id, time, version = 1) => ({ id, submittedAt: new Date(time), version });

test("realtime notifications provide IDs only, with a safe fallback for unknown IDs", () => {
  assert.deepEqual(changedSubmissionIds({ new: { id: "SPUP_1" }, old: {} }), ["SPUP_1"]);
  assert.deepEqual(changedSubmissionIds({ new: { id: "SPUP_1" }, old: { id: "SPUP_1" } }), ["SPUP_1"]);
  assert.deepEqual(changedSubmissionIds({ new: {}, old: { id: "SPUP_2" } }), ["SPUP_2"]);
  assert.deepEqual(changedSubmissionIds({ new: { id: "new" }, old: { id: "old" } }), ["new", "old"]);
  assert.equal(changedSubmissionIds({ new: {}, old: {} }), null);
  assert.equal(changedSubmissionIds({ new: { id: "invalid,query" }, old: {} }), null);
  assert.equal(isSyncSubmissionId("a".repeat(129)), false);
  assert.equal(isSyncSubmissionId(null), false);
});

test("a delta merges inserts, updates and deletes without replacing unaffected rows", () => {
  const unaffected = row("B", 2000);
  const old = [unaffected, row("A", 1000), row("D", 500)];
  const changed = row("A", 1000, 2);
  const inserted = row("C", 3000);
  const next = mergeSubmissionChanges(old, ["A", "C", "D"], [changed, inserted]);
  assert.deepEqual(next.map((value) => value.id), ["C", "B", "A"]);
  assert.equal(next[1], unaffected);
  assert.equal(next[2], changed);
  assert.equal(old.length, 3);
});

test("delta merge ignores unsolicited/duplicate rows and keeps deterministic ordering", () => {
  const old = [row("A", 1000)];
  const b = row("B", 1000);
  const result = mergeSubmissionChanges(old, ["B"], [b, b, row("C", 1000)]);
  assert.deepEqual(result.map((value) => value.id), ["B", "A"]);
});
