import assert from "node:assert/strict";
import { test } from "node:test";
import { readSubmissionSnapshot } from "../src/lib/submissions/snapshot-stream.ts";

const encoder = new TextEncoder();
const frame = (value) => JSON.stringify(value) + "\n";
const response = (text, size = 7) => {
  const bytes = encoder.encode(text);
  return new Response(new ReadableStream({
    start(controller) {
      for (let offset = 0; offset < bytes.length; offset += size) {
        controller.enqueue(bytes.slice(offset, offset + size));
      }
      controller.close();
    },
  }), { headers: { "content-type": "application/x-ndjson; charset=utf-8" } });
};

test("snapshot supports split UTF-8 and frame boundaries with a bounded preview", async () => {
  const rows = Array.from({ length: 54 }, (_, index) => ({ id: String(index), name: "José 📚" }));
  const progress = [];
  const data = frame({ type: "rows", rows: rows.slice(0, 50) }) +
    frame({ type: "rows", rows: rows.slice(50) }) + frame({ type: "done", count: 54 });
  assert.deepEqual(await readSubmissionSnapshot(response(data, 1), (value) => progress.push(value)), rows);
  assert.deepEqual(progress.map((value) => value.loaded), [50, 54]);
  assert.deepEqual(progress[0].rows, rows.slice(0, 10));
  assert.equal(progress[1].rows.length, 10);
});

test("an empty snapshot completes without preview", async () => {
  assert.deepEqual(await readSubmissionSnapshot(response(frame({ type: "done", count: 0 })), () => assert.fail("unexpected preview")), []);
});

test("partial, invalid, interrupted, duplicate and incorrectly counted streams fail closed", async () => {
  const first = frame({ type: "rows", rows: [{ id: "one" }] });
  for (const data of [first, first + frame({ type: "error" }), first + frame({ type: "done", count: 2 }), first + first + frame({ type: "done", count: 2 }), first + frame({ type: "done", count: 1 }) + first, '{bad json}\n', frame({ type: "rows", rows: [{ name: "missing ID" }] })]) {
    await assert.rejects(readSubmissionSnapshot(response(data)));
  }
  await assert.rejects(readSubmissionSnapshot(new Response('{}', { headers: { "content-type": "application/json" } })));
});
