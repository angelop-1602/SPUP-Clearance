import { jsonError, privateJson } from "@/lib/api/http";
import { limitPublicRequest } from "@/lib/api/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { validateDocumentId } from "@/utils/documentId";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!validateDocumentId(id)) return privateJson({ submission: null });

    await limitPublicRequest(request, "tracking", 30, 600);
    const { data, error } = await createSupabaseAdminClient()
      .from("submissions")
      .select("id,status,submitted_at")
      .eq("id", id)
      .maybeSingle();

    if (error) throw new Error("Could not look up submission status");
    return privateJson({ submission: data && {
      id: data.id,
      status: data.status,
      submittedAt: data.submitted_at,
    } });
  } catch (error) {
    return jsonError(error, "public-tracking");
  }
}
