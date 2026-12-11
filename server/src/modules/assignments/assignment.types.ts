import type { SessionStatus } from '../scheduling/scheduling.types.js';

export const ASSIGNMENT_ROLES = ['COACH_1', 'COACH_2', 'COACH_3', 'DEMO', 'TRAINEE'] as const;
export type AssignmentRole = (typeof ASSIGNMENT_ROLES)[number];
/** BR-27: at most one coach per COACH_n slot of a session; DEMO and TRAINEE can be several. */
export const SLOT_ROLES: readonly AssignmentRole[] = ['COACH_1', 'COACH_2', 'COACH_3'];

export interface AssignmentRecord {
  id: string;
  sessionId: string;
  coachId: string;
  role: AssignmentRole;
  assignedBy: string;
  assignedAt: Date;
}

export interface NewAssignment {
  sessionId: string;
  coachId: string;
  role: AssignmentRole;
  assignedBy: string;
}

/** An assignment with the session it belongs to (what the calendar and the coach portal show). */
export interface AssignmentView {
  id: string;
  role: AssignmentRole;
  assignedAt: Date;
  coach: { id: string; code: string; name: string };
  session: {
    id: string;
    sessionDate: string;
    startAt: Date;
    endAt: Date;
    status: SessionStatus;
    batch: { id: string; name: string };
    center: { id: string; name: string };
    program: { id: string; name: string };
  };
}

export interface AssignmentFilter {
  from: string;
  to: string;
  centerId?: string | undefined;
  batchId?: string | undefined;
  coachId?: string | undefined;
}

export interface TimeSlot {
  sessionId: string;
  startAt: Date;
  endAt: Date;
}

/** The coach is already on another session that overlaps `sessionId`. */
export interface Clash {
  sessionId: string;
  with: { sessionId: string; batchName: string; startAt: Date };
}

/** One coach swap on one session, rebuilt from the audit log. */
export interface Replacement {
  id: string;
  sessionId: string;
  sessionDate: string;
  startAt: Date;
  endAt: Date;
  sessionStatus: string;
  batchName: string;
  centerName: string;
  originalCoach: { id: string; name: string };
  replacementCoach: { id: string; name: string };
  reason: string;
  assignedByName: string;
  assignedAt: Date;
  /** The live assignment of the replacement coach on that session, if still there. */
  assignmentId: string | null;
  attended: boolean;
}
