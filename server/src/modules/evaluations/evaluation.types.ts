export type EvaluationStatus = 'DRAFT' | 'SUBMITTED' | 'CONFIRMED' | 'RETURNED';

export interface SkillView {
  id: string;
  name: string;
  description: string | null;
  sequence: number;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface ScoreView {
  skillId: string;
  skillName: string;
  /** 1 to 5; null while a draft has only a note. */
  coachRating: number | null;
  /** The rating that counts: set when the Super Coach confirms (it may differ from the coach's). */
  finalRating: number | null;
  notes: string | null;
}

export interface EvaluationView {
  id: string;
  period: string;
  status: EvaluationStatus;
  version: number;
  child: { id: string; code: string; name: string };
  batch: { id: string; name: string; centerName: string; programName: string };
  coach: { id: string; name: string };
  strengths: string | null;
  improvementAreas: string | null;
  nextSessionFocus: string | null;
  coachObservation: string | null;
  /** Average of the final ratings; null until confirmed. */
  overall: number | null;
  submittedAt: Date | null;
  reviewedAt: Date | null;
  reviewNote: string | null;
  reviewedByName: string | null;
  updatedAt: Date;
  scores: ScoreView[];
}

export interface EvaluationFilter {
  period?: string | undefined;
  batchId?: string | undefined;
  childId?: string | undefined;
  coachId?: string | undefined;
  status?: EvaluationStatus | undefined;
}

export interface EvaluationTexts {
  strengths: string | null;
  improvementAreas: string | null;
  nextSessionFocus: string | null;
  coachObservation: string | null;
}

export interface ScoreInput {
  skillId: string;
  coachRating: number | null;
  notes: string | null;
}

export interface MyPerformance {
  period: string;
  /** Children enrolled in the batches the coach is assigned to this quarter. */
  children: number;
  submitted: number;
  confirmed: number;
  returned: number;
  /** Submitted or confirmed, out of the children; null when the coach has none. */
  submissionPct: number | null;
  /** Average of the confirmed overall ratings; null until one is confirmed. */
  averageOverall: number | null;
}
