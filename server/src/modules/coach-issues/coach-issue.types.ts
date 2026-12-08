export const COACH_ISSUE_TYPES = ['PUNCTUALITY', 'CURRICULUM', 'PARENT_INTERACTION', 'EQUIPMENT', 'OTHER'] as const;
export const COACH_ISSUE_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const COACH_ISSUE_STATUSES = ['OPEN', 'RESOLVED'] as const;
export type CoachIssueType = (typeof COACH_ISSUE_TYPES)[number];
export type CoachIssuePriority = (typeof COACH_ISSUE_PRIORITIES)[number];
export type CoachIssueStatus = (typeof COACH_ISSUE_STATUSES)[number];

export interface CoachIssueView {
  id: string;
  type: CoachIssueType;
  priority: CoachIssuePriority;
  description: string;
  status: CoachIssueStatus;
  createdAt: Date;
  coach: { id: string; code: string; name: string };
  center: { id: string; name: string } | null;
  reportedByName: string;
  resolvedByName: string | null;
  resolvedAt: Date | null;
  resolutionNote: string | null;
}

export interface CoachIssueFilter {
  status?: CoachIssueStatus | undefined;
  coachId?: string | undefined;
}

export interface NewCoachIssue {
  coachId: string;
  centerId: string | null;
  type: CoachIssueType;
  priority: CoachIssuePriority;
  description: string;
  reportedBy: string;
}
