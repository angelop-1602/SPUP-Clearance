// A bounded batch fits the existing 32 KiB JSON request limit and PostgREST URLs.
export const MAX_CHANGED_SUBMISSIONS = 40;

export function isSyncSubmissionId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

export function changedSubmissionIds(payload: { new: unknown; old: unknown }): string[] | null {
  const ids = new Set<string>();
  for (const record of [payload.new, payload.old]) {
    if (!record || typeof record !== "object" || !("id" in record)) continue;
    if (!isSyncSubmissionId(record.id)) return null;
    ids.add(record.id);
  }
  return ids.size ? [...ids] : null;
}

export function mergeSubmissionChanges<T extends { id: string; submittedAt: Date }>(
  previous: T[], requestedIds: readonly string[], returnedRows: T[],
): T[] {
  const requested = new Set(requestedIds);
  // A requested ID missing from the authorized response was deleted.
  const next = previous.filter((row) => !requested.has(row.id));
  const seen = new Set(next.map((row) => row.id));
  for (const row of returnedRows) {
    if (!requested.has(row.id) || seen.has(row.id)) continue;
    next.push(row);
    seen.add(row.id);
  }
  return next.sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime() ||
    (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}
