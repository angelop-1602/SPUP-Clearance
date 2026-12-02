"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Student, ResearchType } from '@/types';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { StatusMessage } from '@/components/ui/PortalLayout';
import { ConfirmationDialog } from '@/components/ui/ConfirmationDialog';
import { useConfirmation } from '@/hooks/useConfirmation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { updateSubmissionDetails } from '@/services/submissions';
import { isNotApplicableResearchType, normalizeResearchType } from '@/utils/researchType';
import { toast } from 'sonner';
import { restoreSubmissionFocus } from '@/components/admin/restoreSubmissionFocus';

interface EditSubmissionDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  submission: Student | null;
  onUpdate: (updatedSubmission?: Student) => void;
}

export function EditSubmissionDialog({
  isOpen,
  onOpenChange,
  submission,
  onUpdate
}: EditSubmissionDialogProps) {
  const [formData, setFormData] = useState<Partial<Student>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [saveError, setSaveError] = useState('');
  const initialFormData = useRef('');
  const { confirm, dialogProps } = useConfirmation();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (submission) {
      const fields = {
        name: submission.name,
        email: submission.email,
        studentId: submission.studentId,
        adviser: submission.adviser || '',
        course: submission.course,
        graduationMonth: submission.graduationMonth || '',
        graduationYear: submission.graduationYear || '',
        researchTitle: submission.researchTitle || '',
        researchType: normalizeResearchType(submission.researchType),
        level: submission.level,
        groupMembers: submission.groupMembers || []
      };
      setFormData(fields);
      initialFormData.current = JSON.stringify(fields);
      setSaveError('');
    }
  }, [submission]);

  const handleSave = async () => {
    if (!submission || isLoading) return;

    setIsLoading(true);
    setSaveError('');
    try {
      const changes = Object.fromEntries(Object.entries(formData).filter(([field, value]) => {
        const current = submission[field as keyof Student];
        return JSON.stringify(current) !== JSON.stringify(value);
      }));
      if (Object.keys(changes).length > 0) {
        const updated = await updateSubmissionDetails(submission.id, { ...changes, version: submission.version });
        onUpdate(updated);
        toast.success('Submission updated successfully');
      }
      onOpenChange(false);
    } catch (error) {
      console.error('Error updating submission:', error);
      setSaveError(error instanceof Error ? error.message : 'Could not update submission. Try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleInputChange = (field: string, value: string | ResearchType) => {
    setFormData(prev => ({
      ...prev,
      [field]: value,
      ...(field === 'researchType' && isNotApplicableResearchType(value) && {
        adviser: '',
        researchTitle: '',
        groupMembers: [],
      }),
    }));
  };

  const addGroupMember = () => {
    setFormData(prev => ({
      ...prev,
      groupMembers: [...(prev.groupMembers || []), { name: '', studentID: '' }]
    }));
  };

  const updateGroupMember = (index: number, field: 'name' | 'studentID', value: string) => {
    setFormData(prev => ({
      ...prev,
      groupMembers: prev.groupMembers?.map((member, i) => 
        i === index ? { ...member, [field]: value } : member
      ) || []
    }));
  };

  const removeGroupMember = (index: number) => {
    setFormData(prev => ({
      ...prev,
      groupMembers: prev.groupMembers?.filter((_, i) => i !== index) || []
    }));
  };

  async function requestClose() {
    if (isLoading || dialogProps) return;
    if (JSON.stringify(formData) === initialFormData.current || await confirm({
      title: 'Discard your edits?',
      description: 'Your changes to this submission will be lost.',
      confirmText: 'Discard changes',
      cancelText: 'Keep editing',
      variant: 'destructive',
    })) onOpenChange(false);
  }

  if (!submission) return null;

  return (
    <>
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) void requestClose(); }}>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          heading.current?.focus();
        }}
        onKeyDownCapture={(event) => {
          if (event.key === 'Escape' && event.currentTarget.contains(event.target as Node)) {
            event.preventDefault();
            void requestClose();
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restoreSubmissionFocus(submission.id);
        }}
      >
        <DialogHeader>
          <DialogTitle ref={heading} tabIndex={-1}>Edit Submission</DialogTitle>
          <DialogDescription>
            Make changes to the submission details below.
          </DialogDescription>
        </DialogHeader>

        <form noValidate aria-busy={isLoading} onSubmit={(event) => { event.preventDefault(); void handleSave(); }}>
        <fieldset disabled={isLoading} className="grid min-w-0 gap-5 pb-4">
          {/* Academic Information */}
          <div className="border-b border-gray-200 pb-4">
            <h3 className="text-base font-semibold tracking-tight text-foreground mb-4">Academic Information</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="level">Academic Level *</Label>
                <Select value={formData.level || ''} onValueChange={(value) => handleInputChange('level', value)}>
                  <SelectTrigger id="level">
                    <SelectValue placeholder="Choose level" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="undergrad">Undergraduate</SelectItem>
                    <SelectItem value="grad">Graduate</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="researchType">Research Type *</Label>
                <select
                  id="researchType"
                  required
                  aria-label="Research Type"
                  value={formData.researchType || ''}
                  onChange={(e) => handleInputChange('researchType', e.target.value as ResearchType)}
                  className="field-control"
                >
                  <option value="Capstone">Capstone</option>
                  <option value="Thesis">Thesis</option>
                  <option value="Dissertation">Dissertation</option>
                  <option value="Not Applicable">Not Applicable</option>
                </select>
              </div>
            </div>
          </div>

          {/* Basic Information */}
          <div className="space-y-4">
            <h3 className="text-base font-semibold tracking-tight text-foreground">Basic Information</h3>
            
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="name">
                  {formData.level === 'undergrad' ? 'Leader Name *' : 'Full Name *'}
                </Label>
                <Input
                  id="name"
                  value={formData.name || ''}
                  onChange={(e) => handleInputChange('name', e.target.value)}
                  placeholder={formData.level === 'undergrad' ? 'Enter leader name' : 'Enter full name'}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email Address *</Label>
                <Input
                  id="email"
                  type="email"
                  value={formData.email || ''}
                  onChange={(e) => handleInputChange('email', e.target.value)}
                  placeholder="your.email@example.com"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="studentId">Student ID *</Label>
                <Input
                  id="studentId"
                  value={formData.studentId || ''}
                  onChange={(e) => handleInputChange('studentId', e.target.value)}
                  placeholder="Enter student ID"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="course">Course *</Label>
                <Input
                  id="course"
                  value={formData.course || ''}
                  onChange={(e) => handleInputChange('course', e.target.value)}
                  placeholder="e.g., BSIT, BSCS, MIT, etc."
                />
              </div>
            </div>

            {/* Conditional fields for Thesis/Dissertation/Capstone */}
            {!isNotApplicableResearchType(formData.researchType) && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="researchTitle">Research Title *</Label>
                    <Input
                      id="researchTitle"
                      value={formData.researchTitle || ''}
                      onChange={(e) => handleInputChange('researchTitle', e.target.value)}
                      placeholder="Enter research title"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="adviser">Research Adviser *</Label>
                    <Input
                      id="adviser"
                      value={formData.adviser || ''}
                      onChange={(e) => handleInputChange('adviser', e.target.value)}
                      placeholder="Enter adviser's name"
                    />
                  </div>
                </div>
              </>
            )}

            {/* Graduation Date */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="graduationMonth">Graduation Month *</Label>
                <select
                  id="graduationMonth"
                  required
                  aria-label="Graduation Month"
                  value={formData.graduationMonth || ''}
                  onChange={(e) => handleInputChange('graduationMonth', e.target.value)}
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
              <div className="space-y-2">
                <Label htmlFor="graduationYear">Graduation Year *</Label>
                <select
                  id="graduationYear"
                  required
                  aria-label="Graduation Year"
                  value={formData.graduationYear || ''}
                  onChange={(e) => handleInputChange('graduationYear', e.target.value)}
                  className="field-control"
                >
                  <option value="">Select Year</option>
                  {Array.from({ length: 16 }, (_, i) => {
                    const currentYear = new Date().getFullYear();
                    const year = currentYear - 10 + i;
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

          {/* Group Members (Undergraduate only and not Not Applicable) */}
          {formData.level === 'undergrad' && !isNotApplicableResearchType(formData.researchType) && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold tracking-tight text-foreground">Group Members</h3>
                <Button type="button" variant="outline" size="sm" onClick={addGroupMember}>
                  + Add Member
                </Button>
              </div>
              {formData.groupMembers?.map((member, index) => (
                <div key={index} className="p-4 border border-gray-200 rounded-md space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor={`edit-member-name-${index}`}>Member {index + 1} Name</Label>
                      <Input
                        id={`edit-member-name-${index}`}
                        placeholder="Enter member name"
                        value={member.name}
                        onChange={(e) => updateGroupMember(index, 'name', e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`edit-member-id-${index}`}>Student ID (optional)</Label>
                      <Input
                        id={`edit-member-id-${index}`}
                        placeholder="Enter student ID"
                        value={member.studentID}
                        onChange={(e) => updateGroupMember(index, 'studentID', e.target.value)}
                      />
                    </div>
                  </div>
                  {formData.groupMembers && formData.groupMembers.length > 1 && (
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => removeGroupMember(index)}
                      >
                        Remove Member
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </fieldset>

        {saveError && <StatusMessage tone="error" className="mb-3">{saveError}</StatusMessage>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
          <Button type="button" variant="outline" disabled={isLoading} onClick={() => void requestClose()}>
            Cancel
          </Button>
          <Button type="submit" disabled={isLoading}>
            {isLoading ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
        </form>
      </DialogContent>
    </Dialog>
    {dialogProps && <ConfirmationDialog {...dialogProps} />}
    </>
  );
}
