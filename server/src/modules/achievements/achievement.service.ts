import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ConflictError, ForbiddenError, NotFoundError } from '../../core/errors.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { periodOf, quarterRange } from '../../lib/quarter.js';
import { todayIst } from '../../lib/time-ist.js';
import { auditFrom } from '../audit/audit.repository.js';
import type { AchievementFilter, AchievementKind, AchievementView, BadgeInput, BadgeView, ChildPathway, MilestoneInput, MilestoneView } from './achievement.types.js';

export type AchievementRepos = Pick<Repositories, 'achievements' | 'evaluations' | 'coaches' | 'family' | 'audit'>;

export interface SubmitInput {
  kind: AchievementKind;
  childId: string;
  batchId: string;
  /** The badge or milestone id. */
  itemId: string;
  sessionDate: string;
  evidenceNotes?: string | undefined;
  demonstrated?: string[] | undefined;
}

type BadgePatch = Partial<Omit<BadgeInput, 'programId'>> & { status?: 'ACTIVE' | 'INACTIVE' | undefined; sequence?: number | undefined };
type MilestonePatch = Partial<Omit<MilestoneInput, 'programId'>> & { status?: 'ACTIVE' | 'INACTIVE' | undefined };

const clean = (v: string | null | undefined): string | null => v?.trim() || null;

/**
 * Badges and milestones (PROG-02, PROG-03). Built as the screens have it: the coach submits an achievement, the Super Coach verifies it.
 *  BM-01 The Super Coach manages the catalogue; every staff role reads it.
 *  BM-02 A coach acts only for a child on an active enrolment in a batch they teach this quarter, and for an item of that batch's program.
 *  BM-03 Progress is 0 to 100 in steps of 5; a completed badge cannot be changed.
 *  BM-04 A submission needs a session date that is not in the future; a badge needs at least one ticked item.
 *  BM-05 One open submission per child and item; none once confirmed. After RETURNED or REJECTED the coach may submit again.
 *  BM-06 Only the Super Coach decides, on a SUBMITTED one: CONFIRM, RETURN or REJECT (the last two need a note).
 *  BM-07 A confirmed badge is Completed; Ready for Review while a submission is open; In Progress above 0 percent; else Locked.
 *  BM-08 Admin and Super Coach read every child, a coach the children they teach. Every change is audited.
 */
const confirmationOf = (row: { demonstrated: string[]; coachName: string; reviewerName: string | null } | undefined) =>
  row ? { coachName: row.coachName, verifiedByName: row.reviewerName, demonstrated: row.demonstrated } : null;

export class AchievementService {
  constructor(private readonly deps: { uow: UnitOfWork<AchievementRepos>; clock: Clock }) {}

  private get repos(): AchievementRepos {
    return this.deps.uow.repos;
  }

  // ---- catalogue (BM-01) ----------------------------------------------------

  listBadges(filter: { programId?: string | undefined; activeOnly: boolean }): Promise<BadgeView[]> {
    return this.repos.achievements.listBadges(filter);
  }

  listMilestones(filter: { programId?: string | undefined; activeOnly: boolean }): Promise<MilestoneView[]> {
    return this.repos.achievements.listMilestones(filter);
  }

  createBadge(actor: ActorContext, input: Omit<BadgeInput, 'description' | 'rubricCriteria' | 'ageGroup' | 'color' | 'demonstrates' | 'iconType'> & Partial<BadgeInput>): Promise<string> {
    return this.deps.uow.run(async ({ achievements, audit }) => {
      const name = input.name.trim();
      if (await achievements.badgeNameTaken(input.programId, name)) throw new ConflictError(`That program already has a badge called "${name}".`);
      const id = await achievements.createBadge({
        programId: input.programId, name, category: input.category.trim(), description: clean(input.description), rubricCriteria: clean(input.rubricCriteria),
        ageGroup: clean(input.ageGroup), iconType: input.iconType ?? 'star', color: clean(input.color), demonstrates: (input.demonstrates ?? []).map((d) => d.trim()).filter(Boolean),
      });
      await audit.append(auditFrom(actor, { action: 'badge.create', entityType: 'badge', entityId: id, after: { name, programId: input.programId } }));
      return id;
    });
  }

  updateBadge(actor: ActorContext, id: string, patch: BadgePatch): Promise<void> {
    return this.deps.uow.run(async ({ achievements, audit }) => {
      const before = await achievements.findBadge(id);
      if (!before) throw new NotFoundError('Badge', id);
      const name = patch.name?.trim();
      if (name && (await achievements.badgeNameTaken(before.programId, name, id))) throw new ConflictError(`That program already has a badge called "${name}".`);
      await achievements.updateBadge(id, {
        ...(name ? { name } : {}), ...(patch.category ? { category: patch.category.trim() } : {}),
        ...(patch.description !== undefined ? { description: clean(patch.description) } : {}), ...(patch.rubricCriteria !== undefined ? { rubricCriteria: clean(patch.rubricCriteria) } : {}),
        ...(patch.ageGroup !== undefined ? { ageGroup: clean(patch.ageGroup) } : {}), ...(patch.iconType ? { iconType: patch.iconType } : {}), ...(patch.color !== undefined ? { color: clean(patch.color) } : {}),
        ...(patch.demonstrates ? { demonstrates: patch.demonstrates.map((d) => d.trim()).filter(Boolean) } : {}),
        ...(patch.status ? { status: patch.status } : {}), ...(patch.sequence !== undefined ? { sequence: patch.sequence } : {}),
      });
      await audit.append(auditFrom(actor, { action: 'badge.update', entityType: 'badge', entityId: id, before: { name: before.name, status: before.status }, after: { name: name ?? before.name, status: patch.status ?? before.status } }));
    });
  }

  createMilestone(actor: ActorContext, input: Omit<MilestoneInput, 'description' | 'ageGroup' | 'iconType'> & Partial<MilestoneInput>): Promise<string> {
    return this.deps.uow.run(async ({ achievements, audit }) => {
      const id = await achievements.createMilestone({
        programId: input.programId, title: input.title.trim(), category: input.category.trim(), description: clean(input.description), ageGroup: clean(input.ageGroup), iconType: input.iconType ?? 'star',
      });
      await audit.append(auditFrom(actor, { action: 'milestone.create', entityType: 'milestone', entityId: id, after: { title: input.title.trim(), programId: input.programId } }));
      return id;
    });
  }

  updateMilestone(actor: ActorContext, id: string, patch: MilestonePatch): Promise<void> {
    return this.deps.uow.run(async ({ achievements, audit }) => {
      const before = await achievements.findMilestone(id);
      if (!before) throw new NotFoundError('Milestone', id);
      await achievements.updateMilestone(id, {
        ...(patch.title ? { title: patch.title.trim() } : {}), ...(patch.category ? { category: patch.category.trim() } : {}),
        ...(patch.description !== undefined ? { description: clean(patch.description) } : {}), ...(patch.ageGroup !== undefined ? { ageGroup: clean(patch.ageGroup) } : {}),
        ...(patch.iconType ? { iconType: patch.iconType } : {}), ...(patch.status ? { status: patch.status } : {}),
      });
      await audit.append(auditFrom(actor, { action: 'milestone.update', entityType: 'milestone', entityId: id, before: { title: before.title, status: before.status }, after: { title: patch.title ?? before.title, status: patch.status ?? before.status } }));
    });
  }

  // ---- reading (BM-07, BM-08) -------------------------------------------------

  private async coachOf(actor: ActorContext): Promise<{ id: string }> {
    const coach = await this.repos.coaches.findByUserId(actor.userId);
    if (!coach) throw new ForbiddenError();
    return coach;
  }

  private thisQuarter(): { start: string; end: string } {
    return quarterRange(periodOf(todayIst(this.deps.clock.now())));
  }

  /** BM-08. A coach sees the children of a batch they teach this quarter. */
  private async assertMayRead(actor: ActorContext, childId: string): Promise<void> {
    if (actor.role === 'ADMIN' || actor.role === 'SUPER_COACH') return;
    if (actor.role === 'PARENT') {
      if (await this.repos.family.isGuardian(actor.userId, childId)) return; // BM-09
      throw new ForbiddenError();
    }
    if (actor.role !== 'COACH') throw new ForbiddenError();
    const coach = await this.coachOf(actor);
    const range = this.thisQuarter();
    for (const b of await this.repos.achievements.activeBatches(childId)) {
      if (await this.repos.evaluations.teachesBatch(coach.id, b.batchId, range.start, range.end)) return;
    }
    throw new ForbiddenError();
  }

  async pathway(actor: ActorContext, childId: string): Promise<ChildPathway> {
    const { achievements } = this.repos;
    const child = await achievements.child(childId);
    if (!child) throw new NotFoundError('Child', childId);
    await this.assertMayRead(actor, childId);
    const forParent = actor.role === 'PARENT';
    const programIds = [...new Set((await achievements.activeBatches(childId)).map((b) => b.programId))];
    const [progress, standing] = await Promise.all([achievements.progressOf(childId), achievements.standingFor(childId)]);
    const pct = new Map(progress.map((p) => [p.badgeId, p.progressPct]));

    const badges = (await Promise.all(programIds.map((programId) => achievements.listBadges({ programId, activeOnly: true })))).flat().map((b) => {
      const mine = standing.filter((s) => s.badgeId === b.id);
      const done = mine.find((s) => s.status === 'CONFIRMED');
      const open = !forParent && mine.some((s) => s.status === 'SUBMITTED'); // BM-09: a parent sees only what is confirmed
      const progressPct = done ? 100 : (pct.get(b.id) ?? 0);
      const state = done ? 'COMPLETED' : open ? 'READY_FOR_ASSESSMENT' : progressPct > 0 ? 'IN_PROGRESS' : 'LOCKED'; // BM-07
      return { ...b, state, progressPct, completedAt: done?.reviewedAt ?? null, confirmation: confirmationOf(done) } as const;
    });
    const milestoneLists = await Promise.all(programIds.map((programId) => achievements.listMilestones({ programId, activeOnly: true })));
    const seen = new Set<string>();
    const milestones = milestoneLists.flat().filter((m) => !seen.has(m.id) && seen.add(m.id)).map((m) => {
      const mine = standing.filter((s) => s.milestoneId === m.id);
      const done = mine.find((s) => s.status === 'CONFIRMED');
      return { ...m, achieved: Boolean(done), pending: !forParent && mine.some((s) => s.status === 'SUBMITTED'), achievedAt: done?.reviewedAt ?? null, confirmation: confirmationOf(done) };
    });
    return {
      child, badges, milestones,
      overallPct: badges.length === 0 ? null : Math.round((badges.filter((b) => b.state === 'COMPLETED').length / badges.length) * 100),
    };
  }

  async list(actor: ActorContext, filter: AchievementFilter): Promise<AchievementView[]> {
    if (actor.role === 'COACH') return this.repos.achievements.listAchievements({ ...filter, coachId: (await this.coachOf(actor)).id });
    if (actor.role === 'PARENT') throw new ForbiddenError();
    return this.repos.achievements.listAchievements(filter);
  }

  // ---- the coach acts (BM-02 to BM-05) -----------------------------------------------

  /** BM-02: the child is in the batch, the coach teaches it, and the item belongs to its program. Returns the coach id and the batch's program. */
  private async assertCoachScope(coachId: string, childId: string, batchId: string): Promise<string> {
    const range = this.thisQuarter();
    if (!(await this.repos.evaluations.isEnrolled(childId, batchId)) || !(await this.repos.evaluations.teachesBatch(coachId, batchId, range.start, range.end))) {
      throw new BusinessRuleError('NOT_YOUR_CHILD', 'You can act only for children in the batches you coach.');
    }
    const programId = await this.repos.achievements.batchProgram(batchId);
    if (!programId) throw new NotFoundError('Batch', batchId);
    return programId;
  }

  setProgress(actor: ActorContext, input: { childId: string; batchId: string; badgeId: string; progressPct: number }): Promise<void> {
    return this.deps.uow.run(async ({ achievements, coaches, audit }) => {
      const coach = await coaches.findByUserId(actor.userId);
      if (!coach) throw new ForbiddenError();
      const programId = await this.assertCoachScope(coach.id, input.childId, input.batchId);
      const badge = await achievements.findBadge(input.badgeId);
      if (!badge || badge.status !== 'ACTIVE') throw new NotFoundError('Badge', input.badgeId);
      if (badge.programId !== programId) throw new BusinessRuleError('NOT_IN_PROGRAM', 'That badge is not part of this batch\'s program.');
      if (!Number.isInteger(input.progressPct) || input.progressPct < 0 || input.progressPct > 100 || input.progressPct % 5 !== 0) throw new BusinessRuleError('BAD_PROGRESS', 'Progress is 0 to 100 in steps of 5.'); // BM-03
      if (await achievements.hasStanding(input.childId, 'BADGE', input.badgeId, 'CONFIRMED')) throw new BusinessRuleError('ALREADY_ACHIEVED', 'This badge is already completed.');
      const before = (await achievements.progressOf(input.childId)).find((p) => p.badgeId === input.badgeId)?.progressPct ?? 0;
      await achievements.setProgress(input.childId, input.badgeId, input.progressPct, actor.userId);
      await audit.append(auditFrom(actor, { action: 'badge_progress.set', entityType: 'child', entityId: input.childId, before: { badgeId: input.badgeId, progressPct: before }, after: { badgeId: input.badgeId, progressPct: input.progressPct } }));
    });
  }

  submit(actor: ActorContext, input: SubmitInput): Promise<string> {
    return this.deps.uow.run(async ({ achievements, coaches, audit }) => {
      const coach = await coaches.findByUserId(actor.userId);
      if (!coach) throw new ForbiddenError();
      const programId = await this.assertCoachScope(coach.id, input.childId, input.batchId);
      if (input.sessionDate > todayIst(this.deps.clock.now())) throw new BusinessRuleError('FUTURE_SESSION_DATE', 'The session date cannot be in the future.'); // BM-04
      const demonstrated = (input.demonstrated ?? []).map((d) => d.trim()).filter(Boolean);

      let name: string;
      if (input.kind === 'BADGE') {
        const badge = await achievements.findBadge(input.itemId);
        if (!badge || badge.status !== 'ACTIVE') throw new NotFoundError('Badge', input.itemId);
        if (badge.programId !== programId) throw new BusinessRuleError('NOT_IN_PROGRAM', 'That badge is not part of this batch\'s program.');
        if (demonstrated.length === 0) throw new BusinessRuleError('DEMONSTRATED_REQUIRED', 'Tick at least one thing the child showed.');
        name = badge.name;
      } else {
        const milestone = await achievements.findMilestone(input.itemId);
        if (!milestone || milestone.status !== 'ACTIVE') throw new NotFoundError('Milestone', input.itemId);
        if (milestone.programId !== null && milestone.programId !== programId) throw new BusinessRuleError('NOT_IN_PROGRAM', 'That milestone is not part of this batch\'s program.');
        name = milestone.title;
      }
      if (await achievements.hasStanding(input.childId, input.kind, input.itemId, 'CONFIRMED')) throw new BusinessRuleError('ALREADY_ACHIEVED', 'This has already been confirmed for the child.'); // BM-05
      if (await achievements.hasStanding(input.childId, input.kind, input.itemId, 'SUBMITTED')) throw new BusinessRuleError('ALREADY_SUBMITTED', 'This is already waiting for the Super Coach.');

      const id = await achievements.create({
        kind: input.kind, childId: input.childId, badgeId: input.kind === 'BADGE' ? input.itemId : null, milestoneId: input.kind === 'MILESTONE' ? input.itemId : null,
        batchId: input.batchId, coachId: coach.id, sessionDate: input.sessionDate, evidenceNotes: clean(input.evidenceNotes), demonstrated, submittedAt: this.deps.clock.now(),
      });
      await audit.append(auditFrom(actor, { action: 'achievement.submit', entityType: 'child_achievement', entityId: id, after: { kind: input.kind, childId: input.childId, item: name, sessionDate: input.sessionDate } }));
      return id;
    });
  }

  // ---- the Super Coach decides (BM-06) ---------------------------------------------------

  decide(actor: ActorContext, id: string, input: { decision: 'CONFIRM' | 'RETURN' | 'REJECT'; note?: string | undefined }): Promise<{ status: 'CONFIRMED' | 'RETURNED' | 'REJECTED' }> {
    return this.deps.uow.run(async ({ achievements, audit }) => {
      const row = await achievements.findAchievement(id);
      if (!row) throw new NotFoundError('Achievement', id);
      if (row.status !== 'SUBMITTED') throw new BusinessRuleError('ACHIEVEMENT_NOT_PENDING', 'Only a submitted item can be decided.');
      const note = clean(input.note);
      if (input.decision !== 'CONFIRM' && !note) throw new BusinessRuleError('NOTE_REQUIRED', 'Say why.');
      const status = input.decision === 'CONFIRM' ? 'CONFIRMED' : input.decision === 'RETURN' ? 'RETURNED' : 'REJECTED';
      await achievements.review(id, { status, reviewedBy: actor.userId, reviewedAt: this.deps.clock.now(), note });
      await audit.append(auditFrom(actor, { action: `achievement.${status.toLowerCase()}`, entityType: 'child_achievement', entityId: id, before: { status: 'SUBMITTED' }, after: { status, item: row.item.name, childId: row.child.id, note } }));
      return { status };
    });
  }
}
