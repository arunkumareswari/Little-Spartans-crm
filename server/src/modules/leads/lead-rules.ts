/**
 * Pure lead rules (plan docs/design/modules/02_leads_demos.md §4). No clock, no database:
 * everything is passed in, so each rule is tested on its own.
 */
export type LeadStage =
  | 'NEW'
  | 'CONTACTED'
  | 'DEMO_REQUESTED'
  | 'DEMO_ATTENDED'
  | 'DEMO_NO_SHOW'
  | 'CONVERTED'
  | 'LOST'
  | 'CLOSED';

/** Stages where the parent can still be won (the funnel is still running). */
export const OPEN_STAGES: readonly LeadStage[] = ['NEW', 'CONTACTED', 'DEMO_REQUESTED', 'DEMO_ATTENDED', 'DEMO_NO_SHOW'];

/** BR-01 (owner decision 29 Nov 2026): no response for 14 days → Stale. */
export const STALE_AFTER_DAYS = 14;
/** BR-02: no response for 30 days at any open stage → Lost. */
export const LOST_AFTER_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export function isOpenStage(stage: LeadStage): boolean {
  return OPEN_STAGES.includes(stage);
}

/** Whole days since the last response (never negative). */
export function daysSinceResponse(lastResponseAt: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - lastResponseAt.getTime()) / DAY_MS));
}

/** L-05: derived on read, never stored. */
export function isStale(lead: { stage: LeadStage; lastResponseAt: Date }, now: Date): boolean {
  return isOpenStage(lead.stage) && daysSinceResponse(lead.lastResponseAt, now) >= STALE_AFTER_DAYS;
}

/** L-06: the lead is due to be marked Lost by the nightly job. */
export function isDueToBeLost(lead: { stage: LeadStage; lastResponseAt: Date }, now: Date): boolean {
  return isOpenStage(lead.stage) && daysSinceResponse(lead.lastResponseAt, now) >= LOST_AFTER_DAYS;
}

/** The moment a lead crosses the lost threshold: used as the cut-off for the nightly query. */
export function lostCutoff(now: Date): Date {
  return new Date(now.getTime() - LOST_AFTER_DAYS * DAY_MS);
}

/** The moment a lead crosses the stale threshold: used for the "stale" list filter. */
export function staleCutoff(now: Date): Date {
  return new Date(now.getTime() - STALE_AFTER_DAYS * DAY_MS);
}

/** L-08: manual stage moves an admin may make (CONVERTED only through enrolment). */
export type ManualStage = 'CONTACTED' | 'CLOSED' | 'LOST';

export function canMoveManually(from: LeadStage, to: ManualStage): boolean {
  if (to === 'CONTACTED') return from === 'NEW' || from === 'CLOSED' || from === 'LOST' || from === 'DEMO_NO_SHOW' || from === 'DEMO_ATTENDED';
  return isOpenStage(from); // CLOSED / LOST only from an open stage
}

/** True when a stage change brings the lead back from CLOSED / LOST. */
export function isReopen(from: LeadStage, to: ManualStage): boolean {
  return to === 'CONTACTED' && (from === 'CLOSED' || from === 'LOST');
}
