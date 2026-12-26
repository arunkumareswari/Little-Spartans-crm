import type { DemoStatus } from '@prisma/client';
import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, CodedConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../core/errors.js';
import { maskPhone } from '../../lib/phone.js';
import type { ConfirmedChange, Page } from '../../core/pagination.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { isUniqueViolation } from '../../lib/prisma.js';
import { addDays, istDateTimeToUtc, todayIst } from '../../lib/time-ist.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { CenterRepository } from '../centers/center.repository.js';
import type { DomainEventRepository } from '../events/domain-event.repository.js';
import { inAgeBand } from '../kids/age.js';
import type { UserRepository } from '../identity/identity.repository.js';
import type { ProgramRepository } from '../programs/program.repository.js';
import type { DemoBooking, DemoFilter, DemoOpening, DemoRepository } from './demo.repository.js';
import { DEMO_SEQUENCE, formatDemoCode } from './lead-code.js';
import { isOpenStage } from './lead-rules.js';
import type { Lead, LeadRepository } from './lead.repository.js';

/** D-10, D-11: a coach's demo is one given to them, or one in a class they take. */
const isTheirs = (demo: DemoBooking, userId: string): boolean => demo.coachId === userId || demo.classCoaches.some((c) => c.id === userId);

/** 30 months is "2.5", 36 is "3": an age band edge in years, the way a person says it. */
const yearsLabel = (months: number): string => String(Number((months / 12).toFixed(1)));

type DemoRepos = {
  leads: LeadRepository;
  demos: DemoRepository;
  centers: CenterRepository;
  programs: ProgramRepository;
  audit: AuditRepository;
  events: DomainEventRepository;
  users: UserRepository;
};

export interface BookDemoInput {
  leadId: string;
  centerId: string;
  programId: string;
  demoDate: string;
  startTime: string;
  childName?: string | undefined;
  childAgeMonths?: number | undefined;
}

export type DemoSlotInput = Omit<BookDemoInput, 'leadId'>;

export interface CancelDemoInput extends ConfirmedChange {
  /** "Lost demo request": the parent does not want the demo, so the lead is marked Lost too (D-06). */
  loseLead: boolean;
}

export interface MarkDemoInput {
  outcome: 'ATTENDED' | 'NO_SHOW';
  confirm?: boolean | undefined;
  reason?: string | undefined;
}

/**
 * Demo bookings (DEMO-02, DEMO-03, DEMO-06). Admin books and marks; Module 5 will call `mark()`
 * from the coach attendance sheet. Every change keeps the lead stage in step (LLD 3.1) in one transaction.
 */
export class DemoService {
  constructor(
    private readonly uow: UnitOfWork<DemoRepos>,
    private readonly clock: Clock,
  ) {}

  /** D-10, D-11: a coach sees only the demos of their classes and the ones given to them, with the parent's number masked. */
  async list(filter: DemoFilter, actor?: ActorContext): Promise<Page<DemoBooking>> {
    if (actor?.role !== 'COACH') return this.uow.repos.demos.list(filter);
    const page = await this.uow.repos.demos.list({ ...filter, coachId: actor.userId });
    return { ...page, items: page.items.map((d) => ({ ...d, phoneE164: maskPhone(d.phoneE164) })) };
  }

  /**
   * D-10, R2-01: a coach reads only their own demos, with the parent's number masked. Any other
   * demo answers 404, exactly like an unknown id, so a coach cannot probe which ids exist.
   * The Admin and the Super Coach see every demo in full.
   */
  async get(id: string, actor: ActorContext): Promise<DemoBooking> {
    const demo = await this.uow.repos.demos.findById(id);
    if (!demo) throw new NotFoundError('Demo', id);
    if (actor.role !== 'COACH') return demo;
    if (!isTheirs(demo, actor.userId)) throw new NotFoundError('Demo', id);
    return { ...demo, phoneE164: maskPhone(demo.phoneE164) };
  }

  /** D-01, D-02. */
  /**
   * The times a parent can come for a demo: the upcoming classes of the centre's active batches for this program.
   * A batch of 24, 30 or fewer classes simply contributes that many dates. Holidays and cancelled classes are not listed.
   */
  openings(query: { centerId: string; programId: string; days: number }): Promise<DemoOpening[]> {
    const now = this.clock.now();
    return this.uow.repos.demos.openings({
      centerId: query.centerId,
      programId: query.programId,
      after: now,
      toDate: addDays(todayIst(now), query.days),
    });
  }

  book(actor: ActorContext, input: BookDemoInput): Promise<DemoBooking> {
    return this.guardRace(() =>
      this.uow.run(async (repos) => {
        const lead = await this.requireLead(repos, input.leadId);
        if (!isOpenStage(lead.stage)) {
          throw new BusinessRuleError('LEAD_NOT_OPEN', `This lead is ${lead.stage.toLowerCase()}. Reopen it before booking a demo.`);
        }
        if (await repos.demos.findLiveForLead(lead.id)) {
          throw new CodedConflictError('DEMO_ALREADY_BOOKED', 'This lead already has a demo booked. Reschedule or cancel it first.'); // D-02
        }
        if ((await repos.demos.listByLead(lead.id)).length > 0) {
          throw new CodedConflictError('DEMO_ALREADY_EXISTS', 'This lead already had a demo. Reschedule it to book another day.'); // one booking per lead
        }
        const demo = await this.createBooking(repos, actor, lead, input);
        await this.afterBooking(repos, actor, lead, demo, 'demo.book');
        return demo;
      }),
    );
  }

  /**
   * D-03: the parent could not come (or did not) and picks another day. The SAME booking gets the new slot (its code
   * never changes) and the reschedule count goes up, as many times as needed. Allowed while the demo is booked, or
   * after it was missed or cancelled (then it is booked again). An attended demo is done and cannot be moved.
   * The coach is cleared (the new slot may not suit them); the earlier outcome stays in the audit log.
   */
  reschedule(actor: ActorContext, id: string, input: DemoSlotInput): Promise<DemoBooking> {
    const now = this.clock.now();
    return this.guardRace(() =>
      this.uow.run(async (repos) => {
        const demo = await this.requireDemo(repos, id);
        if (demo.status === 'ATTENDED') {
          throw new BusinessRuleError('DEMO_NOT_RESCHEDULABLE', 'This demo was attended, so it cannot be rescheduled.');
        }
        const wasBooked = demo.status === 'BOOKED';
        const lead = await this.requireLead(repos, demo.leadId);
        if (!isOpenStage(lead.stage)) throw new BusinessRuleError('LEAD_NOT_OPEN', `This lead is ${lead.stage.toLowerCase()}. Reopen it before changing the demo.`);
        if (wasBooked && demo.centerId === input.centerId && demo.programId === input.programId && demo.demoDate === input.demoDate && demo.startTime === input.startTime) {
          // A repeated click or a repeated request: the demo is already there, so the reschedule count must not grow.
          throw new BusinessRuleError('DEMO_SAME_SLOT', 'The demo is already booked for this date and time. Choose a different slot.');
        }
        await this.checkSlot(repos, demo.childAgeMonths, input);
        const moved = await repos.demos.reschedule(id, input, ['BOOKED', 'NO_SHOW', 'CANCELLED']);
        if (!moved) throw new CodedConflictError('DEMO_CHANGED', 'This demo was just changed. Reload and try again.'); // D-08
        if (wasBooked) await repos.leads.touchResponse(lead.id, now, false);
        else await repos.leads.applyStage(lead.id, { stage: 'DEMO_REQUESTED', lastResponseAt: now, priorityFlag: false });
        await repos.leads.addActivity({
          leadId: lead.id,
          type: 'STAGE_CHANGE',
          body: `Demo rescheduled from ${demo.demoDate} ${demo.startTime} to ${moved.demoDate} ${moved.startTime} at ${moved.centerName}${wasBooked ? '' : ` (it was ${demo.status === 'NO_SHOW' ? 'missed' : 'cancelled'})`}.`,
          countsAsResponse: true,
          actorUserId: actor.userId,
        });
        await repos.audit.append(
          auditFrom(actor, {
            action: 'demo.reschedule',
            entityType: 'demo',
            entityId: id,
            before: { status: demo.status, centerId: demo.centerId, programId: demo.programId, demoDate: demo.demoDate, startTime: demo.startTime },
            after: { status: 'BOOKED', centerId: moved.centerId, programId: moved.programId, demoDate: moved.demoDate, startTime: moved.startTime, rescheduleCount: moved.rescheduleCount },
          }),
        );
        await repos.events.append('DEMO_RESCHEDULED', { demoId: id, leadId: lead.id });
        return moved;
      }),
    );
  }

  /** D-06: cancel a booked demo. `loseLead` = "Lost demo request". */
  cancel(actor: ActorContext, id: string, input: CancelDemoInput): Promise<DemoBooking> {
    const now = this.clock.now();
    return this.uow.run(async (repos) => {
      const demo = await this.requireDemo(repos, id);
      const cancelled = await repos.demos.transition(id, ['BOOKED'], { status: 'CANCELLED', cancelReason: input.reason });
      if (!cancelled) throw new BusinessRuleError('DEMO_NOT_CANCELLABLE', `Only a booked demo can be cancelled (this one is ${demo.status.toLowerCase()}).`); // D-08
      const lead = await this.requireLead(repos, demo.leadId);
      const stage = input.loseLead ? 'LOST' : 'CONTACTED';
      await repos.leads.applyStage(lead.id, { stage, lostReason: input.loseLead ? input.reason : null, lastResponseAt: now });
      await repos.leads.addActivity({
        leadId: lead.id,
        type: 'STAGE_CHANGE',
        body: input.loseLead ? `Demo cancelled, lead lost: ${input.reason}` : `Demo cancelled: ${input.reason}`,
        countsAsResponse: true,
        actorUserId: actor.userId,
      });
      await repos.audit.append(
        auditFrom(actor, { action: 'demo.cancel', entityType: 'demo', entityId: id, before: { status: demo.status }, after: { status: 'CANCELLED', leadStage: stage }, reason: input.reason }),
      );
      await repos.events.append('DEMO_CANCELLED', { demoId: id, leadId: lead.id });
      if (input.loseLead) await repos.events.append('LEAD_LOST', { leadId: lead.id, reason: 'DEMO_DECLINED' });
      return cancelled;
    });
  }

  /**
   * D-04, D-05: mark Attended or Did-not-attend. The first mark needs no confirmation; changing an
   * existing mark is an override and needs `{confirm, reason}`.
   */
  /** Active coaches and super coaches who can be given a demo. */
  async listCoaches(): Promise<{ id: string; fullName: string }[]> {
    const users = this.uow.repos.users;
    const pages = await Promise.all((['COACH', 'SUPER_COACH'] as const).map((role) => users.list({ page: 1, limit: 100, role, status: 'ACTIVE' })));
    const seen = new Map<string, string>();
    for (const page of pages) for (const u of page.items) seen.set(u.id, u.fullName);
    return [...seen].map(([id, fullName]) => ({ id, fullName })).sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  /** D-09: a coach can be set or cleared only while the demo is still booked. */
  assignCoach(actor: ActorContext, id: string, coachId: string | null): Promise<DemoBooking> {
    return this.uow.run(async (repos) => {
      const demo = await this.requireDemo(repos, id);
      if (demo.status !== 'BOOKED') throw new BusinessRuleError('DEMO_NOT_BOOKED', 'The coach can be changed only while the demo is booked.');
      if (coachId) {
        const coach = await repos.users.findById(coachId);
        if (!coach || coach.status !== 'ACTIVE' || !(coach.roles.includes('COACH') || coach.roles.includes('SUPER_COACH'))) {
          throw new ValidationError('Please fix the highlighted fields', [{ path: 'coachId', message: 'Choose an active coach' }]);
        }
      }
      const updated = await repos.demos.setCoach(id, coachId);
      if (!updated) throw new CodedConflictError('DEMO_CHANGED', 'This demo was just changed. Reload and try again.');
      await repos.audit.append(auditFrom(actor, { action: 'demo.coach', entityType: 'demo', entityId: id, before: { coachId: demo.coachId }, after: { coachId } }));
      return updated;
    });
  }

  mark(actor: ActorContext, id: string, input: MarkDemoInput): Promise<DemoBooking> {
    const now = this.clock.now();
    return this.uow.run(async (repos) => {
      const demo = await this.requireDemo(repos, id);
      const target: DemoStatus = input.outcome;
      const isOverride = demo.status === 'ATTENDED' || demo.status === 'NO_SHOW';
      if (actor.role === 'COACH') {
        // D-10: a coach marks only their own demos, once; a change goes through the Admin.
        if (!isTheirs(demo, actor.userId)) throw new ForbiddenError('This demo is not in one of your classes.');
        if (isOverride) throw new BusinessRuleError('ASK_ADMIN_TO_CHANGE', 'This demo is already marked. Ask the Admin to change it.');
      }
      if (demo.status === target) throw new CodedConflictError('DEMO_ALREADY_MARKED', `This demo is already marked ${target === 'ATTENDED' ? 'attended' : 'did not attend'}.`);
      if (!isOverride && demo.status !== 'BOOKED') {
        throw new BusinessRuleError('DEMO_NOT_MARKABLE', `A ${demo.status.toLowerCase()} demo cannot be marked.`);
      }
      if (isOverride && (input.confirm !== true || !input.reason || input.reason.length < 3)) {
        throw new BusinessRuleError('CONFIRMATION_REQUIRED', 'Changing a marked demo needs a confirmation and a reason.'); // D-05
      }
      if (todayIst(now) < demo.demoDate) {
        throw new BusinessRuleError('DEMO_NOT_STARTED', 'This demo has not happened yet. You can mark it on the demo day.'); // D-04
      }
      const marked = await repos.demos.transition(id, isOverride ? [demo.status] : ['BOOKED'], {
        status: target,
        markedBy: actor.userId,
        markedAt: now,
      });
      if (!marked) throw new CodedConflictError('DEMO_CHANGED', 'This demo was just changed. Reload and try again.'); // D-08

      const lead = await this.requireLead(repos, demo.leadId);
      const leadStage = target === 'ATTENDED' ? 'DEMO_ATTENDED' : 'DEMO_NO_SHOW';
      // The lead follows the demo only while it is still in a demo stage (it may already be lost or enrolled).
      if (lead.stage === 'DEMO_REQUESTED' || lead.stage === 'DEMO_ATTENDED' || lead.stage === 'DEMO_NO_SHOW') {
        await repos.leads.applyStage(lead.id, { stage: leadStage, lastResponseAt: now, priorityFlag: false });
      }
      await repos.leads.addActivity({
        leadId: lead.id,
        type: 'STAGE_CHANGE',
        body: target === 'ATTENDED' ? 'Demo attended.' : 'Demo not attended.',
        countsAsResponse: true,
        actorUserId: actor.userId,
      });
      await repos.audit.append(
        auditFrom(actor, {
          action: isOverride ? 'demo.override' : 'demo.mark',
          entityType: 'demo',
          entityId: id,
          before: { status: demo.status },
          after: { status: target },
          reason: input.reason ?? null,
        }),
      );
      await repos.events.append(target === 'ATTENDED' ? 'DEMO_ATTENDED' : 'DEMO_NO_SHOW', { demoId: id, leadId: lead.id, override: isOverride });
      // R2-01: the coach's copy carries the parent's number masked, as in the list and in GET /demos/:id.
      return actor.role === 'COACH' ? { ...marked, phoneE164: maskPhone(marked.phoneE164) } : marked;
    });
  }

  // ── helpers ────────────────────────────────────────────────────────

  /** D-01: the slot is still ahead, the centre and program are active, and the child fits the program's age band. */
  private async checkSlot(repos: DemoRepos, childAgeMonths: number, input: DemoSlotInput) {
    const now = this.clock.now();
    if (istDateTimeToUtc(input.demoDate, input.startTime) <= now) {
      throw new BusinessRuleError('DEMO_IN_PAST', 'Choose a demo date and time that is still ahead.'); // D-01
    }
    const [center, program] = await Promise.all([repos.centers.findById(input.centerId), repos.programs.findById(input.programId)]);
    if (!center || center.status !== 'ACTIVE') throw new ValidationError('Choose an active centre.');
    if (!program || program.status !== 'ACTIVE') throw new ValidationError('Choose an active program.');
    if (!inAgeBand(childAgeMonths, program)) {
      throw new BusinessRuleError('AGE_OUT_OF_BAND', `${program.name} is for ages ${yearsLabel(program.minAgeMonths)}-${yearsLabel(program.maxAgeMonths)} years. Pick a program that fits the kid.`);
    }
    return { center, program };
  }

  private async createBooking(repos: DemoRepos, actor: ActorContext, lead: Lead, input: BookDemoInput) {
    const childName = input.childName?.trim() || lead.childName;
    const childAgeMonths = input.childAgeMonths ?? lead.childAgeMonths;
    if (!childName) throw new ValidationError("Enter the kid's name.");
    if (childAgeMonths === null || childAgeMonths === undefined) throw new ValidationError("Enter the kid's age.");
    const { center, program } = await this.checkSlot(repos, childAgeMonths, input);
    return repos.demos.create({
      code: formatDemoCode(await repos.demos.nextSequence(DEMO_SEQUENCE)),
      leadId: lead.id,
      centerId: center.id,
      programId: program.id,
      demoDate: input.demoDate,
      startTime: input.startTime,
      childName,
      childAgeMonths,
      bookedVia: 'ADMIN',
      createdBy: actor.userId,
    });
  }

  private async afterBooking(repos: DemoRepos, actor: ActorContext, lead: Lead, demo: DemoBooking, action: string) {
    await repos.leads.applyStage(lead.id, { stage: 'DEMO_REQUESTED', lastResponseAt: this.clock.now(), priorityFlag: false });
    await repos.leads.addActivity({
      leadId: lead.id,
      type: 'STAGE_CHANGE',
      body: `Demo booked for ${demo.demoDate} ${demo.startTime} at ${demo.centerName} (${demo.programName}).`,
      countsAsResponse: true,
      actorUserId: actor.userId,
    });
    await repos.audit.append(
      auditFrom(actor, {
        action,
        entityType: 'demo',
        entityId: demo.id,
        before: lead.stage === 'DEMO_REQUESTED' ? undefined : { leadStage: lead.stage },
        after: { leadStage: 'DEMO_REQUESTED', centerId: demo.centerId, programId: demo.programId, demoDate: demo.demoDate, startTime: demo.startTime },
      }),
    );
    await repos.events.append('DEMO_BOOKED', { demoId: demo.id, leadId: lead.id }); // BR-05: confirmation goes out after commit
  }

  private async guardRace<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isUniqueViolation(error)) throw new CodedConflictError('DEMO_ALREADY_BOOKED', 'This lead already has a demo booked.'); // D-02 (DB index)
      throw error;
    }
  }

  private async requireLead(repos: DemoRepos, id: string): Promise<Lead> {
    const lead = await repos.leads.findById(id);
    if (!lead) throw new NotFoundError('Lead', id);
    return lead;
  }

  private async requireDemo(repos: DemoRepos, id: string): Promise<DemoBooking> {
    const demo = await repos.demos.findById(id);
    if (!demo) throw new NotFoundError('Demo', id);
    return demo;
  }
}
