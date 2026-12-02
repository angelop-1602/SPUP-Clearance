export interface Student {
  id: string; // SPUP_Clearance_2025_XYZ123
  level: "undergrad" | "grad";
  name: string;
  email: string;
  studentId: string;
  adviser: string;
  course: string;
  graduationMonth: string;
  graduationYear: string;
  researchTitle: string;
  researchType:
    | "Capstone"
    | "Thesis"
    | "Dissertation"
    | "Not Applicable"
    | "Non-Thesis";
  groupMembers?: GroupMember[];
  fileList?: string[];
  zipPath?: string; // Private storage path for the submitted ZIP
  version: number;
  status: "Submitted" | "Cleared";
  submittedAt: Date;
  updatedAt?: Date;
  isExported?: boolean; // Flag to indicate if files have been exported and removed from storage
  exportedAt?: Date; // When the files were exported
  exportLink?: string; // Optional custom link provided after export
  leaderCleared?: boolean;
}

export interface GroupMember {
  name: string;
  studentID: string;
  isCleared?: boolean;
}

export type Level = 'undergrad' | 'grad';
export type ResearchType =
  | 'Capstone'
  | 'Thesis'
  | 'Dissertation'
  | 'Not Applicable'
  | 'Non-Thesis';

export interface StudentFormData {
  level: Level;
  name: string;
  email: string;
  studentId: string;
  adviser: string;
  course: string;
  graduationMonth: string;
  graduationYear: string;
  researchTitle: string;
  researchType: ResearchType;
  groupMembers: GroupMember[];
  uploadedFiles: File[];
}

export interface AdminUser {
  email: string;
  uid: string;
}

export type TrackingSubmission = Pick<Student, "id" | "status" | "submittedAt">;

export interface CoordinatorSubmission {
  id: string;
  name: string;
  studentId: string;
  level: Level;
  status: "Submitted" | "Cleared";
  submittedAt: Date;
}

export interface FilterOptions {
  researchType?:
    | "Capstone"
    | "Thesis"
    | "Dissertation"
    | "Not Applicable"
    | "Non-Thesis"
    | "all";
  searchTerm?: string;
}
