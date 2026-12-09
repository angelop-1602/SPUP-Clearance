// Tab-scoped, short-lived preview only. Never store full records, search terms,
// archive paths, or credentials. The server remains authoritative for actions.
export const QUEUE_PREVIEW_STORAGE_KEY = "clearance:admin-queue-preview:v1";
export const QUEUE_PREVIEW_TTL_MS = 120_000;
export const QUEUE_PREVIEW_MAX_PAGES = 12;
const MAX_ROWS = 10;
const MAX_STORAGE_CHARS = 128_000;

type PreviewStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type QueuePreviewRow = {
  id: string;
  name: string;
  studentId: string;
  researchType: string;
  status: "Submitted" | "Cleared";
  submittedAt: Date;
};
export type QueuePreviewPage = { rows: QueuePreviewRow[]; hasMore: boolean };
type SavedRow = Omit<QueuePreviewRow, "submittedAt"> & { submittedAt: string };
type SavedPage = { savedAt: number; rows: SavedRow[]; hasMore: boolean };
type Envelope = { owner: string; pages: Record<string, SavedPage> };

function tabStorage(): PreviewStorage | undefined {
  try { return typeof window === "undefined" ? undefined : window.sessionStorage; }
  catch { return undefined; }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validPageNumber(page: number) {
  return Number.isInteger(page) && page >= 1 && page <= QUEUE_PREVIEW_MAX_PAGES;
}

function decodeRow(value: unknown): QueuePreviewRow | undefined {
  if (!isRecord(value) || typeof value.id !== "string" || !value.id ||
      typeof value.name !== "string" || typeof value.studentId !== "string" ||
      typeof value.researchType !== "string" ||
      (value.status !== "Submitted" && value.status !== "Cleared") ||
      typeof value.submittedAt !== "string") return undefined;
  const submittedAt = new Date(value.submittedAt);
  if (!Number.isFinite(submittedAt.getTime())) return undefined;
  return { id: value.id, name: value.name, studentId: value.studentId,
    researchType: value.researchType, status: value.status, submittedAt };
}

function decodePage(value: unknown, now: number): SavedPage | undefined {
  if (!isRecord(value) || typeof value.savedAt !== "number" || !Number.isFinite(value.savedAt) ||
      value.savedAt > now || now - value.savedAt >= QUEUE_PREVIEW_TTL_MS ||
      typeof value.hasMore !== "boolean" || !Array.isArray(value.rows) || value.rows.length > MAX_ROWS) return undefined;
  const rows: SavedRow[] = [];
  const seen = new Set<string>();
  for (const raw of value.rows) {
    const row = decodeRow(raw);
    if (!row || seen.has(row.id)) return undefined;
    seen.add(row.id);
    rows.push({ ...row, submittedAt: row.submittedAt.toISOString() });
  }
  return { savedAt: value.savedAt, hasMore: value.hasMore, rows };
}

function readEnvelope(storage: PreviewStorage | undefined, now: number): Envelope | undefined {
  try {
    const raw = storage?.getItem(QUEUE_PREVIEW_STORAGE_KEY);
    if (!raw || raw.length > MAX_STORAGE_CHARS) return undefined;
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || typeof value.owner !== "string" || !isRecord(value.pages)) return undefined;
    const pages: Record<string, SavedPage> = {};
    for (let page = 1; page <= QUEUE_PREVIEW_MAX_PAGES; page++) {
      const entry = decodePage(value.pages[String(page)], now);
      if (entry) pages[String(page)] = entry;
    }
    return { owner: value.owner, pages };
  } catch { return undefined; }
}

function saveEnvelope(storage: PreviewStorage | undefined, value: Envelope) {
  try {
    const raw = JSON.stringify(value);
    if (raw.length <= MAX_STORAGE_CHARS) storage?.setItem(QUEUE_PREVIEW_STORAGE_KEY, raw);
    else storage?.removeItem(QUEUE_PREVIEW_STORAGE_KEY);
  } catch { /* Storage may be blocked or full; network loading still works. */ }
}

export function clearQueueSessionPreview(storage = tabStorage()) {
  try { storage?.removeItem(QUEUE_PREVIEW_STORAGE_KEY); } catch { /* Best effort. */ }
}

export class QueueSessionPreview {
  private readonly owner: string;
  private readonly storage: PreviewStorage | undefined;
  private readonly now: () => number;

  constructor(owner: string, storage = tabStorage(), now = Date.now) {
    this.owner = owner;
    this.storage = storage;
    this.now = now;
  }

  // Call only after successful server-side administrator verification.
  activate() {
    const current = readEnvelope(this.storage, this.now());
    if (current?.owner !== this.owner) clearQueueSessionPreview(this.storage);
    saveEnvelope(this.storage, current?.owner === this.owner ? current : { owner: this.owner, pages: {} });
  }

  read(page: number): QueuePreviewPage | undefined {
    if (!validPageNumber(page)) return undefined;
    const current = readEnvelope(this.storage, this.now());
    const entry = current?.owner === this.owner ? current.pages[String(page)] : undefined;
    if (!entry) return undefined;
    return { hasMore: entry.hasMore, rows: entry.rows.map((row) => ({ ...row, submittedAt: new Date(row.submittedAt) })) };
  }

  write(page: number, value: QueuePreviewPage) {
    if (!validPageNumber(page) || value.rows.length > MAX_ROWS) return;
    const now = this.now();
    const current = readEnvelope(this.storage, now);
    // A late response after logout or a user switch cannot recreate the cache.
    if (current?.owner !== this.owner) return;
    try {
      const rows = value.rows.map(({ id, name, studentId, researchType, status, submittedAt }) =>
        ({ id, name, studentId, researchType, status, submittedAt: submittedAt.toISOString() }));
      const entry = decodePage({ savedAt: now, rows, hasMore: value.hasMore }, now);
      if (!entry) return;
      current.pages[String(page)] = entry;
      saveEnvelope(this.storage, current);
    } catch { /* Invalid dates or unavailable storage never break the queue. */ }
  }

  clearPages() {
    const current = readEnvelope(this.storage, this.now());
    if (current?.owner === this.owner) saveEnvelope(this.storage, { owner: this.owner, pages: {} });
  }
}
