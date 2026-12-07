import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ConflictError, ForbiddenError, NotFoundError } from '../../core/errors.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { periodOf, quarterRange } from '../../lib/quarter.js';
import { todayIst } from '../../lib/time-ist.js';
import { auditFrom } from '../audit/audit.repository.js';
import type { EvaluationFilter, EvaluationTexts, EvaluationView, MyPerformance, SkillView } from './evaluation.types.js';

export type EvaluationRepos = Pick<Repositories, 'evaluations' | 'coaches' | 'family' | 'audit'>;

export interface SaveInput {
  childId: string;
  batchId: string;
  /** "2026-Q4". */
  period: string;
  scores: Array<{ skillId: string; rating?: number | undefined; notes?: string | undefined }>;
  strengths?: string | undefined;
  improvementAreas?: string | undefined;
  nextSessionFocus?: string | undefined;
  coachObservation?: string | undefined;
  /** False saves a draft; true sends it to the Super Coach. */
  submit: boolean;
}

export interface DecideInput {
  decision: 'CONFIRM' | 'RETURN';
  note?: string | undefined;
  /** CONFIRM only: ratings the Super Coach changes. The others keep the coach's rating. */
  ratings?: Array<{ skillId: string; rating: number }> | undefined;
}

const clean = (v: string | undefined): string | null => v?.trim() || null;
const isRating = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= 5;
const average = (ns: number[]): number => Math.round((ns.reduce((a, b) => a + b, 0) / ns.length) * 10) / 10;

/**
 * Quarterly child evaluation (PROG-01, PROG-02). Built as the coach screen has it: skills rated 1 to 5 plus notes,
 * once a quarter, confirmed by the Super Coach. (The LLD describes a per-session milestone grid; see docs/design/modules/08_child_progress.md.)
 *  EV-01 Only a coach writes one, for a child on an active enrolment in a batch the coach teaches in that quarter.
 *  EV-02 One per child per quarter. The author edits a DRAFT or RETURNED one; SUBMITTED and CONFIRMED are read only.
 *  EV-03 Ratings are whole numbers 1 to 5, for active skills only. A draft may be partial; submitting needs every active skill rated.
 *  EV-04 A quarter that has not started cannot be evaluated.
 *  EV-05 Submitting moves DRAFT or RETURNED to SUBMITTED.
 *  EV-06 Only the Super Coach decides, and only on a SUBMITTED one: CONFIRM (may change ratings) or RETURN (a note is required).
 *  EV-07 The overall rating is the average of the final ratings, set on confirm.
 *  EV-08 The Admin and Super Coach read all, a coach reads their own. A parent reads confirmed ones in the Parent portal slice.
 *  EV-09 Every save and decision is audited with the ratings.
 */
export class EvaluationService {
  constructor(private readonly deps: { uow: UnitOfWork<EvaluationRepos>; clock: Clock }) {}

  private get repos(): EvaluationRepos {
    return this.deps.uow.repos;
  }

  // ---- skills -------------------------------------------------------------

  async listSkills(activeOnly: boolean): Promise<SkillView[]> {
    return this.repos.evaluations.listSkills(activeOnly);
  }

  createSkill(actor: ActorContext, input: { name: string; description?: string | undefined }): Promise<string> {
    return this.deps.uow.run(async ({ evaluations, audit }) => {
      const name = input.name.trim();
      if (await evaluations.skillNameTaken(name)) throw new ConflictError(`There is already a skill called "${name}".`);
      const id = await evaluations.createSkill({ name, description: clean(input.description) });
      await audit.append(auditFrom(actor, { action: 'evaluation_skill.create', entityType: 'evaluation_skill', entityId: id, after: { name } }));
      return id;
    });
  }

  updateSkill(actor: ActorContext, id: string, patch: { name?: string | undefined; description?: string | null | undefined; sequence?: number | undefined; status?: 'ACTIVE' | 'INACTIVE' | undefined }): Promise<void> {
    return this.deps.uow.run(async ({ evaluations, audit }) => {
      const before = await evaluations.findSkill(id);
      if (!before) throw new NotFoundError('Evaluation skill', id);
      const name = patch.name?.trim();
      if (name && (await evaluations.skillNameTaken(name, id))) throw new ConflictError(`There is already a skill called "${name}".`);
      await evaluations.updateSkill(id, {
        ...(name ? { name } : {}),
        ...(patch.description !== undefined ? { description: clean(patch.description ?? undefined) } : {}),
        ...(patch.sequence !== undefined ? { sequence: patch.sequence } : {}),
        ...(patch.status ? { status: patch.status } : {}),
      });
      await audit.append(auditFrom(actor, { action: 'evaluation_skill.update', entityType: 'evaluation_skill', entityId: id, before: { name: before.name, status: before.status }, after: { name: name ?? before.name, status: patch.status ?? before.status } }));
    });
  }

  // ---- reading ------------------------------------------------------------

  /** EV-08. */
  async list(actor: ActorContext, filter: EvaluationFilter): Promise<EvaluationView[]> {
    if (actor.role === 'COACH') {
      const coach = await this.repos.coaches.findByUserId(actor.userId);
      if (!coach) throw new ForbiddenError();
      return this.repos.evaluations.list({ ...filter, coachId: coach.id });
    }
    if (actor.role === 'PARENT') {
      // EV-10: own child, confirmed only; the coach's own ratings and the review note stay internal.
      if (!filter.childId || !(await this.repos.family.isGuardian(actor.userId, filter.childId))) throw new ForbiddenError();
      const rows = await this.repos.evaluations.list({ childId: filter.childId, period: filter.period, status: 'CONFIRMED' });
      return rows.map((e) => ({ ...e, reviewNote: null, scores: e.scores.map((s) => ({ ...s, coachRating: s.finalRating, notes: null })) }));
    }
    return this.repos.evaluations.list(filter);
  }

  /** The Super Coach's queue, oldest first. */
  async pending(): Promise<EvaluationView[]> {
    const rows = await this.repos.evaluations.list({ status: 'SUBMITTED' });
    return rows.sort((a, b) => (a.submittedAt?.getTime() ?? 0) - (b.submittedAt?.getTime() ?? 0));
  }

  async one(actor: ActorContext, id: string): Promise<EvaluationView> {
    const row = await this.repos.evaluations.findById(id);
    if (!row) throw new NotFoundError('Evaluation', id);
    if (actor.role === 'PARENT') throw new ForbiddenError();
    if (actor.role === 'COACH') {
      const coach = await this.repos.coaches.findByUserId(actor.userId);
      if (!coach || coach.id !== row.coach.id) throw new ForbiddenError();
    }
    return row;
  }

  /** The numbers behind "Coaching Performance" for the coach. */
  async myPerformance(actor: ActorContext, period?: string): Promise<MyPerformance> {
    const coach = await this.repos.coaches.findByUserId(actor.userId);
    if (!coach) throw new ForbiddenError();
    const quarter = period ?? periodOf(todayIst(this.deps.clock.now()));
    const range = quarterRange(quarter);
    const [childIds, mine] = await Promise.all([this.repos.evaluations.responsibleChildIds(coach.id, range.start, range.end), this.repos.evaluations.list({ coachId: coach.id, period: quarter })]);
    const count = (s: string) => mine.filter((e) => e.status === s).length;
    const done = count('SUBMITTED') + count('CONFIRMED');
    const overalls = mine.flatMap((e) => (e.status === 'CONFIRMED' && e.overall !== null ? [e.overall] : []));
    return {
      period: quarter, children: childIds.length, submitted: count('SUBMITTED'), confirmed: count('CONFIRMED'), returned: count('RETURNED'),
      submissionPct: childIds.length === 0 ? null : Math.min(100, Math.round((done / childIds.length) * 100)),
      averageOverall: overalls.length === 0 ? null : average(overalls),
    };
  }

  // ---- the coach writes -----------------------------------------------------

  /** EV-01 to EV-05, EV-09. Saves a draft or submits. */
  save(actor: ActorContext, input: SaveInput): Promise<{ id: string; status: EvaluationView['status'] }> {
    return this.deps.uow.run(async ({ evaluations, coaches, audit }) => {
      const coach = await coaches.findByUserId(actor.userId);
      if (!coach) throw new ForbiddenError();
      const range = quarterRange(input.period);
      if (range.start > todayIst(this.deps.clock.now())) throw new BusinessRuleError('PERIOD_NOT_STARTED', 'That quarter has not started yet.'); // EV-04
      if (!(await evaluations.isEnrolled(input.childId, input.batchId)) || !(await evaluations.teachesBatch(coach.id, input.batchId, range.start, range.end))) {
        throw new BusinessRuleError('NOT_YOUR_CHILD', 'You can evaluate only children in the batches you coach.'); // EV-01
      }
      const existing = await evaluations.findOne(input.childId, input.period);
      if (existing) {
        if (existing.coach.id !== coach.id) throw new ForbiddenError('Another coach has already started this evaluation.');
        if (existing.status === 'SUBMITTED' || existing.status === 'CONFIRMED') throw new BusinessRuleError('EVALUATION_LOCKED', 'This evaluation is already submitted.'); // EV-02
      }

      const active = (await evaluations.listSkills(true)).map((s) => s.id);
      const seen = new Set<string>();
      for (const s of input.scores) {
        if (!active.includes(s.skillId) || seen.has(s.skillId)) throw new BusinessRuleError('BAD_SKILL', 'That skill is not on the form.'); // EV-03
        seen.add(s.skillId);
        if (s.rating !== undefined && !isRating(s.rating)) throw new BusinessRuleError('BAD_RATING', 'A rating is a whole number from 1 to 5.');
      }
      if (input.submit && !active.every((id) => input.scores.some((s) => s.skillId === id && s.rating !== undefined))) {
        throw new BusinessRuleError('INCOMPLETE_EVALUATION', 'Rate every skill before submitting.'); // EV-03
      }

      const texts: EvaluationTexts = { strengths: clean(input.strengths), improvementAreas: clean(input.improvementAreas), nextSessionFocus: clean(input.nextSessionFocus), coachObservation: clean(input.coachObservation) };
      const scores = input.scores.map((s) => ({ skillId: s.skillId, coachRating: s.rating ?? null, notes: clean(s.notes) }));
      const status = input.submit ? 'SUBMITTED' : 'DRAFT'; // EV-05
      const submittedAt = input.submit ? this.deps.clock.now() : null;
      const ratings = Object.fromEntries(scores.map((s) => [s.skillId, s.coachRating]));
      let id: string;
      if (existing) {
        id = existing.id;
        await evaluations.rewrite(id, { texts, status, submittedAt, batchId: input.batchId, scores });
      } else {
        id = await evaluations.create({ childId: input.childId, batchId: input.batchId, coachId: coach.id, period: input.period, texts, status, submittedAt, scores });
      }
      await audit.append(auditFrom(actor, { action: input.submit ? 'evaluation.submit' : 'evaluation.save', entityType: 'child_evaluation', entityId: id, ...(existing ? { before: { status: existing.status } } : {}), after: { childId: input.childId, period: input.period, status, ratings } })); // EV-09
      return { id, status };
    });
  }

  // ---- the Super Coach decides ------------------------------------------------

  /** EV-06, EV-07, EV-09. */
  decide(actor: ActorContext, id: string, input: DecideInput): Promise<{ status: 'CONFIRMED' | 'RETURNED'; overall: number | null }> {
    return this.deps.uow.run(async ({ evaluations, audit }) => {
      const row = await evaluations.findById(id);
      if (!row) throw new NotFoundError('Evaluation', id);
      if (row.status !== 'SUBMITTED') throw new BusinessRuleError('EVALUATION_NOT_PENDING', 'Only a submitted evaluation can be confirmed or returned.');
      const now = this.deps.clock.now();
      const note = clean(input.note);

      if (input.decision === 'RETURN') {
        if (!note) throw new BusinessRuleError('NOTE_REQUIRED', 'Say what the coach should correct.');
        await evaluations.review(id, { status: 'RETURNED', overall: null, finals: [], reviewedBy: actor.userId, reviewedAt: now, note });
        await audit.append(auditFrom(actor, { action: 'evaluation.return', entityType: 'child_evaluation', entityId: id, before: { status: 'SUBMITTED' }, after: { status: 'RETURNED', note } }));
        return { status: 'RETURNED', overall: null };
      }

      const changes = new Map<string, number>();
      for (const c of input.ratings ?? []) {
        if (!row.scores.some((s) => s.skillId === c.skillId) || !isRating(c.rating)) throw new BusinessRuleError('BAD_RATING', 'A rating is a whole number from 1 to 5, for a skill on this evaluation.');
        changes.set(c.skillId, c.rating);
      }
      const finals = row.scores.map((s) => ({ skillId: s.skillId, rating: changes.get(s.skillId) ?? s.coachRating })).filter((f): f is { skillId: string; rating: number } => f.rating !== null);
      const overall = average(finals.map((f) => f.rating));
      await evaluations.review(id, { status: 'CONFIRMED', overall, finals, reviewedBy: actor.userId, reviewedAt: now, note });
      const changed = [...changes].filter(([skillId, rating]) => row.scores.find((s) => s.skillId === skillId)?.coachRating !== rating).map(([skillId, rating]) => ({ skillId, from: row.scores.find((s) => s.skillId === skillId)?.coachRating ?? null, to: rating }));
      await audit.append(auditFrom(actor, { action: 'evaluation.confirm', entityType: 'child_evaluation', entityId: id, before: { status: 'SUBMITTED' }, after: { status: 'CONFIRMED', overall, changed } }));
      return { status: 'CONFIRMED', overall };
    });
  }
}
