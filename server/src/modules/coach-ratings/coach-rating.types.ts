export interface CoachRatingView {
  id: string;
  period: string;
  /** 1 to 5 in half steps. */
  overall: number;
  note: string | null;
  updatedAt: Date;
  visibleToCoach: boolean;
  coach: { id: string; code: string; name: string };
}

export interface CoachRatingFilter {
  coachId?: string | undefined;
  period?: string | undefined;
  /** A coach sees only ratings already visible to them. */
  visibleOnly?: boolean | undefined;
}
