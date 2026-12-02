import { ApiError } from "@/lib/api/http";
import { asObject, readEmail, readFileList, readLevel, readMembers, readResearchType, readText } from "@/lib/submissions/validation";
import { isNotApplicableResearchType } from "@/utils/researchType";

const MONTHS = new Set([
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]);

export function readGraduationMonth(value: unknown) {
  const month = readText(value, "Graduation month", 20);
  if (!MONTHS.has(month)) throw new ApiError(400, "Invalid graduation month");
  return month;
}

export function readGraduationYear(value: unknown) {
  const year = readText(value, "Graduation year", 4);
  if (!/^\d{4}$/.test(year)) throw new ApiError(400, "Invalid graduation year");
  return year;
}

export function readSubmissionIntent(value: unknown, files: unknown) {
  const payload = asObject(value);
  const level = readLevel(payload.level);
  const researchType = readResearchType(payload.researchType);
  if (level === "undergrad" && researchType !== "Thesis") {
    throw new ApiError(400, "Undergraduate submissions use the Thesis clearance form");
  }
  const isApplicable = !isNotApplicableResearchType(researchType);
  const fileList = readFileList(files);

  if (isApplicable && researchType !== "Capstone" && fileList.length === 0) {
    throw new ApiError(400, "At least one file is required");
  }

  return {
    level,
    name: readText(payload.name, "Student name", 160),
    email: readEmail(payload.email),
    student_id: readText(payload.studentId, "Student ID", 64),
    adviser: readText(payload.adviser, "Adviser", 160, isApplicable),
    course: readText(payload.course, "Course", 160),
    graduation_month: readGraduationMonth(payload.graduationMonth),
    graduation_year: readGraduationYear(payload.graduationYear),
    research_title: readText(payload.researchTitle, "Research title", 500, isApplicable),
    research_type: researchType,
    group_members: level === "undergrad" ? readMembers(payload.groupMembers) : [],
    file_list: fileList,
  };
}
