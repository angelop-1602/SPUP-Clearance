import { ApiError, jsonError, privateJson, readJsonObject } from "@/lib/api/http";
import { requireAdmin } from "@/lib/api/admin";
import { mapSubmissionRow, type SubmissionRow } from "@/lib/submissions/records";
import { readGraduationMonth, readGraduationYear } from "@/lib/submissions/intent";
import { readEmail, readLevel, readMembers, readResearchType, readText } from "@/lib/submissions/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { processArchiveCleanup } from "@/lib/uploads/cleanup";
import { isNotApplicableResearchType } from "@/utils/researchType";
import { getUndergradClearanceState } from "@/utils/undergradClearance";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    await requireAdmin(request);
    const { id } = await params;
    const updates = await readJsonObject(request);
    if (typeof updates.version !== "number" || !Number.isSafeInteger(updates.version)) {
      throw new ApiError(400, "A submission version is required");
    }

    const supabase = createSupabaseAdminClient();
    const current = await supabase.from("submissions").select("*").eq("id", id).maybeSingle();
    if (current.error) throw new Error("Submission lookup failed");
    if (!current.data) throw new ApiError(404, "Submission not found");

    const row = current.data as SubmissionRow;
    const existing = mapSubmissionRow(row);
    if (row.version !== updates.version) {
      throw new ApiError(409, "This submission changed. Close the editor and reopen it before saving.");
    }

    const level = updates.level === undefined ? existing.level : readLevel(updates.level);
    const researchType = updates.researchType === undefined ? existing.researchType : readResearchType(updates.researchType);
    const applicable = !isNotApplicableResearchType(researchType);
    const groupMembers = level !== "undergrad" ? [] : updates.groupMembers === undefined
      ? existing.groupMembers ?? []
      : readMembers(updates.groupMembers).map((member) => {
        const previous = existing.groupMembers?.find((old) =>
          member.studentID ? old.studentID === member.studentID : old.name === member.name
        );
        return { ...member, isCleared: previous ? previous.isCleared ?? (existing.status === "Cleared") : false };
      });

    const patch = {
      level,
      research_type: researchType,
      group_members: groupMembers,
      leader_cleared: level === "undergrad" ? existing.leaderCleared ?? (existing.status === "Cleared") : null,
      status: level === "undergrad" ? getUndergradClearanceState({ ...existing, level, groupMembers }).status : existing.status,
      ...(updates.name !== undefined && { name: readText(updates.name, "Student name", 160) }),
      ...(updates.email !== undefined && { email: readEmail(updates.email) }),
      ...(updates.studentId !== undefined && { student_id: readText(updates.studentId, "Student ID", 64) }),
      ...(updates.course !== undefined && { course: readText(updates.course, "Course", 160) }),
      ...(updates.graduationMonth !== undefined && { graduation_month: readGraduationMonth(updates.graduationMonth) }),
      ...(updates.graduationYear !== undefined && { graduation_year: readGraduationYear(updates.graduationYear) }),
      ...(updates.researchTitle !== undefined && { research_title: readText(updates.researchTitle, "Research title", 500, applicable) }),
      ...(updates.adviser !== undefined && { adviser: readText(updates.adviser, "Adviser", 160, applicable) }),
    };

    const { data, error } = await supabase.from("submissions").update(patch)
      .eq("id", id).eq("version", row.version).select("*").maybeSingle();
    if (error) throw new Error("Submission update failed");
    if (!data) throw new ApiError(409, "This submission changed. Close the editor and reopen it before saving.");
    return privateJson({ submission: mapSubmissionRow(data as SubmissionRow) });
  } catch (error) {
    return jsonError(error, "admin-edit-or-delete");
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    await requireAdmin(request);
    const { id } = await params;
    const match = /^"(\d{1,10})"$/.exec(request.headers.get("if-match") ?? "");
    if (!match || Number(match[1]) > 2147483647) {
      throw new ApiError(428, "Refresh the submission before deleting it.");
    }

    const supabase = createSupabaseAdminClient();
    const { data: deleted, error } = await supabase.from("submissions").delete()
      .eq("id", id).eq("version", Number(match[1])).select("id").maybeSingle();
    if (error) throw new Error("Submission deletion failed");
    if (!deleted) {
      const exists = await supabase.from("submissions").select("id").eq("id", id).maybeSingle();
      if (exists.error) throw new Error("Submission lookup failed");
      if (exists.data) throw new ApiError(409, "This submission changed. Review it before deleting.");
    }
    const storageCleanupPending = !(await processArchiveCleanup(id));
    return privateJson({ ok: true, storageCleanupPending });
  } catch (error) {
    return jsonError(error, "admin-edit-or-delete");
  }
}
