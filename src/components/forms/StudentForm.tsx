"use client";

import React, { useState, useEffect } from "react";
import { StudentFormData, Level, ResearchType } from "@/types";
import { MultiFileUpload } from "./MultiFileUpload";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { getDocumentInstructionsForLevel } from "@/constants/documentInstructions";
import {
  MAX_SUBMISSION_FILES,
  SUBMISSION_UPLOAD_LIMIT_LABEL,
  exceedsSubmissionUploadLimit,
} from "@/lib/uploads/constants";
import { isNotApplicableResearchType } from "@/utils/researchType";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface StudentFormProps {
  onSubmit: (formData: StudentFormData) => void;
  isSubmitting: boolean;
  submissionStage: string;
  submissionError: string;
  fixedLevel: Level;
  lockLevel?: boolean;
  fixedResearchType?: ResearchType;
  hideResearchType?: boolean;
  hideAcademicInformation?: boolean;
}

function getTotalFileSize(files: File[]) {
  return files.reduce((total, file) => total + file.size, 0);
}

const uploadLimitError = `Select up to ${MAX_SUBMISSION_FILES} non-empty files, with a combined size of ${SUBMISSION_UPLOAD_LIMIT_LABEL} or less.`;

export function StudentForm({
  onSubmit,
  isSubmitting,
  submissionStage,
  submissionError,
  fixedLevel,
  lockLevel = false,
  fixedResearchType,
  hideResearchType = false,
  hideAcademicInformation = false,
}: StudentFormProps) {
  const [formData, setFormData] = useState<StudentFormData>({
    level: fixedLevel,
    name: "",
    email: "",
    studentId: "",
    adviser: "",
    course: "",
    graduationMonth: "",
    graduationYear: "",
    researchTitle: "",
    researchType: fixedResearchType ?? "Thesis",
    groupMembers: [{ name: "", studentID: "" }],
    uploadedFiles: [],
  });

  const [uploadError, setUploadError] = useState("");

  useEffect(() => {
    setFormData((prev) => ({
      ...prev,
      level: fixedLevel,
    }));
  }, [fixedLevel]);

  useEffect(() => {
    if (!fixedResearchType) return;

    setFormData((prev) => ({
      ...prev,
      researchType: fixedResearchType,
    }));
  }, [fixedResearchType]);

  // Clear research-related fields when switching to Not Applicable.
  useEffect(() => {
    if (isNotApplicableResearchType(formData.researchType)) {
      setFormData(prev => ({
        ...prev,
        adviser: "",
        researchTitle: "",
        groupMembers: [{ name: "", studentID: "" }],
      }));
    }
  }, [formData.researchType]);

  const handleInputChange = (
    field: keyof StudentFormData,
    value: string | Level | ResearchType
  ) => {
    if (field === "level" && lockLevel) {
      return;
    }
    if (field === "researchType" && fixedResearchType) {
      return;
    }

    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleGroupMemberChange = (
    index: number,
    field: "name" | "studentID",
    value: string
  ) => {
    const updatedMembers = [...formData.groupMembers];
    updatedMembers[index] = { ...updatedMembers[index], [field]: value };
    setFormData((prev) => ({ ...prev, groupMembers: updatedMembers }));
  };

  const addGroupMember = () => {
    const nextIndex = formData.groupMembers.length;
    setFormData((prev) => ({
      ...prev,
      groupMembers: [...prev.groupMembers, { name: "", studentID: "" }],
    }));
    requestAnimationFrame(() => document.getElementById(`member-name-${nextIndex}`)?.focus());
  };

  const removeGroupMember = (index: number) => {
    if (formData.groupMembers.length > 1) {
      const updatedMembers = formData.groupMembers.filter(
        (_, i) => i !== index
      );
      setFormData((prev) => ({ ...prev, groupMembers: updatedMembers }));
    }
  };

  const handleFilesChange = (files: File[]) => {
    if (files.length > MAX_SUBMISSION_FILES || files.some((file) => file.size === 0) ||
        exceedsSubmissionUploadLimit(getTotalFileSize(files))) {
      setUploadError(uploadLimitError);
      return;
    }

    setFormData((prev) => ({
      ...prev,
      uploadedFiles: files,
    }));

    setUploadError("");
  };

  const validateForm = (): boolean => {
    if (exceedsSubmissionUploadLimit(getTotalFileSize(formData.uploadedFiles))) {
      setUploadError(uploadLimitError);
      return false;
    }

    if (
      formData.researchType !== "Capstone" &&
      !isNotApplicableResearchType(formData.researchType) &&
      formData.uploadedFiles.length === 0
    ) {
      setUploadError("Please upload at least one file.");
      return false;
    }
    setUploadError("");
    return true;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      document.getElementById("upload-browse")?.focus();
      return;
    }

    onSubmit(formData);
  };

  const isNotApplicable = isNotApplicableResearchType(formData.researchType);
  const isCapstone = formData.researchType === "Capstone";
  const hasOptionalOnlyPhotoRequirement = isCapstone || isNotApplicable;
  const levelDocumentInstructions = getDocumentInstructionsForLevel(formData.level);
  const documentInstructions = hasOptionalOnlyPhotoRequirement
    ? levelDocumentInstructions.filter(
        (instruction) => instruction.id === "photo-2x2"
      )
    : levelDocumentInstructions;

  useEffect(() => {
    if (hasOptionalOnlyPhotoRequirement) {
      setUploadError("");
    }
  }, [hasOptionalOnlyPhotoRequirement]);

  return (
    <div className="portal-surface p-4 sm:p-7">
          <form onSubmit={handleSubmit} aria-busy={isSubmitting}>
            <fieldset disabled={isSubmitting} className="min-w-0 space-y-6 sm:space-y-8">
            {/* Level and Research Type Selection */}
            {!hideAcademicInformation && (
              <div className="border-b border-gray-200 pb-6">
                <h2 className="text-lg font-semibold tracking-tight text-foreground mb-4">
                  Academic Information
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <Label
                      htmlFor="level"
                      className="text-sm font-medium text-gray-700 mb-1 block"
                    >
                      Academic Level *
                    </Label>
                    <Select
                      value={formData.level}
                      onValueChange={(value: Level) =>
                        handleInputChange("level", value)
                      }
                      disabled={lockLevel}
                    >
                      <SelectTrigger id="level" className="w-full">
                        <SelectValue placeholder="Choose level" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="undergrad">Undergraduate</SelectItem>
                        <SelectItem value="grad">Graduate</SelectItem>
                      </SelectContent>
                    </Select>
                    {lockLevel && (
                      <p className="text-xs text-gray-500 mt-2">
                        Academic level is fixed for this page.
                      </p>
                    )}
                  </div>

                  {!hideResearchType && (
                    <div>
                      <label
                        htmlFor="researchType"
                        className="block text-sm font-medium text-gray-700 mb-2"
                      >
                        Research Type *
                      </label>
                      <select
                        id="researchType"
                        required
                        value={formData.researchType}
                        onChange={(e) =>
                          handleInputChange(
                            "researchType",
                            e.target.value as ResearchType
                          )
                        }
                        className="field-control"
                      >
                        <option value="Capstone">Capstone</option>
                        <option value="Thesis">Thesis</option>
                        <option value="Dissertation">Dissertation</option>
                        <option value="Not Applicable">Not Applicable</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Student and research details */}
            <div className="space-y-4">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                Student and research details
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                <div>
                  <label
                    htmlFor="name"
                    className="block text-sm font-medium text-gray-700 mb-2"
                  >
                    {formData.level === "undergrad"
                      ? "Leader full name *"
                      : "Full name *"}
                  </label>
                  <input
                    id="name" maxLength={160} autoComplete="name"
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => handleInputChange("name", e.target.value)}
                    className="field-control"
                    placeholder="e.g. Maria A. Santos" aria-describedby="name-format"
                  />
                  <p id="name-format" className="mt-1 text-xs text-muted-foreground">First name, middle initial, last name</p>
                </div>

                <div>
                  <label
                    htmlFor="email"
                    className="block text-sm font-medium text-gray-700 mb-2"
                  >
                    Email Address *
                  </label>
                  <input
                    id="email" maxLength={254} autoComplete="email"
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => handleInputChange("email", e.target.value)}
                    className="field-control"
                    placeholder="your.email@example.com"
                  />
                </div>

                <div>
                  <label
                    htmlFor="studentId"
                    className="block text-sm font-medium text-gray-700 mb-2"
                  >
                    Student ID *
                  </label>
                  <input
                    id="studentId" maxLength={64}
                    type="text"
                    required
                    value={formData.studentId}
                    onChange={(e) =>
                      handleInputChange("studentId", e.target.value)
                    }
                    className="field-control"
                    placeholder="Enter your student ID"
                  />
                </div>
                <div>
                  <label
                    htmlFor="course"
                    className="block text-sm font-medium text-gray-700 mb-2"
                  >
                    Course *
                  </label>
                  <input
                    id="course" maxLength={160}
                    type="text"
                    required
                    value={formData.course}
                    onChange={(e) =>
                      handleInputChange("course", e.target.value)
                    }
                    className="field-control"
                    placeholder="e.g., BSIT, BSCS, MIT, etc."
                  />
                </div>
                {!isNotApplicable && (
                  <>
                  
                  <div>
                      <label
                        htmlFor="researchTitle"
                        className="block text-sm font-medium text-gray-700 mb-2"
                      >
                        Research Title *
                      </label>
                      <input
                        id="researchTitle" maxLength={500}
                        type="text"
                        required={!isNotApplicable}
                        value={formData.researchTitle}
                        onChange={(e) =>
                          handleInputChange("researchTitle", e.target.value)
                        }
                        className="field-control"
                        placeholder="Enter your research title"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="adviser"
                        className="block text-sm font-medium text-gray-700 mb-2"
                      >
                        Research Adviser *
                      </label>
                      <input
                        id="adviser" maxLength={160}
                        type="text"
                        required={!isNotApplicable}
                        value={formData.adviser}
                        onChange={(e) =>
                          handleInputChange("adviser", e.target.value)
                        }
                        className="field-control"
                        placeholder="Enter your adviser's name"
                      />
                    </div>

                  </>
                )}

                {/* Graduation Date - Mobile Responsive */}
                <div className="col-span-1 sm:col-span-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="graduationMonth"
                        className="block text-sm font-medium text-gray-700 mb-2"
                      >
                        Graduation Month *
                      </label>
                      <select
                        id="graduationMonth"
                        required
                        value={formData.graduationMonth}
                        onChange={(e) =>
                          handleInputChange("graduationMonth", e.target.value)
                        }
                        className="field-control"
                      >
                        <option value="">Select Month</option>
                        <option value="January">January</option>
                        <option value="February">February</option>
                        <option value="March">March</option>
                        <option value="April">April</option>
                        <option value="May">May</option>
                        <option value="June">June</option>
                        <option value="July">July</option>
                        <option value="August">August</option>
                        <option value="September">September</option>
                        <option value="October">October</option>
                        <option value="November">November</option>
                        <option value="December">December</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="graduationYear"
                        className="block text-sm font-medium text-gray-700 mb-2"
                      >
                        Graduation Year *
                      </label>
                      <select
                        id="graduationYear"
                        required
                        value={formData.graduationYear}
                        onChange={(e) =>
                          handleInputChange("graduationYear", e.target.value)
                        }
                        className="field-control"
                      >
                        <option value="">Select Year</option>
                        {Array.from({ length: 16 }, (_, i) => {
                          const currentYear = new Date().getFullYear();
                          const year = currentYear - 10 + i; // Start from 10 years ago
                          return (
                            <option key={year} value={year}>
                              {year}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Group Members (Undergraduate only and not Not Applicable) */}
            {formData.level === "undergrad" && !isNotApplicable && (
              <div className="space-y-4 border-t border-line pt-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-2 sm:space-y-0">
                  <h2 className="text-lg font-semibold tracking-tight text-foreground">
                    Group members (optional)
                  </h2>
                  <button
                    type="button"
                    onClick={addGroupMember}
                    className="bg-gray-100 hover:bg-gray-200 text-gray-700 px-3 py-2 rounded-md text-sm font-medium transition-colors w-full sm:w-auto"
                  >
                    + Add Member
                  </button>
                </div>

                {formData.groupMembers.map((member, index) => (
                  <div
                    key={index}
                    className="space-y-3 rounded-md bg-background p-3 sm:p-4"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor={`member-name-${index}`} className="mb-2 block text-sm font-medium text-foreground">
                          Member {index + 1} Name
                        </label>
                        <input
                          type="text" id={`member-name-${index}`} maxLength={160}
                          value={member.name}
                          onChange={(e) =>
                            handleGroupMemberChange(index, "name", e.target.value)
                          }
                          className="field-control"
                          placeholder="Enter member name"
                        />
                      </div>
                      <div>
                        <label htmlFor={`member-id-${index}`} className="mb-2 block text-sm font-medium text-foreground">
                          Student ID (optional)
                        </label>
                        <input
                          type="text" id={`member-id-${index}`} maxLength={64}
                          value={member.studentID}
                          onChange={(e) =>
                            handleGroupMemberChange(
                              index,
                              "studentID",
                              e.target.value
                            )
                          }
                          className="field-control"
                          placeholder="Enter student ID"
                        />
                      </div>
                    </div>
                    {formData.groupMembers.length > 1 && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          aria-label={`Remove member ${index + 1}`} onClick={() => removeGroupMember(index)}
                          className="bg-red-100 hover:bg-red-200 text-red-700 px-4 py-2 rounded-md text-sm font-medium transition-colors"
                        >
                          Remove Member
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Document Uploads */}
            <div className="space-y-4 border-t border-line pt-5">
              <h2 id="required-documents" className="text-lg font-semibold tracking-tight text-foreground">Required documents</h2>
              <p className="text-sm text-gray-600">
                {hasOptionalOnlyPhotoRequirement
                  ? "Only the 2x2 photo requirement applies, and it is optional if a graduation picture is already available."
                  : "Upload all applicable files in one submission. Document checks are instruction-based, so include every file relevant to your case."}
              </p>

              {documentInstructions.length > 0 && (
                <div className="rounded-md border border-line bg-background p-4">
                  <ol className="list-decimal space-y-3 pl-5">
                    {documentInstructions.map((instruction) => (
                      <li key={instruction.id} className="text-sm text-gray-800">
                        <p>
                          <span className="font-medium [overflow-wrap:anywhere]">{instruction.title}</span>
                        </p>
                        <p className="text-xs text-gray-600 mt-1">
                          {instruction.description}
                        </p>
                        {(instruction.optional ||
                          instruction.itOnly ||
                          instruction.conditional) && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            {[
                              instruction.optional ? "Optional" : null,
                              instruction.itOnly ? "Information Technology courses only" : null,
                              instruction.conditional ?? null,
                            ]
                              .filter(Boolean)
                              .join(" | ")}
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              <MultiFileUpload
                files={formData.uploadedFiles}
                disabled={isSubmitting}
                onFilesChange={handleFilesChange}
                error={uploadError}
                isRequired={!hasOptionalOnlyPhotoRequirement}
                maxTotalSizeLabel={SUBMISSION_UPLOAD_LIMIT_LABEL ?? undefined}
              />
            </div>

            {submissionError && <p role="alert" className="rounded-md border border-error-border bg-error-surface p-3 text-sm text-error-ink">{submissionError}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <p className="text-sm text-muted-foreground">Save your submission ID after sending.</p>
              <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">Submit clearance request</Button>
            </div>
            </fieldset>
            {isSubmitting && <p role="status" className="mt-4 text-sm font-medium text-primary">{submissionStage}</p>}
          </form>
    </div>
  );
}
