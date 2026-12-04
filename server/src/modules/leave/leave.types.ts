export const LEAVE_STATUSES = ['PENDING_SUPER_COACH', 'RETURNED', 'REJECTED_BY_SUPER_COACH', 'PENDING_ADMIN', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];
export type LeaveType = 'FULL_DAY' | 'HALF_DAY';
export type LeaveHalf = 'MORNING' | 'EVENING';

/** Statuses that still hold the days: a new request may not overlap them. */
export const LIVE_STATUSES: readonly LeaveStatus[] = ['PENDING_SUPER_COACH', 'RETURNED', 'PENDING_ADMIN', 'APPROVED'];

export interface LeaveView {
  id: string;
  dateFrom: string;
  dateTo: string;
  leaveType: LeaveType;
  half: LeaveHalf | null;
  reason: string;
  status: LeaveStatus;
  scComment: string | null;
  scAt: Date | null;
  adminComment: string | null;
  adminAt: Date | null;
  createdAt: Date;
  coach: { id: string; code: string; name: string };
}

export interface NewLeave {
  coachId: string;
  dateFrom: string;
  dateTo: string;
  leaveType: LeaveType;
  half: LeaveHalf | null;
  reason: string;
}

export interface LeaveFilter {
  status?: LeaveStatus | undefined;
  coachId?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

export interface LeaveRecord extends NewLeave {
  id: string;
  status: LeaveStatus;
}
