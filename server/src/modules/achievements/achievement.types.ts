export type BadgeStatusView = 'LOCKED' | 'IN_PROGRESS' | 'READY_FOR_ASSESSMENT' | 'COMPLETED';
export type AchievementKind = 'BADGE' | 'MILESTONE';
export type AchievementStatus = 'SUBMITTED' | 'CONFIRMED' | 'RETURNED' | 'REJECTED';

export interface BadgeView {
  id: string;
  programId: string;
  programName: string;
  name: string;
  category: string;
  description: string | null;
  rubricCriteria: string | null;
  ageGroup: string | null;
  iconType: string;
  color: string | null;
  demonstrates: string[];
  sequence: number;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface MilestoneView {
  id: string;
  programId: string | null;
  programName: string | null;
  title: string;
  category: string;
  description: string | null;
  ageGroup: string | null;
  iconType: string;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface BadgeInput {
  programId: string;
  name: string;
  category: string;
  description: string | null;
  rubricCriteria: string | null;
  ageGroup: string | null;
  iconType: string;
  color: string | null;
  demonstrates: string[];
}

export interface MilestoneInput {
  programId: string | null;
  title: string;
  category: string;
  description: string | null;
  ageGroup: string | null;
  iconType: string;
}

export interface AchievementView {
  id: string;
  kind: AchievementKind;
  status: AchievementStatus;
  child: { id: string; code: string; name: string };
  batch: { id: string; name: string; centerName: string; programName: string };
  coach: { id: string; name: string };
  /** iconType picks the badge illustration in the web app (BadgeIllustrations). */
  item: { id: string; name: string; category: string; iconType: string };
  sessionDate: string;
  evidenceNotes: string | null;
  demonstrated: string[];
  submittedAt: Date;
  reviewedAt: Date | null;
  reviewedByName: string | null;
  reviewNote: string | null;
}

export interface AchievementFilter {
  status?: AchievementStatus | undefined;
  childId?: string | undefined;
  kind?: AchievementKind | undefined;
  coachId?: string | undefined;
}

/** Who confirmed a badge or milestone, and what the coach saw (null until confirmed). */
export interface Confirmation {
  coachName: string;
  verifiedByName: string | null;
  demonstrated: string[];
}

export interface PathwayBadge extends BadgeView {
  state: BadgeStatusView;
  progressPct: number;
  completedAt: Date | null;
  confirmation: Confirmation | null;
}

export interface PathwayMilestone extends MilestoneView {
  achieved: boolean;
  /** A submission is waiting for the Super Coach. */
  pending: boolean;
  achievedAt: Date | null;
  confirmation: Confirmation | null;
}

export interface ChildPathway {
  child: { id: string; code: string; name: string };
  badges: PathwayBadge[];
  milestones: PathwayMilestone[];
  /** Completed badges out of the program's badges, in whole percent; null when there are none. */
  overallPct: number | null;
}
