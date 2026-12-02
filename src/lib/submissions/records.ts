import { CoordinatorSubmission, GroupMember, Level, Student } from "@/types";
import { normalizeResearchType } from "@/utils/researchType";

export interface SubmissionRow {
  id: string;
  version: number;
  level: Level;
  name: string;
  email: string;
  student_id: string;
  adviser: string | null;
  course: string;
  graduation_month: string;
  graduation_year: string;
  research_title: string | null;
  research_type: string;
  group_members: GroupMember[] | null;
  file_list: string[] | null;
  zip_path: string | null;
  status: "Submitted" | "Cleared";
  submitted_at: string;
  updated_at: string | null;
  is_exported: boolean | null;
  exported_at: string | null;
  export_link: string | null;
  leader_cleared: boolean | null;
}

function toDate(value: string | null | undefined): Date | undefined {
  if (!value) return undefined;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function mapSubmissionRow(row: SubmissionRow): Student {
  return {
    id: row.id,
    version: row.version,
    level: row.level,
    name: row.name,
    email: row.email,
    studentId: row.student_id,
    adviser: row.adviser ?? "",
    course: row.course,
    graduationMonth: row.graduation_month,
    graduationYear: row.graduation_year,
    researchTitle: row.research_title ?? "",
    researchType: normalizeResearchType(row.research_type),
    groupMembers: Array.isArray(row.group_members) ? row.group_members : [],
    fileList: row.file_list ?? [],
    zipPath: row.zip_path ?? undefined,
    status: row.status,
    submittedAt: toDate(row.submitted_at) ?? new Date(),
    updatedAt: toDate(row.updated_at),
    isExported: Boolean(row.is_exported),
    exportedAt: toDate(row.exported_at),
    exportLink: row.export_link ?? undefined,
    leaderCleared: row.leader_cleared ?? undefined,
  };
}

export function mapCoordinatorRow(row: Pick<
  SubmissionRow,
  "id" | "name" | "student_id" | "level" | "status" | "submitted_at"
>): CoordinatorSubmission {
  return {
    id: row.id,
    name: row.name,
    studentId: row.student_id,
    level: row.level,
    status: row.status,
    submittedAt: toDate(row.submitted_at) ?? new Date(),
  };
}
