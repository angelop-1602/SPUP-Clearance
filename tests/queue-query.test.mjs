import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_QUEUE_FILTERS, MAX_QUEUE_PAGE, parseQueueQuery, parseQueueBody, literalContainsPattern, queueRange, splitQueuePage } from "../src/lib/submissions/queue-query.ts";

test("queue defaults and bounded pages", () => {
  assert.deepEqual(parseQueueQuery(new URLSearchParams()), { ...DEFAULT_QUEUE_FILTERS, page: 1 });
  assert.deepEqual(queueRange(1), { from: 0, to: 10 });
  assert.deepEqual(queueRange(2), { from: 10, to: 20 });
  for (const page of ["0", "-1", "1.5", "Infinity", "1e2", String(MAX_QUEUE_PAGE + 1)]) {
    assert.throws(() => parseQueueQuery(new URLSearchParams({ page })));
  }
});
test("queue filters are allowlisted and search wildcards are escaped", () => {
  const input = new URLSearchParams({ field: "student_id", search: "  ABC_%\\  ", status: "Cleared", researchType: "Not Applicable", sort: "name" });
  const result = parseQueueQuery(input);
  assert.equal(result.search, "ABC_%\\");
  assert.equal(literalContainsPattern(result.search), "%ABC\\_\\%\\\\%");
  for (const [key, value] of [["field", "zip_path"], ["status", "invalid"], ["researchType", "invalid"], ["sort", "invalid"], ["search", "a*b"], ["search", "x".repeat(161)], ["search", "a\u0000b"]]) {
    assert.throws(() => parseQueueQuery(new URLSearchParams({ [key]: value })));
  }
});
test("lookahead is not returned and terminal pages are detected", () => {
  const rows = Array.from({ length: 11 }, (_, i) => i);
  assert.deepEqual(splitQueuePage(rows, 1), { rows: rows.slice(0, 10), hasMore: true });
  assert.deepEqual(splitQueuePage(rows.slice(0, 10), 1), { rows: rows.slice(0, 10), hasMore: false });
  assert.deepEqual(splitQueuePage([], 3), { rows: [], hasMore: false });
  assert.equal(splitQueuePage(rows, MAX_QUEUE_PAGE).hasMore, false);
});

test("POST body only accepts string values for supported filters", () => {
  assert.deepEqual(parseQueueBody({ page: "2", search: "student@example.invalid", field: "email" }), {
    ...DEFAULT_QUEUE_FILTERS, page: 2, search: "student@example.invalid", field: "email",
  });
  assert.throws(() => parseQueueBody({ page: 2 }));
  assert.throws(() => parseQueueBody({ search: ["a", "b"] }));
  assert.throws(() => parseQueueBody({ field: "zip_path" }));
});
