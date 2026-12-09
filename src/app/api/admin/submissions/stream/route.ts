import { requireAdmin } from "@/lib/api/admin";
import { jsonError } from "@/lib/api/http";
import { mapSubmissionRow } from "@/lib/submissions/records";
import { SNAPSHOT_INITIAL_BATCH_SIZE } from "@/lib/submissions/snapshot-stream";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { fetchSnapshotPage, type SnapshotCursor } from "@/lib/submissions/snapshot-page";

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const supabase = createSupabaseAdminClient();
    const encoder = new TextEncoder();
    const abort = new AbortController();
    const signal = AbortSignal.any([request.signal, abort.signal]);
    let cursor: SnapshotCursor | undefined;
    let count = 0;
    let cancelled = false;
    const encode = (value: object) => encoder.encode(JSON.stringify(value) + "\n");

    const stream = new ReadableStream<Uint8Array>({
      async pull(controller: ReadableStreamDefaultController<Uint8Array>) {
        try {
          const page = await fetchSnapshotPage(supabase, signal, cursor, SNAPSHOT_INITIAL_BATCH_SIZE);
          if (cancelled) return;
          if (page.rows.length) {
            cursor = page.next;
            count += page.rows.length;
            controller.enqueue(encode({ type: "rows", rows: page.rows.map(mapSubmissionRow) }));
          }
          if (page.done) {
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
