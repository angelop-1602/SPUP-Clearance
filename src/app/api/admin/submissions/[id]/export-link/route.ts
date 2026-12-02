import { requireAdmin } from "@/lib/api/admin";
import { ApiError, jsonError, privateJson, readJsonObject } from "@/lib/api/http";
import { mapSubmissionRow, type SubmissionRow } from "@/lib/submissions/records";
import { readExportLink } from "@/lib/submissions/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ id: string }> };

async function updateLink(id: string, link: string | null) {
  const { data, error } = await createSupabaseAdminClient().from("submissions")
    .update({ export_link: link }).eq("id", id).select("*").maybeSingle();
  if (error) throw new Error("Export link update failed");
  if (!data) throw new ApiError(404, "Submission not found");
  return privateJson({ submission: mapSubmissionRow(data as SubmissionRow) });
}

export async function PUT(request: Request, { params }: RouteContext) {
  try {
    await requireAdmin(request);
    const { id } = await params;
    const { exportLink } = await readJsonObject(request);
    return await updateLink(id, readExportLink(exportLink));
  } catch (error) {
    return jsonError(error, "admin-export-link");
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    await requireAdmin(request);
    return await updateLink((await params).id, null);
  } catch (error) {
    return jsonError(error, "admin-export-link");
  }
}
