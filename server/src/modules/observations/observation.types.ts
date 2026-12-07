export type ObservationStatus = 'SUBMITTED' | 'CONFIRMED' | 'RETURNED' | 'REJECTED';

export interface DimensionView {
  id: string;
  name: string;
  sequence: number;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface PointView {
  id: string;
  text: string;
  sequence: number;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface ObservationView {
  id: string;
  status: ObservationStatus;
  child: { id: string; code: string; name: string };
  batch: { id: string; name: string; centerName: string; programName: string };
  coach: { id: string; name: string };
  assessedOn: string;
  keyObservations: string[];
  coachNotes: string | null;
  scores: Array<{ dimensionId: string; dimensionName: string; score: number }>;
  submittedAt: Date;
  reviewedAt: Date | null;
  reviewedByName: string | null;
  reviewNote: string | null;
}

export interface ObservationFilter {
  status?: ObservationStatus | undefined;
  childId?: string | undefined;
  coachId?: string | undefined;
}

export interface DevelopmentProfile {
  child: { id: string; code: string; name: string };
  /** The latest confirmed observation; null until one is confirmed. */
  latest: ObservationView | null;
  /** The confirmed one before it, for comparison. */
  previous: ObservationView | null;
}
