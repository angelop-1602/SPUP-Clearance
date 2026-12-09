import assert from "node:assert/strict";
import { test } from "node:test";
import { compressionProgress } from "../src/lib/uploads/archive-progress.ts";
import { buildArchiveOffThread } from "../src/lib/uploads/archive-client.ts";

test("compression progress is bounded, monotonic and throttled to five percent", () => {
  let previous = -1;
  const emitted = [];
  for (let percent = 0; percent <= 100; percent += 0.25) {
    const value = compressionProgress(percent, previous);
    if (value !== null) { emitted.push(value); previous = value; }
  }
  assert.deepEqual(emitted, Array.from({ length: 21 }, (_, i) => i * 5));
  assert.equal(compressionProgress(110, 95), 100);
  assert.equal(compressionProgress(30, 45), null);
  assert.equal(compressionProgress(-1, -1), 0);
  assert.equal(compressionProgress(NaN, 0), null);
  assert.equal(compressionProgress(Infinity, 0), null);
});

test("worker completion and compression errors terminate the worker", async () => {
  const original = globalThis.Worker;
  let mode = "result";
  let terminated = 0;
  const file = new File(["synthetic"], "sample.txt");
  const archive = new Blob(["synthetic archive"], { type: "application/zip" });
  class FakeWorker {
    constructor() { queueMicrotask(() => this.onmessage({ data: { type: "ready" } })); }
    postMessage(request) {
      assert.equal(request.files[0], file);
      queueMicrotask(() => {
        this.onmessage({ data: { type: "progress", percent: 50 } });
        this.onmessage({ data: mode === "result"
          ? { type: "result", result: { fileList: [file.name], archive } }
          : { type: "error", message: "Synthetic compression failure" } });
      });
    }
    terminate() { terminated++; }
  }
  globalThis.Worker = FakeWorker;
  try {
    const updates = [];
    assert.deepEqual(await buildArchiveOffThread([file], (percent) => updates.push(percent)), { fileList: [file.name], archive });
    assert.deepEqual(updates, [50]);
    mode = "error";
    await assert.rejects(buildArchiveOffThread([file]), /Synthetic compression failure/);
    assert.equal(terminated, 2);
    assert.deepEqual(await buildArchiveOffThread([]), { fileList: [], archive: null });
    assert.equal(terminated, 2);
  } finally {
    if (original === undefined) delete globalThis.Worker;
    else globalThis.Worker = original;
  }
});
