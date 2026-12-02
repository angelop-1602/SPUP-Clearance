import { ApiError } from "@/lib/api/http";
import { MAX_FILE_NAME_LENGTH, MAX_SUBMISSION_FILES } from "@/lib/uploads/constants";
import type { GroupMember, Level, ResearchType } from "@/types";

export function asObject(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(400, "Expected an object");
  }
  return value as Record<string, unknown>;
}

export function readText(value: unknown, label: string, max: number, required = true) {
  if (value === undefined && !required) return "";
  if (typeof value !== "string" || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new ApiError(400, `Invalid ${label}`);
  }
  const trimmed = value.trim();
  if (!trimmed && required) throw new ApiError(400, `${label} is required`);
  return trimmed;
}

export function readLevel(value: unknown): Level {
  if (value === "grad" || value === "undergrad") return value;
  throw new ApiError(400, "Invalid academic level");
}

export function readResearchType(value: unknown): ResearchType {
  switch (value) {
    case "Capstone":
    case "Thesis":
    case "Dissertation":
    case "Not Applicable":
      return value;
    case "Non-Thesis":
      return "Not Applicable";
    default:
      throw new ApiError(400, "Invalid research type");
  }
}

export function readEmail(value: unknown) {
  const email = readText(value, "Email", 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, "Invalid email address");
  return email;
}

export function readMembers(value: unknown): GroupMember[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 40) throw new ApiError(400, "Invalid group members");

  return value.flatMap((input) => {
    const member = asObject(input);
    const name = readText(member.name, "Group member name", 160, false);
    const studentID = readText(member.studentID, "Group member ID", 64, false);
    if (!name && !studentID) return [];
    return [{ name, studentID }];
  });
}

export function readFileList(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > MAX_SUBMISSION_FILES) {
    throw new ApiError(400, `Select up to ${MAX_SUBMISSION_FILES} files`);
  }
  const names = value.map((entry) => readText(entry, "File name", MAX_FILE_NAME_LENGTH));
  if (names.some((name) => /[\\/]/.test(name) || name === "." || name === "..") ||
    new Set(names.map((name) => name.toLowerCase())).size !== names.length) {
    throw new ApiError(400, "Invalid or duplicate archive entries");
  }
  return names;
}

export function readExportLink(value: unknown) {
  const raw = readText(value, "Export link", 2048);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ApiError(400, "A valid HTTP or HTTPS export link is required");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new ApiError(400, "A valid HTTP or HTTPS export link is required");
  }
  return url.href;
}
