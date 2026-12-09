import { serverTiming } from "@/lib/api/server-timing";
import { requireAdminRead } from "@/lib/api/admin";
import { ApiError, jsonError, privateJson, readJsonObject } from "@/lib/api/http";
import { mapSubmissionRow, type SubmissionRow } from "@/lib/submissions/records";
import { literalContainsPattern, parseQueueBody, queueRange, splitQueuePage } from "@/lib/submissions/queue-query";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const started = performance.now();
  try {
    const user = await requireAdminRead(request);
    const authMs = performance.now() - started;
    const body = await readJsonObject(request);
    let filters: ReturnType<typeof parseQueueBody>;
    try {
      filters = parseQueueBody(body);
    } catch {
      throw new ApiError(400, "Invalid queue filter or page. Search text must not contain an asterisk.");
    }
    const supabase = createSupabaseAdminClient();
    let query = supabase.from("submissions").select("*");
    if (filters.status !== "all") query = query.eq("status", filters.status);
    if (filters.researchType === "Not Applicable") {
      query = query.in("research_type", ["Not Applicable", "Non-Thesis"]);
    } else if (filters.researchType !== "all") {
      query = query.eq("research_type", filters.researchType);
    }
    if (filters.search) query = query.ilike(filters.field, literalContainsPattern(filters.search));
    if (filters.sort === "name") query = query.order("name", { ascending: true });
    const ascending = filters.sort === "oldest";
    const { from, to } = queueRange(filters.page);
    const dbStarted = performance.now();
    const { data, error } = await query.order("submitted_at", { ascending })
      .order("id", { ascending }).range(from, to).abortSignal(request.signal);
    const dbMs = performance.now() - dbStarted;
    if (error) throw new Error("Queue query failed");
    const result = splitQueuePage((data ?? []) as SubmissionRow[], filters.page);
    const response = privateJson({ user, submissions: result.rows.map(mapSubmissionRow), hasMore: result.hasMore });
    response.headers.set("Server-Timing", serverTiming(authMs, dbMs, performance.now() - started));
    return response;
  } catch (error) {
    return jsonError(error, "admin-queue-page");
  }
}
