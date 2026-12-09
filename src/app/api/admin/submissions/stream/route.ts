import { requireAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/api/http";
import { mapSubmissionRow, type SubmissionRow } from "@/lib/submissions/records";
import { SNAPSHOT_INITIAL_BATCH_SIZE } from "@/lib/submissions/snapshot-stream";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const PAGE_SIZE = 500; // Existing list_clearance_submissions RPC limit.

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const supabase = createSupabaseAdminClient();
    const encoder = new TextEncoder();
    const abort = new AbortController();
    const signal = AbortSignal.any([request.signal, abort.signal]);
    let cursor: SubmissionRow | undefined;
    let count = 0;
    let cancelled = false;
    const encode = (value: object) => encoder.encode(JSON.stringify(value) + "\n");

    const stream = new ReadableStream<Uint8Array>({
      async pull(controller: ReadableStreamDefaultController<Uint8Array>) {
        try {
          const first = cursor === undefined;
          const result = cursor
            ? await supabase.rpc("list_clearance_submissions", {
              before_time: cursor.submitted_at, before_id: cursor.id,
            }).abortSignal(signal)
            : await supabase.from("submissions").select("*")
              .order("submitted_at", { ascending: false })
              .order("id", { ascending: false })
              .limit(SNAPSHOT_INITIAL_BATCH_SIZE).abortSignal(signal);
          if (cancelled) return;
          if (result.error) throw new Error("Submission snapshot query failed");
          const page = (result.data ?? []) as SubmissionRow[];
          const limit = first ? SNAPSHOT_INITIAL_BATCH_SIZE : PAGE_SIZE;
          if (page.length > limit) throw new Error("Unexpected snapshot page size");
          if (page.length) {
            const next = page[page.length - 1];
            if (cursor && next.id === cursor.id && next.submitted_at === cursor.submitted_at) {
              throw new Error("Submission snapshot cursor did not advance");
            }
            cursor = next; // Keep the exact database timestamp, not a JS Date.
            count += page.length;
            controller.enqueue(encode({ type: "rows", rows: page.map(mapSubmissionRow) }));
          }
          if (page.length < limit) {
            controller.enqueue(encode({ type: "done", count }));
            controller.close();
          }
        } catch (error) {
          if (cancelled) return;
          // Do not log student data, storage paths, or upstream credentials.
          console.error("Submission snapshot interrupted", { errorType: error instanceof Error ? error.name : typeof error });
          controller.enqueue(encode({ type: "error" }));
          controller.close();
        }
      },
      cancel() {
        cancelled = true;
        abort.abort();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "private, no-store, no-transform",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return jsonError(error, "admin-snapshot-stream");
  }
}
