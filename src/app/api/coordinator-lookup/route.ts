import { requireCoordinator } from "@/lib/api/admin";
import { jsonError, privateJson, readJsonObject, requireSameOrigin } from "@/lib/api/http";
import { mapCoordinatorRow, type SubmissionRow } from "@/lib/submissions/records";
import { readText } from "@/lib/submissions/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type CoordinatorRow = Pick<SubmissionRow, "id" | "name" | "student_id" | "level" | "status" | "submitted_at">;

export async function GET() {
  try {
    return privateJson({ user: await requireCoordinator() });
  } catch (error) {
    return jsonError(error, "coordinator-lookup");
  }
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await requireCoordinator();
    const body = await readJsonObject(request);
    const searchTerm = readText(body.search ?? "", "Search term", 160, false);
    if (searchTerm.length < 2) return privateJson({ submissions: [] });

    const { data, error } = await createSupabaseAdminClient()
      .rpc("search_clearance_submissions", { search_term: searchTerm });
    if (error) throw new Error("Coordinator lookup failed");
    return privateJson({ submissions: (data as CoordinatorRow[]).map(mapCoordinatorRow) });
  } catch (error) {
    return jsonError(error, "coordinator-lookup");
  }
}
