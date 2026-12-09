import type { AdminUser, Student } from "@/types";

export type ApiStudent = Omit<Student, "submittedAt" | "updatedAt" | "exportedAt"> & {
  submittedAt: string;
  updatedAt?: string | null;
  exportedAt?: string | null;
};
export type AdminQueuePage = { rows: Student[]; hasMore: boolean };

export function normalizeStudent(value: ApiStudent): Student {
  return {
    ...value,
    submittedAt: new Date(value.submittedAt),
    updatedAt: value.updatedAt ? new Date(value.updatedAt) : undefined,
    exportedAt: value.exportedAt ? new Date(value.exportedAt) : undefined,
  };
}

// The same response contract is used for startup and ordinary pagination.
export function decodeQueueResponse(data: { user: AdminUser; submissions: ApiStudent[]; hasMore: boolean }, maxRows: number) {
  if (!data?.user || typeof data.user.uid !== "string" || typeof data.user.email !== "string" ||
      !Array.isArray(data.submissions) || data.submissions.length > maxRows || typeof data.hasMore !== "boolean") {
    throw new Error("Invalid administrator queue response");
  }
  const rows = data.submissions.map(normalizeStudent);
  if (rows.some((row) => typeof row.id !== "string" || !Number.isFinite(row.submittedAt.getTime()))) {
    throw new Error("Invalid submission row");
  }
  return { user: data.user, page: { rows, hasMore: data.hasMore } };
}
