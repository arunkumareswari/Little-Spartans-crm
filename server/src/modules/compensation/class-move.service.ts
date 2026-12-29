import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, CodedConflictError, NotFoundError } from '../../core/errors.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { todayIst } from '../../lib/time-ist.js';
import { auditFrom } from '../audit/audit.repository.js';
import type { MovableEnrolment, MoveClass, MoveView } from './class-move.repository.js';

export type ClassMoveRepos = Pick<Repositories, 'locks' | 'classMoves' | 'compensation' | 'audit'>;

const LOOKAHEAD_DAYS = 60;
const clashes = (a: { startAt: Date; endAt: Date }, b: { startAt: Date; endAt: Date }) => a.startAt < b.endAt && b.startAt < a.endAt;

/**
 * One class at another location (Admin and Super Coach). The kid keeps their batch and plan; for one date they attend the same
 * program at another location, at that location's own class time, and attendance is taken there.
 *  MV-01 The class left is a coming class of the kid's own batch with no mark yet.
 *  MV-02 The class taken is a coming class of the same program at another location, before the plan ends, with a free seat,
 *        and not at the time of another class of the kid.
 *  MV-03 Either can be undone while neither class has started.
 */
export class ClassMoveService {
  constructor(private readonly deps: { uow: UnitOfWork<ClassMoveRepos>; clock: Clock }) {}

  private get repos(): ClassMoveRepos {
    return this.deps.uow.repos;
  }

  findKids(search: string): Promise<MovableEnrolment[]> {
    return this.repos.classMoves.findKids(search, todayIst(this.deps.clock.now()));
  }

  list(): Promise<MoveView[]> {
    return this.repos.classMoves.list(new Date(this.deps.clock.now().getTime() - 14 * 86_400_000));
  }

  private async enrolmentOf(repos: ClassMoveRepos, id: string) {
    const e = await repos.classMoves.enrolment(id);
    if (!e) throw new NotFoundError('Enrolment', id);
    if (e.status !== 'ACTIVE') throw new BusinessRuleError('NOT_ACTIVE', 'This plan is not active.');
    return e;
  }

  /** The kid's coming classes that can be moved, and the classes elsewhere each could be moved to. */
  async options(enrolmentId: string, fromSessionId?: string): Promise<{ own: MoveClass[]; other: Array<MoveClass & { seatsLeft: number }> }> {
    const repos = this.repos;
    const e = await this.enrolmentOf(repos, enrolmentId);
    const now = this.deps.clock.now();
    const today = todayIst(now);
    const own = await repos.classMoves.ownClasses(e.batch.id, e.startDate > today ? e.startDate : today, e.endDate, now);
    const ids = own.map((c) => c.sessionId);
    const [marked, moves] = await Promise.all([repos.classMoves.markedOf(e.child.id, ids), repos.classMoves.liveFor(e.child.id)]);
    const movable = own.filter((c) => !marked.has(c.sessionId) && !moves.some((m) => m.fromSessionId === c.sessionId));
    const from = movable.find((c) => c.sessionId === fromSessionId);
    if (!from) return { own: movable, other: [] };

    const ahead = new Date(new Date(`${today}T00:00:00Z`).getTime() + LOOKAHEAD_DAYS * 86_400_000).toISOString().slice(0, 10);
    const maxDate = e.endDate < ahead ? e.endDate : ahead;
    const [candidates, busy] = await Promise.all([
      repos.compensation.candidates({ minStart: now, maxDate }),
      repos.compensation.busy(e.child.id, today, maxDate),
    ]);
    const mine = busy.filter((b) => b.sessionId !== from.sessionId);
    const other = candidates
      .filter((c) => c.program.id === e.program.id && c.center.id !== e.center.id && c.sessionDate >= e.startDate && c.taken < c.batch.capacity && !mine.some((b) => b.sessionId === c.sessionId || clashes(c, b)))
      .map((c) => ({ sessionId: c.sessionId, sessionDate: c.sessionDate, startAt: c.startAt, endAt: c.endAt, status: 'SCHEDULED', batch: { id: c.batch.id, name: c.batch.name }, center: c.center, program: { id: c.program.id, name: c.program.name }, coaches: c.coaches, seatsLeft: c.batch.capacity - c.taken }));
    return { own: movable, other };
  }

  move(actor: ActorContext, input: { enrolmentId: string; fromSessionId: string; toSessionId: string }): Promise<{ id: string }> {
    return this.deps.uow.run(async (repos) => {
      const target = await repos.compensation.candidate(input.toSessionId);
      if (!target) throw new BusinessRuleError('SESSION_NOT_AVAILABLE', 'That class is not open.');
      await repos.locks.batch(target.batch.id); // then count again, so a seat taken meanwhile is seen
      const { own, other } = await this.optionsIn(repos, input.enrolmentId, input.fromSessionId);
      if (!own.some((c) => c.sessionId === input.fromSessionId)) throw new BusinessRuleError('CLASS_NOT_MOVABLE', 'That class has started, is marked or is already moved.');
      if (!other.some((c) => c.sessionId === input.toSessionId)) throw new BusinessRuleError('SESSION_NOT_AVAILABLE', 'That class is full, clashes with another class or is not of the same program elsewhere.');
      const e = await this.enrolmentOf(repos, input.enrolmentId);
      const id = await repos.classMoves.create({ childId: e.child.id, enrolmentId: e.enrolmentId, fromSessionId: input.fromSessionId, toSessionId: input.toSessionId, by: actor.userId });
      await repos.audit.append(auditFrom(actor, { action: 'class.move', entityType: 'class_move', entityId: id, after: { childId: e.child.id, ...input } }));
      return { id };
    });
  }

  private optionsIn(repos: ClassMoveRepos, enrolmentId: string, fromSessionId: string) {
    return new ClassMoveService({ uow: { repos, run: (work) => work(repos) }, clock: this.deps.clock }).options(enrolmentId, fromSessionId);
  }

  cancel(actor: ActorContext, id: string): Promise<void> {
    return this.deps.uow.run(async (repos) => {
      const move = await repos.classMoves.find(id);
      if (!move) throw new NotFoundError('Class change', id);
      const now = this.deps.clock.now();
      if (move.fromSession.startAt <= now || move.toSession.startAt <= now) throw new BusinessRuleError('SESSION_STARTED', 'One of the two classes has already started.');
      if (!(await repos.classMoves.cancel(id, actor.userId, now))) throw new CodedConflictError('ALREADY_CANCELLED', 'This change was already undone.');
      await repos.audit.append(auditFrom(actor, { action: 'class.move.cancel', entityType: 'class_move', entityId: id, before: { childId: move.childId } }));
    });
  }
}
