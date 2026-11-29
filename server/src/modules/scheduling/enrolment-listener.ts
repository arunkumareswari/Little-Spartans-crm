import type { ActorContext } from '../../core/context.js';

/**
 * Module 3 (kids and enrolments) hangs end dates off the batch calendar, so Module 1
 * tells it when that calendar changes. `repos` is the transaction's repositories: the
 * listener must use them so its changes commit or roll back with the calendar change.
 * Typed as `unknown` here so Module 1 does not depend on Module 3's repositories.
 */
export interface EnrolmentCalendarListener {
  /** K-33: recalculate end dates; throws ENROLMENTS_WOULD_BREAK when a kid could not finish. */
  batchCalendarChanged(repos: unknown, actor: ActorContext, batchId: string): Promise<void>;
  /** K-33 for a holiday: every batch of a centre (or all centres when `centerId` is absent), or one batch. */
  scopeCalendarChanged(repos: unknown, actor: ActorContext, scope: { batchId?: string | null; centerId?: string | null }): Promise<void>;
  /** K-34: refuses closing a batch that still has running enrolments. */
  assertBatchCanClose(repos: unknown, batchId: string): Promise<void>;
}

export class NoEnrolmentListener implements EnrolmentCalendarListener {
  async batchCalendarChanged(): Promise<void> {}
  async scopeCalendarChanged(): Promise<void> {}
  async assertBatchCanClose(): Promise<void> {}
}
