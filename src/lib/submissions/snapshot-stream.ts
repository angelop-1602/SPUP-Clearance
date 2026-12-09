// NDJSON snapshot protocol: a sequence of rows frames followed by exactly one
// done frame. A partial or failed stream must never become the working dataset.
export type SnapshotProgress<T> = { rows: T[]; loaded: number };

export const SNAPSHOT_PREVIEW_SIZE = 10;
export const SNAPSHOT_INITIAL_BATCH_SIZE = 50;

export async function readSubmissionSnapshot<T extends { id: string }>(
  response: Response,
  onProgress?: (progress: SnapshotProgress<T>) => void,
): Promise<T[]> {
  if (!response.ok || !response.body ||
      !response.headers.get("content-type")?.includes("application/x-ndjson")) {
    throw new Error("Submission snapshot stream unavailable");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const rows: T[] = [];
  const seen = new Set<string>();
  let pending = "";
  let complete = false;
  let eof = false;

  const consume = (line: string) => {
    if (!line.trim()) return;
    if (complete) throw new Error("Unexpected data after snapshot completion");
    const frame: unknown = JSON.parse(line);
    if (!frame || typeof frame !== "object" || !("type" in frame)) {
      throw new Error("Invalid submission snapshot frame");
    }
    if (frame.type === "done") {
      if (!("count" in frame) || frame.count !== rows.length) {
        throw new Error("Incomplete submission snapshot");
      }
      complete = true;
      return;
    }
    if (frame.type !== "rows" || !("rows" in frame) || !Array.isArray(frame.rows)) {
      throw new Error("Submission snapshot failed");
    }
    for (const value of frame.rows as unknown[]) {
      if (!value || typeof value !== "object" || !("id" in value) ||
          typeof value.id !== "string" || !value.id || seen.has(value.id)) {
        throw new Error("Invalid or duplicate submission in snapshot");
      }
      seen.add(value.id);
      rows.push(value as T);
    }
    if (rows.length) onProgress?.({ rows: rows.slice(0, SNAPSHOT_PREVIEW_SIZE), loaded: rows.length });
  };

  try {
    while (true) {
      const result = await reader.read();
      if (result.done) {
        eof = true;
        pending += decoder.decode();
        if (pending.trim()) consume(pending);
        break;
      }
      pending += decoder.decode(result.value, { stream: true });
      let newline = pending.indexOf("\n");
      while (newline !== -1) {
        consume(pending.slice(0, newline));
        pending = pending.slice(newline + 1);
        newline = pending.indexOf("\n");
      }
    }
    if (!complete) throw new Error("Submission snapshot ended before completion");
    return rows;
  } finally {
    if (!eof) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
