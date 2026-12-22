import type { IdempotencyRequest } from '../../db/idempotency.js';
import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, CodedConflictError, ForbiddenError, NotFoundError } from '../../core/errors.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { todayIst } from '../../lib/time-ist.js';
import { auditFrom } from '../audit/audit.repository.js';
import { LEAVE_REMOVAL } from '../assignments/assignment.types.js';
import type { LeaveFilter, LeaveHalf, LeaveStatus, LeaveType, LeaveView } from './leave.types.js';

export type LeaveRepos = Pick<Repositories, 'leaves' | 'coaches' | 'assignments' | 'audit' | 'events'>;

export interface LeaveInput {
  /** LV-08: the Super Coach may ask on a coach's behalf; without it, the leave is the asker's own. */
  coachId?: string | undefined;
  dateFrom: string;
  dateTo: string;
  leaveType: LeaveType;
  half?: LeaveHalf | undefined;
  reason: string;
}

/** R2-06: what the audit log keeps of a leave: dates and type, and whether a reason was given, never its text. */
function leaveAudit(leave: { dateFrom: string; dateTo: string; leaveType: LeaveType; half?: LeaveHalf | null | undefined; reason?: string | null | undefined }) {
  return { dateFrom: leave.dateFrom, dateTo: leave.dateTo, leaveType: leave.leaveType, half: leave.half ?? null, reasonGiven: Boolean(leave.reason?.trim()) };
}

const NOT_PENDING = 'This leave request has already moved on. Refresh and check its status.';

/**
 * Coach leave (COACH-04, BR-24, BR-25). Either the Super Coach or the Admin gives the final answer (changed from two-step approval
 * on the user's request, 2026-12-18): the Super Coach approves, rejects, returns, or recommends it to the Admin; the Admin approves or
 * rejects a pending leave at either step. Nobody decides their own leave.
 *  LV-01 A coach requests leave from today onwards; a half day is a single day with MORNING or EVENING.
 *  LV-02 A new request may not overlap the coach's other live leave (pending, returned or approved).
 *  LV-03 Super Coach review of a leave waiting for them: APPROVE ends it approved; RECOMMEND sends it to the Admin; RETURN (comment required)
 *        hands it back to the coach; REJECT (comment required) ends it.
 *  LV-04 A returned leave can be edited by its coach and goes back to the Super Coach.
 *  LV-05 Admin decision on a leave waiting for the Super Coach or recommended to the Admin: APPROVE, or REJECT (comment required).
 *  LV-06 A coach cancels their own leave until it is over for them: pending and returned any time, approved only before it starts.
 *  LV-07 Approved leave takes the coach off the assignment list for those dates (BR-24) and off their classes there that have not started;
 *        those classes wait for a replacement and the Super Coach is told.
 *  LV-08 The Super Coach asks for leave for a coach, or for themself if they have a coach profile; it then waits for review like any other.
 *  LV-09 Nobody reviews or decides a leave of their own coach profile.
 */
export class LeaveService {
  constructor(private readonly deps: { uow: UnitOfWork<LeaveRepos>; clock: Clock }) {}

  private get repos(): LeaveRepos {
    return this.deps.uow.repos;
  }

  private async ownCoachId(actor: ActorContext): Promise<string> {
    const coach = await this.repos.coaches.findByUserId(actor.userId);
    if (!coach) throw new ForbiddenError();
    return coach.id;
  }

  /** LV-09. */
  private async refuseOwn(actor: ActorContext, coachId: string): Promise<void> {
    const own = await this.repos.coaches.findByUserId(actor.userId);
    if (own && own.id === coachId) throw new ForbiddenError('You cannot decide your own leave.');
  }

  /**
   * LV-07: approved leave takes the coach off their classes that have not started yet inside it (a half day frees the whole day,
   * like BR-24). The classes then wait for a replacement; the Super Coach is told. Returns how many classes were freed.
   */
  private async approved(repos: LeaveRepos, actor: ActorContext, leave: { coachId: string; dateFrom: string; dateTo: string }, id: string): Promise<number> {
    const now = this.deps.clock.now();
    const freed = (await repos.assignments.list({ from: leave.dateFrom, to: leave.dateTo, coachId: leave.coachId }))
      .filter((a) => a.session.status === 'SCHEDULED' && a.session.startAt > now);
    if (freed.length === 0) return 0;
    await repos.assignments.remove(freed.map((a) => a.id), { at: now, by: actor.userId, reason: LEAVE_REMOVAL });
    await repos.audit.append(auditFrom(actor, { action: 'coach_assignment.remove_for_leave', entityType: 'coach_leave', entityId: id, after: { coachId: leave.coachId, sessions: freed.map((a) => a.session.id) }, reason: LEAVE_REMOVAL }));
    await repos.events.append('LEAVE_CONFLICT', { leaveId: id, coachId: leave.coachId, from: leave.dateFrom, to: leave.dateTo, assignments: freed.length });
    return freed.length;
  }

  /** Coaches see their own leave, the Super Coach and Admin see everyone's. */
  async list(actor: ActorContext, filter: LeaveFilter): Promise<LeaveView[]> {
    const own = actor.role === 'COACH' ? await this.ownCoachId(actor) : null;
    return this.repos.leaves.list({ ...filter, ...(own ? { coachId: own } : {}) });
  }

  /** Who is away on which days (approved leave only). */
  calendar(from: string, to: string): Promise<LeaveView[]> {
    return this.repos.leaves.list({ status: 'APPROVED', from, to });
  }

  /** LV-01, LV-02, LV-08. */
  request(actor: ActorContext, input: LeaveInput, idempotency?: IdempotencyRequest): Promise<string> {
    return this.deps.uow.run(async ({ leaves, coaches, audit, events }) => {
      const own = await coaches.findByUserId(actor.userId);
      const forOther = Boolean(input.coachId && input.coachId !== own?.id);
      if (forOther && actor.role !== 'SUPER_COACH') throw new ForbiddenError();
      const coach = forOther ? await coaches.findById(input.coachId!) : own;
      if (!coach) {
        if (forOther) throw new NotFoundError('Coach', input.coachId!);
        throw new BusinessRuleError('NO_COACH_PROFILE', 'You have no coach profile to take leave on. Ask the Admin to add one.');
      }
      if (forOther && coach.status !== 'ACTIVE') throw new BusinessRuleError('COACH_INACTIVE', 'This coach is not active.');
      this.validate(input);
      const whose = forOther ? 'This coach already has' : 'You already have';
      if (await leaves.overlapping(coach.id, input.dateFrom, input.dateTo)) throw new CodedConflictError('LEAVE_OVERLAP', `${whose} leave on some of these days.`);
      const id = await leaves.create({ coachId: coach.id, dateFrom: input.dateFrom, dateTo: input.dateTo, leaveType: input.leaveType, half: input.leaveType === 'HALF_DAY' ? (input.half ?? null) : null, reason: input.reason.trim() });
      await audit.append(auditFrom(actor, { action: 'coach_leave.request', entityType: 'coach_leave', entityId: id, after: { ...leaveAudit(input), ...(forOther ? { onBehalfOf: coach.id } : {}) } }));
      await events.append('LEAVE_REQUESTED', { leaveId: id, coachId: coach.id, from: input.dateFrom, to: input.dateTo });
      return id;
    }, idempotency);
  }

  private validate(input: LeaveInput): void {
    if (input.dateTo < input.dateFrom) throw new BusinessRuleError('BAD_DATES', 'The last day cannot be before the first day.');
    if (input.dateFrom < todayIst(this.deps.clock.now())) throw new BusinessRuleError('LEAVE_IN_PAST', 'Leave can only start today or later.');
    if (input.leaveType === 'HALF_DAY' && (input.dateFrom !== input.dateTo || !input.half)) throw new BusinessRuleError('BAD_HALF_DAY', 'A half day is one day, morning or evening.');
  }

  /** LV-04. */
  resubmit(actor: ActorContext, id: string, input: LeaveInput): Promise<void> {
    return this.deps.uow.run(async ({ leaves, audit }) => {
      const leave = await leaves.find(id);
      if (!leave) throw new NotFoundError('Leave request', id);
      if (leave.coachId !== (await this.ownCoachId(actor))) throw new ForbiddenError();
      if (leave.status !== 'RETURNED') throw new CodedConflictError('LEAVE_NOT_RETURNED', 'Only a returned request can be edited.');
      this.validate(input);
      if (await leaves.overlapping(leave.coachId, input.dateFrom, input.dateTo, id)) throw new CodedConflictError('LEAVE_OVERLAP', 'You already have leave on some of these days.');
      await leaves.rewrite(id, { dateFrom: input.dateFrom, dateTo: input.dateTo, leaveType: input.leaveType, half: input.leaveType === 'HALF_DAY' ? (input.half ?? null) : null, reason: input.reason.trim() });
      if (!(await leaves.transition(id, ['RETURNED'], { status: 'PENDING_SUPER_COACH' }))) throw new CodedConflictError('LEAVE_NOT_RETURNED', NOT_PENDING);
      await audit.append(auditFrom(actor, { action: 'coach_leave.resubmit', entityType: 'coach_leave', entityId: id, before: { ...leaveAudit(leave), status: leave.status }, after: leaveAudit(input) }));
    });
  }

  /** LV-03, LV-07, LV-09. Returns how many classes the approval took the coach off. */
  review(actor: ActorContext, id: string, decision: { decision: 'APPROVE' | 'RECOMMEND' | 'RETURN' | 'REJECT'; comment?: string | undefined }): Promise<{ conflicts: number }> {
    return this.deps.uow.run(async (repos) => {
      const { leaves, audit, events } = repos;
      const leave = await leaves.find(id);
      if (!leave) throw new NotFoundError('Leave request', id);
      await this.refuseOwn(actor, leave.coachId);
      if (leave.status !== 'PENDING_SUPER_COACH') throw new CodedConflictError('LEAVE_NOT_PENDING', NOT_PENDING);
      const comment = decision.comment?.trim() || null;
      if ((decision.decision === 'RETURN' || decision.decision === 'REJECT') && !comment) throw new BusinessRuleError('REASON_REQUIRED', 'Add a comment so the coach knows why.');
      const next: LeaveStatus = { APPROVE: 'APPROVED', RECOMMEND: 'PENDING_ADMIN', RETURN: 'RETURNED', REJECT: 'REJECTED_BY_SUPER_COACH' }[decision.decision] as LeaveStatus;
      if (!(await leaves.transition(id, ['PENDING_SUPER_COACH'], { status: next, scActorId: actor.userId, scAt: this.deps.clock.now(), scComment: comment }))) {
        throw new CodedConflictError('LEAVE_NOT_PENDING', NOT_PENDING);
      }
      const conflicts = next === 'APPROVED' ? await this.approved(repos, actor, leave, id) : 0;
      await audit.append(auditFrom(actor, { action: `coach_leave.${decision.decision.toLowerCase()}`, entityType: 'coach_leave', entityId: id, before: { status: leave.status }, after: { status: next, ...(next === 'APPROVED' ? { conflicts } : {}) }, reason: comment }));
      await events.append('LEAVE_DECISION', { leaveId: id, coachId: leave.coachId, status: next, step: 'SUPER_COACH' });
      return { conflicts };
    });
  }

  /** LV-05, LV-07, LV-09. Returns how many classes the approval took the coach off. */
  decide(actor: ActorContext, id: string, decision: { decision: 'APPROVE' | 'REJECT'; comment?: string | undefined }): Promise<{ conflicts: number }> {
    return this.deps.uow.run(async (repos) => {
      const { leaves, audit, events } = repos;
      const leave = await leaves.find(id);
      if (!leave) throw new NotFoundError('Leave request', id);
      await this.refuseOwn(actor, leave.coachId);
      const pending: LeaveStatus[] = ['PENDING_SUPER_COACH', 'PENDING_ADMIN'];
      if (!pending.includes(leave.status)) throw new CodedConflictError('LEAVE_NOT_PENDING', NOT_PENDING);
      const approve = decision.decision === 'APPROVE';
      const comment = decision.comment?.trim() || null;
      if (!approve && !comment) throw new BusinessRuleError('REASON_REQUIRED', 'Say why the leave is rejected.');
      const status: LeaveStatus = approve ? 'APPROVED' : 'REJECTED';
      if (!(await leaves.transition(id, pending, { status, adminActorId: actor.userId, adminAt: this.deps.clock.now(), adminComment: comment }))) {
        throw new CodedConflictError('LEAVE_NOT_PENDING', NOT_PENDING);
      }
      const conflicts = approve ? await this.approved(repos, actor, leave, id) : 0;
      await audit.append(auditFrom(actor, { action: approve ? 'coach_leave.approve' : 'coach_leave.reject', entityType: 'coach_leave', entityId: id, before: { status: leave.status }, after: { status, conflicts }, reason: comment }));
      await events.append('LEAVE_DECISION', { leaveId: id, coachId: leave.coachId, status, step: 'ADMIN' });
      return { conflicts };
    });
  }

  /** LV-06. */
  cancel(actor: ActorContext, id: string): Promise<void> {
    return this.deps.uow.run(async ({ leaves, audit, events }) => {
      const leave = await leaves.find(id);
      if (!leave) throw new NotFoundError('Leave request', id);
      if (leave.coachId !== (await this.ownCoachId(actor))) throw new ForbiddenError();
      const from: LeaveStatus[] = ['PENDING_SUPER_COACH', 'RETURNED', 'PENDING_ADMIN', 'APPROVED'];
      if (!from.includes(leave.status)) throw new CodedConflictError('LEAVE_CLOSED', 'This leave request is already closed.');
      if (leave.status === 'APPROVED' && leave.dateFrom <= todayIst(this.deps.clock.now())) throw new BusinessRuleError('LEAVE_STARTED', 'Approved leave can only be cancelled before it starts.');
      if (!(await leaves.transition(id, from, { status: 'CANCELLED' }))) throw new CodedConflictError('LEAVE_CLOSED', NOT_PENDING);
      await audit.append(auditFrom(actor, { action: 'coach_leave.cancel', entityType: 'coach_leave', entityId: id, before: { status: leave.status }, after: { status: 'CANCELLED' } }));
      await events.append('LEAVE_CANCELLED', { leaveId: id, coachId: leave.coachId, wasApproved: leave.status === 'APPROVED' });
    });
  }
}
