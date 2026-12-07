import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ConflictError, ForbiddenError, NotFoundError } from '../../core/errors.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { periodOf, quarterRange } from '../../lib/quarter.js';
import { todayIst } from '../../lib/time-ist.js';
import { auditFrom } from '../audit/audit.repository.js';
import type { DevelopmentProfile, DimensionView, ObservationFilter, ObservationView, PointView } from './observation.types.js';

export type ObservationRepos = Pick<Repositories, 'observations' | 'achievements' | 'evaluations' | 'coaches' | 'family' | 'audit'>;

export interface SubmitObservation {
  childId: string;
  batchId: string;
  scores: Array<{ dimensionId: string; score: number }>;
  keyObservations?: string[] | undefined;
  coachNotes?: string | undefined;
}

const clean = (v: string | undefined): string | null => v?.trim() || null;

/**
 * Development observations, the radar (PROG-04). A coach scores a child on each dimension; the Super Coach confirms before a parent sees it (BR-29).
 *  OB-01 A coach observes only a child on an active enrolment in a batch they teach this quarter.
 *  OB-02 One open observation per child; after it is decided the coach may submit another.
 *  OB-03 Every active dimension is scored once, 0 to 100 in steps of 5. Ticked lines must be active lines.
 *  OB-04 Only the Super Coach decides, on a SUBMITTED one: CONFIRM, RETURN or REJECT (the last two need a note).
 *  OB-05 The profile is the latest confirmed observation and the one before it. Admin and Super Coach read every child, a coach the children they teach.
 *  OB-06 Every change is audited.
 */
export class ObservationService {
  constructor(private readonly deps: { uow: UnitOfWork<ObservationRepos>; clock: Clock }) {}

  private get repos(): ObservationRepos {
    return this.deps.uow.repos;
  }

  // ---- the lists the Super Coach manages ----------------------------------------

  listDimensions(activeOnly: boolean): Promise<DimensionView[]> {
    return this.repos.observations.listDimensions(activeOnly);
  }

  listPoints(activeOnly: boolean): Promise<PointView[]> {
    return this.repos.observations.listPoints(activeOnly);
  }

  createDimension(actor: ActorContext, name: string): Promise<string> {
    return this.deps.uow.run(async ({ observations, audit }) => {
      const clean_ = name.trim();
      if (await observations.dimensionNameTaken(clean_)) throw new ConflictError(`There is already a dimension called "${clean_}".`);
      const id = await observations.createDimension(clean_);
      await audit.append(auditFrom(actor, { action: 'development_dimension.create', entityType: 'development_dimension', entityId: id, after: { name: clean_ } }));
      return id;
    });
  }

  updateDimension(actor: ActorContext, id: string, patch: { name?: string | undefined; sequence?: number | undefined; status?: 'ACTIVE' | 'INACTIVE' | undefined }): Promise<void> {
    return this.deps.uow.run(async ({ observations, audit }) => {
      const before = await observations.findDimension(id);
      if (!before) throw new NotFoundError('Development dimension', id);
      const name = patch.name?.trim();
      if (name && (await observations.dimensionNameTaken(name, id))) throw new ConflictError(`There is already a dimension called "${name}".`);
      await observations.updateDimension(id, { ...(name ? { name } : {}), ...(patch.sequence !== undefined ? { sequence: patch.sequence } : {}), ...(patch.status ? { status: patch.status } : {}) });
      await audit.append(auditFrom(actor, { action: 'development_dimension.update', entityType: 'development_dimension', entityId: id, before: { name: before.name, status: before.status }, after: { name: name ?? before.name, status: patch.status ?? before.status } }));
    });
  }

  createPoint(actor: ActorContext, text: string): Promise<string> {
    return this.deps.uow.run(async ({ observations, audit }) => {
      const value = text.trim();
      if (await observations.pointTextTaken(value)) throw new ConflictError('That line already exists.');
      const id = await observations.createPoint(value);
      await audit.append(auditFrom(actor, { action: 'observation_point.create', entityType: 'observation_point', entityId: id, after: { text: value } }));
      return id;
    });
  }

  updatePoint(actor: ActorContext, id: string, patch: { text?: string | undefined; sequence?: number | undefined; status?: 'ACTIVE' | 'INACTIVE' | undefined }): Promise<void> {
    return this.deps.uow.run(async ({ observations, audit }) => {
      const before = await observations.findPoint(id);
      if (!before) throw new NotFoundError('Observation line', id);
      const text = patch.text?.trim();
      if (text && (await observations.pointTextTaken(text, id))) throw new ConflictError('That line already exists.');
      await observations.updatePoint(id, { ...(text ? { text } : {}), ...(patch.sequence !== undefined ? { sequence: patch.sequence } : {}), ...(patch.status ? { status: patch.status } : {}) });
      await audit.append(auditFrom(actor, { action: 'observation_point.update', entityType: 'observation_point', entityId: id, before: { text: before.text, status: before.status }, after: { text: text ?? before.text, status: patch.status ?? before.status } }));
    });
  }

  // ---- reading (OB-05) ---------------------------------------------------------------

  private async coachOf(actor: ActorContext): Promise<{ id: string }> {
    const coach = await this.repos.coaches.findByUserId(actor.userId);
    if (!coach) throw new ForbiddenError();
    return coach;
  }

  async list(actor: ActorContext, filter: ObservationFilter): Promise<ObservationView[]> {
    if (actor.role === 'COACH') return this.repos.observations.list({ ...filter, coachId: (await this.coachOf(actor)).id });
    if (actor.role === 'PARENT') throw new ForbiddenError();
    return this.repos.observations.list(filter);
  }

  async profile(actor: ActorContext, childId: string): Promise<DevelopmentProfile> {
    const child = await this.repos.achievements.child(childId);
    if (!child) throw new NotFoundError('Child', childId);
    if (actor.role === 'COACH') {
      const coach = await this.coachOf(actor);
      const range = quarterRange(periodOf(todayIst(this.deps.clock.now())));
      let teaches = false;
      for (const b of await this.repos.achievements.activeBatches(childId)) teaches ||= await this.repos.evaluations.teachesBatch(coach.id, b.batchId, range.start, range.end);
      if (!teaches) throw new ForbiddenError();
    } else if (actor.role === 'PARENT') {
      if (!(await this.repos.family.isGuardian(actor.userId, childId))) throw new ForbiddenError(); // OB-06
    }
    const [latest = null, previous = null] = await this.repos.observations.confirmedOf(childId, 2);
    return { child, latest, previous };
  }

  // ---- the coach submits (OB-01 to OB-03) -------------------------------------------------

  submit(actor: ActorContext, input: SubmitObservation): Promise<string> {
    return this.deps.uow.run(async ({ observations, evaluations, coaches, audit }) => {
      const coach = await coaches.findByUserId(actor.userId);
      if (!coach) throw new ForbiddenError();
      const today = todayIst(this.deps.clock.now());
      const range = quarterRange(periodOf(today));
      if (!(await evaluations.isEnrolled(input.childId, input.batchId)) || !(await evaluations.teachesBatch(coach.id, input.batchId, range.start, range.end))) {
        throw new BusinessRuleError('NOT_YOUR_CHILD', 'You can observe only children in the batches you coach.'); // OB-01
      }
      if (await observations.hasOpen(input.childId)) throw new BusinessRuleError('ALREADY_SUBMITTED', 'An observation for this child is already waiting for the Super Coach.'); // OB-02

      const active = await observations.listDimensions(true);
      const seen = new Set<string>();
      for (const s of input.scores) {
        if (!active.some((d) => d.id === s.dimensionId) || seen.has(s.dimensionId)) throw new BusinessRuleError('BAD_DIMENSION', 'That dimension is not on the radar.'); // OB-03
        seen.add(s.dimensionId);
        if (!Number.isInteger(s.score) || s.score < 0 || s.score > 100 || s.score % 5 !== 0) throw new BusinessRuleError('BAD_SCORE', 'A score is 0 to 100 in steps of 5.');
      }
      if (active.some((d) => !seen.has(d.id))) throw new BusinessRuleError('INCOMPLETE_OBSERVATION', 'Score every dimension.');
      const lines = [...new Set((input.keyObservations ?? []).map((l) => l.trim()).filter(Boolean))];
      const activeLines = new Set((await observations.listPoints(true)).map((p) => p.text));
      if (lines.some((l) => !activeLines.has(l))) throw new BusinessRuleError('BAD_POINT', 'Tick only the lines on the list.');

      const id = await observations.create({ childId: input.childId, batchId: input.batchId, coachId: coach.id, assessedOn: today, keyObservations: lines, coachNotes: clean(input.coachNotes), submittedAt: this.deps.clock.now(), scores: input.scores });
      await audit.append(auditFrom(actor, { action: 'observation.submit', entityType: 'child_observation', entityId: id, after: { childId: input.childId, scores: Object.fromEntries(input.scores.map((s) => [s.dimensionId, s.score])) } })); // OB-06
      return id;
    });
  }

  // ---- the Super Coach decides (OB-04) -------------------------------------------------------

  decide(actor: ActorContext, id: string, input: { decision: 'CONFIRM' | 'RETURN' | 'REJECT'; note?: string | undefined }): Promise<{ status: 'CONFIRMED' | 'RETURNED' | 'REJECTED' }> {
    return this.deps.uow.run(async ({ observations, audit }) => {
      const row = await observations.findById(id);
      if (!row) throw new NotFoundError('Observation', id);
      if (row.status !== 'SUBMITTED') throw new BusinessRuleError('OBSERVATION_NOT_PENDING', 'Only a submitted observation can be decided.');
      const note = clean(input.note);
      if (input.decision !== 'CONFIRM' && !note) throw new BusinessRuleError('NOTE_REQUIRED', 'Say why.');
      const status = input.decision === 'CONFIRM' ? 'CONFIRMED' : input.decision === 'RETURN' ? 'RETURNED' : 'REJECTED';
      await observations.review(id, { status, reviewedBy: actor.userId, reviewedAt: this.deps.clock.now(), note });
      await audit.append(auditFrom(actor, { action: `observation.${status.toLowerCase()}`, entityType: 'child_observation', entityId: id, before: { status: 'SUBMITTED' }, after: { status, childId: row.child.id, note } }));
      return { status };
    });
  }
}
