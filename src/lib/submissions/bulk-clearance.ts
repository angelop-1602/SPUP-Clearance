export const BULK_CLEAR_BATCH_SIZE = 20;
export const BULK_CLEAR_WRITE_CONCURRENCY = 5;
export type BulkClearItem = { id: string; version: number };

export function parseBulkClearItems(value: unknown): BulkClearItem[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > BULK_CLEAR_BATCH_SIZE) {
    throw new Error("Invalid bulk clearance batch");
  }
  const seen = new Set<string>();
  return value.map((item: unknown) => {
    if (!item || typeof item !== "object" || !("id" in item) || !("version" in item) ||
        typeof item.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(item.id) ||
        typeof item.version !== "number" || !Number.isSafeInteger(item.version) ||
        item.version < 0 || item.version > 2147483647 || seen.has(item.id)) {
      throw new Error("Invalid or duplicate submission ID/version");
    }
    seen.add(item.id);
    return { id: item.id, version: item.version };
  });
}

export function splitBulkClearBatches<T>(items: readonly T[]): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += BULK_CLEAR_BATCH_SIZE) {
    batches.push(items.slice(index, index + BULK_CLEAR_BATCH_SIZE));
  }
  return batches;
}

// Bound writes on the server and isolate per-record failures.
export async function settleBulkClearWrites<T, R>(
  items: readonly T[], action: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = [];
  for (let index = 0; index < items.length; index += BULK_CLEAR_WRITE_CONCURRENCY) {
    const group = items.slice(index, index + BULK_CLEAR_WRITE_CONCURRENCY);
    results.push(...await Promise.allSettled(group.map(async (item) => action(item))));
  }
  return results;
}
