import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ForbiddenError, NotFoundError } from '../../core/errors.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { todayIst } from '../../lib/time-ist.js';
import { auditFrom } from '../audit/audit.repository.js';
import type { CoachRatingFilter, CoachRatingView } from './coach-rating.types.js';

export type CoachRatingRepos = Pick<Repositories, 'coachRatings' | 'coaches' | 'audit'>;

export interface RatingInput {
  coachId: string;
  /** "2026-Q4". */
  period: string;
  overall: number;
  note?: string | undefined;
}

/** First day of a quarter label such as "2026-Q4". */
const quarterStart = (period: string): string => {
  const [year, q] = period.split('-Q');
  return `${year}-${String((Number(q) - 1) * 3 + 1).padStart(2, '0')}-01`;
};

/**
 * Coach rating (COACH-03). The scale is still to be confirmed by the client: until then it is one overall score.
 *  CR-01 Only the Super Coach enters or changes a rating; the Admin looks.
 *  CR-02 The score is 1 to 5 in half steps.
 *  CR-03 One rating per coach per quarter; entering it again changes it (audited with the old and new score).
 *  CR-04 A quarter that has not started cannot be rated.
 *  CR-05 A coach sees only their own rating, from the moment it is entered.
 */
export class CoachRatingService {
  constructor(private readonly deps: { uow: UnitOfWork<CoachRatingRepos>; clock: Clock }) {}

  private get repos(): CoachRatingRepos {
    return this.deps.uow.repos;
  }

  async list(actor: ActorContext, filter: { coachId?: string | undefined; period?: string | undefined }): Promise<CoachRatingView[]> {
    if (actor.role !== 'COACH') return this.repos.coachRatings.list(filter);
    const coach = await this.repos.coaches.findByUserId(actor.userId);
    if (!coach) throw new ForbiddenError();
    const own: CoachRatingFilter = { ...filter, coachId: coach.id, visibleOnly: true }; // CR-05
    return this.repos.coachRatings.list(own);
  }

  /** CR-02..CR-04. Resolves the id and whether it was created. */
  enter(actor: ActorContext, input: RatingInput): Promise<{ id: string; created: boolean }> {
    return this.deps.uow.run(async ({ coachRatings, coaches, audit }) => {
      if (!Number.isInteger(input.overall * 2) || input.overall < 1 || input.overall > 5) {
        throw new BusinessRuleError('BAD_RATING', 'The rating is from 1 to 5, in steps of 0.5.'); // CR-02
      }
      if (quarterStart(input.period) > todayIst(this.deps.clock.now())) throw new BusinessRuleError('PERIOD_NOT_STARTED', 'That quarter has not started yet.'); // CR-04
      if (!(await coaches.findById(input.coachId))) throw new NotFoundError('Coach', input.coachId);
      const note = input.note?.trim() || null;
      const existing = await coachRatings.find(input.coachId, input.period);
      if (existing) {
        await coachRatings.update(existing.id, { overall: input.overall, note, ratedBy: actor.userId }); // CR-03
        await audit.append(auditFrom(actor, { action: 'coach_rating.update', entityType: 'coach_rating', entityId: existing.id, before: { overall: existing.overall, note: existing.note }, after: { overall: input.overall, note, period: input.period } }));
        return { id: existing.id, created: false };
      }
      const id = await coachRatings.create({ coachId: input.coachId, period: input.period, overall: input.overall, note, ratedBy: actor.userId, visibleToCoachAt: this.deps.clock.now() });
      await audit.append(auditFrom(actor, { action: 'coach_rating.create', entityType: 'coach_rating', entityId: id, after: { coachId: input.coachId, period: input.period, overall: input.overall, note } }));
      return { id, created: true };
    });
  }
}
