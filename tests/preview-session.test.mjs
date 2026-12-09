import assert from "node:assert/strict";
import { test } from "node:test";
import JSZip from "jszip";
import { createPreviewSession } from "../src/lib/uploads/preview-session.ts";
import { readZipEntry } from "../src/lib/uploads/preview.ts";

test("concurrent preview and entry download share one archive request", async () => {
  const session = createPreviewSession();
  let calls = 0;
  const archive = {};
  const loader = async () => { calls++; return archive; };
  const first = session.load(loader);
  const second = session.load(loader);
  assert.equal(first, second);
  assert.equal(await first, archive);
  assert.equal(await session.load(loader), archive);
  assert.equal(calls, 1);
});

test("failed archive loads can retry", async () => {
  const session = createPreviewSession();
  await assert.rejects(session.load(async () => { throw new Error("offline"); }), /offline/);
  assert.equal(await session.load(async () => "retry"), "retry");
});

test("reset aborts the old scope without clearing the new cache", async () => {
  const session = createPreviewSession();
  const previous = session.signal;
  const first = session.load(async (signal) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  }));
  await Promise.resolve();
  session.reset();
  assert.equal(previous.aborted, true);
  assert.equal(session.signal.aborted, false);
  const next = session.load(async () => "new");
  await assert.rejects(first, { name: "AbortError" });
  assert.equal(await next, "new");
  assert.equal(await session.load(async () => "unexpected"), "new");
});

test("entry reads support cancellation and preserve byte limits", async () => {
  const zip = new JSZip();
  zip.file("test.txt", "a".repeat(100000));
  const loaded = await JSZip.loadAsync(await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }));
  const entry = loaded.file("test.txt");
  const controller = new AbortController();
  const pending = readZipEntry(entry, 100000, controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  await assert.rejects(readZipEntry(entry, 100000, controller.signal), { name: "AbortError" });
  await assert.rejects(readZipEntry(entry, 1024), /exceeds/);
  assert.equal((await readZipEntry(entry, 100000)).byteLength, 100000);
});
