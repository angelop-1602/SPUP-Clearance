import test from "node:test";
import assert from "node:assert/strict";
import { QueuePageCache } from "../src/lib/submissions/queue-cache.ts";

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

test("prefetch and foreground requests share one in-flight promise and cached result", async () => {
  const cache = new QueuePageCache();
  const gate = deferred();
  let loads = 0;
  const loader = () => { loads++; return gate.promise; };
  const prefetch = cache.load("page=2", loader);
  const foreground = cache.load("page=2", loader);
  assert.equal(prefetch, foreground);
  gate.resolve({ rows: [2], hasMore: true });
  const result = await foreground;
  assert.equal(loads, 1);
  assert.equal(cache.peek("page=2"), result);
  assert.equal(await cache.load("page=2", loader), result);
  assert.equal(loads, 1);
});

test("cache expiry and filter isolation", async () => {
  let now = 0;
  const cache = new QueuePageCache(12, 45, () => now);
  await cache.load("status=all&page=1", async () => [1]);
  assert.equal(cache.peek("status=Cleared&page=1"), undefined);
  now = 44;
  assert.deepEqual(cache.peek("status=all&page=1"), [1]);
  now = 45;
  assert.equal(cache.peek("status=all&page=1"), undefined);
  assert.deepEqual(await cache.load("status=all&page=1", async () => [3]), [3]);
});

test("cache evicts least recently used pages when bounded limit is reached", async () => {
  const cache = new QueuePageCache(2);
  await cache.load("1", async () => 1);
  await cache.load("2", async () => 2);
  await cache.load("1", async () => 99);
  await cache.load("3", async () => 3);
  assert.equal(cache.peek("2"), undefined);
  assert.equal(cache.peek("1"), 1);
  assert.equal(cache.peek("3"), 3);
});

test("clear aborts in-flight requests and prevents late responses from replacing new data", async () => {
  const cache = new QueuePageCache();
  const gate = deferred();
  let signal;
  const old = cache.load("1", (value) => { signal = value; return gate.promise; });
  await Promise.resolve();
  const rejected = assert.rejects(old, { name: "AbortError" });
  cache.clear();
  assert.equal(signal.aborted, true);
  await cache.load("1", async () => "new");
  gate.resolve("old");
  await rejected;
  assert.equal(cache.peek("1"), "new");
  cache.clear();
  assert.equal(cache.peek("1"), undefined);
});

test("a failed request is not cached and can be retried", async () => {
  const cache = new QueuePageCache();
  await assert.rejects(cache.load("1", async () => { throw new Error("network"); }), /network/);
  assert.equal(cache.peek("1"), undefined);
  assert.equal(await cache.load("1", async () => "retry"), "retry");
});
