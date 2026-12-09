export const QUEUE_PAGE_SIZE = 10;
export const MAX_QUEUE_PAGE = 10000;
export const QUEUE_SEARCH_FIELDS = ["name", "student_id", "email", "research_title"] as const;
export const QUEUE_STATUSES = ["all", "Submitted", "Cleared"] as const;
export const QUEUE_RESEARCH_TYPES = ["all", "Capstone", "Thesis", "Dissertation", "Not Applicable"] as const;
export const QUEUE_SORTS = ["newest", "oldest", "name"] as const;

export type QueueFilters = {
  search: string;
  field: typeof QUEUE_SEARCH_FIELDS[number];
  status: typeof QUEUE_STATUSES[number];
  researchType: typeof QUEUE_RESEARCH_TYPES[number];
  sort: typeof QUEUE_SORTS[number];
};

export const DEFAULT_QUEUE_FILTERS: QueueFilters = {
  search: "", field: "name", status: "all", researchType: "all", sort: "newest",
};

function oneOf<T extends string>(value: string, options: readonly T[]): T {
  const matched = options.find((option) => option === value);
  if (matched === undefined) throw new Error("Invalid queue filter");
  return matched;
}

export function parseQueueQuery(params: URLSearchParams): QueueFilters & { page: number } {
  const rawPage = params.get("page") ?? "1";
  if (!/^\d{1,5}$/.test(rawPage)) throw new Error("Invalid page");
  const page = Number(rawPage);
  if (page < 1 || page > MAX_QUEUE_PAGE) throw new Error("Page is out of range");
  const search = (params.get("search") ?? "").trim();
  // PostgREST also treats * as a LIKE wildcard; reject it rather than silently broaden search.
  if (search.length > 160 || /[\u0000-\u001f\u007f*]/.test(search)) throw new Error("Invalid search text");
  return {
    page, search,
    field: oneOf(params.get("field") ?? "name", QUEUE_SEARCH_FIELDS),
    status: oneOf(params.get("status") ?? "all", QUEUE_STATUSES),
    researchType: oneOf(params.get("researchType") ?? "all", QUEUE_RESEARCH_TYPES),
    sort: oneOf(params.get("sort") ?? "newest", QUEUE_SORTS),
  };
}

export function parseQueueBody(body: Record<string, unknown>) {
  const params = new URLSearchParams();
  for (const key of ["page", "search", "field", "status", "researchType", "sort"]) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== "string") throw new Error("Invalid queue filter type");
    params.set(key, value);
  }
  return parseQueueQuery(params);
}

export function literalContainsPattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}

export function queueRange(page: number) {
  const from = (page - 1) * QUEUE_PAGE_SIZE;
  // Fetch one extra row to determine whether a next page exists without COUNT(*).
  return { from, to: from + QUEUE_PAGE_SIZE };
}

export function splitQueuePage<T>(rows: T[], page: number) {
  return { rows: rows.slice(0, QUEUE_PAGE_SIZE), hasMore: rows.length > QUEUE_PAGE_SIZE && page < MAX_QUEUE_PAGE };
}
