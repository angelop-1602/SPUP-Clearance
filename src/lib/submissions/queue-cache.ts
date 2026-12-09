// Private, bounded, in-memory cache. One instance per authorized admin session.
// No cookies, localStorage, IndexedDB, service worker, or HTTP caching.
export const QUEUE_CACHE_TTL_MS = 45_000;
export const QUEUE_CACHE_MAX_PAGES = 12;
export const QUEUE_PREFETCH_PAGES = 2;

type Entry<T> = { value: T; expires: number };
type Pending<T> = { controller: AbortController; promise: Promise<T> };

export class QueuePageCache<T> {
  private entries = new Map<string, Entry<T>>();
  private pending = new Map<string, Pending<T>>();

  private readonly maxPages: number;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(maxPages = QUEUE_CACHE_MAX_PAGES, ttlMs = QUEUE_CACHE_TTL_MS, now: () => number = Date.now) {
    this.maxPages = maxPages;
    this.ttlMs = ttlMs;
    this.now = now;
  }

  peek(key: string): T | undefined {
    const entry = this.entries.get(key);
    return entry && entry.expires > this.now() ? entry.value : undefined;
  }

  load(key: string, loader: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const cached = this.peek(key);
    if (cached !== undefined) {
      const entry = this.entries.get(key)!;
      this.entries.delete(key);
      this.entries.set(key, entry);
      return Promise.resolve(cached);
    }
    const existing = this.pending.get(key);
    if (existing) return existing.promise;

    const controller = new AbortController();
    const promise = Promise.resolve().then(() => {
      controller.signal.throwIfAborted();
      return loader(controller.signal);
    }).then((value) => {
      // A late response from an invalidated generation must never repopulate the cache.
      controller.signal.throwIfAborted();
      this.store(key, value);
      return value;
    }).finally(() => {
      if (this.pending.get(key)?.controller === controller) this.pending.delete(key);
    });
    this.pending.set(key, { controller, promise });
    return promise;
  }

  private store(key: string, value: T) {
    this.entries.delete(key);
    this.entries.set(key, { value, expires: this.now() + this.ttlMs });
    while (this.entries.size > this.maxPages) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  // Seed only from a freshly authorized combined bootstrap response.
  prime(key: string, value: T) {
    if (!this.pending.has(key)) this.store(key, value);
  }

  clear() {
    this.entries.clear();
    for (const request of this.pending.values()) request.controller.abort();
    this.pending.clear();
  }
}
