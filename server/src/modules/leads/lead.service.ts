import type { IdempotencyRequest } from '../../db/idempotency.js';
import type { Gender, LeadActivityType, LeadSource } from '@prisma/client';
import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from '../../core/errors.js';
import type { Page } from '../../core/pagination.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import { isUniqueViolation } from '../../lib/prisma.js';
import { normaliseIndianMobile, maskPhone } from '../../lib/phone.js';
import { todayIst } from '../../lib/time-ist.js';
import { ageInMonths, validDob, inAgeBand } from '../kids/age.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { CenterRepository } from '../centers/center.repository.js';
import type { DomainEventRepository } from '../events/domain-event.repository.js';
import type { ProgramRepository } from '../programs/program.repository.js';
import type { DemoBooking, DemoRepository } from './demo.repository.js';
import { formatLeadCode, LEAD_SEQUENCE, DEMO_SEQUENCE, formatDemoCode } from './lead-code.js';
import { canMoveManually, daysSinceResponse, isReopen, isStale, type ManualStage } from './lead-rules.js';
import type { Lead, LeadActivity, LeadCounts, LeadEdit, LeadFilter, LeadRepository } from './lead.repository.js';

type LeadRepos = {
  leads: LeadRepository;
  demos: DemoRepository;
  centers: CenterRepository;
  programs: ProgramRepository;
  audit: AuditRepository;
  events: DomainEventRepository;
};

export type LeadView = Lead & { isStale: boolean; daysSinceResponse: number };
export interface LeadDetail extends LeadView {
  activities: LeadActivity[];
  demos: DemoBooking[];
}

export interface WebEnquiryInput {
  parentName: string;
  phone: string;
  email?: string | null | undefined;
  childName?: string | null | undefined;
  childAgeMonths?: number | null | undefined;
  childDob?: string | null | undefined;
  childGender?: Gender | null | undefined;
  programId?: string | null | undefined;
  centerId?: string | null | undefined;
  message?: string | null | undefined;
  sourceRef?: string | null | undefined;
  /** WhatsApp service messages / offers: only when the box was ticked. */
  whatsappConsent?: boolean | undefined;
  whatsappMarketingConsent?: boolean | undefined;
  /** Web form only: the class picked for the demo. */
  demoDate?: string | undefined;
  demoTime?: string | undefined;
}

type WebDemoSlot = { centerId: string; programId: string; demoDate: string; startTime: string; childName: string; childAgeMonths: number };

export interface ManualLeadInput extends Omit<WebEnquiryInput, 'demoDate' | 'demoTime'> {
  source: Exclude<LeadSource, 'WEBSITE'>;
}

export type LeadEditInput = LeadEdit & { whatsappConsent?: boolean | undefined; whatsappMarketingConsent?: boolean | undefined };

export interface StageInput {
  stage: ManualStage;
  reason?: string | undefined;
}

export interface ActivityInput {
  type: Extract<LeadActivityType, 'CALL' | 'NOTE' | 'WHATSAPP_OUT' | 'WHATSAPP_IN'>;
  body?: string | null | undefined;
  countsAsResponse: boolean;
}

/** Marks audit rows written by the system (public form, nightly job) instead of a signed-in user. */
export const SYSTEM_ACTOR = { actorUserId: null, actorRole: null } as const;

/**
 * Leads (LEAD-01..07, BR-01..04). Permission checks live in the routes; rules and audit live here.
 * Every change is one transaction: the lead, its activity, the audit row and the outbox event.
 */
export class LeadService {
  constructor(
    private readonly uow: UnitOfWork<LeadRepos>,
    private readonly clock: Clock,
  ) {}

  async list(filter: Omit<LeadFilter, 'now'>): Promise<Page<LeadView>> {
    const now = this.clock.now();
    const page = await this.uow.repos.leads.list({ ...filter, now });
    return { ...page, items: page.items.map((lead) => this.view(lead, now)) };
  }

  counts(): Promise<LeadCounts> {
    return this.uow.repos.leads.counts(this.clock.now());
  }

  async get(id: string): Promise<LeadDetail> {
    const { leads, demos } = this.uow.repos;
    const lead = await leads.findById(id);
    if (!lead) throw new NotFoundError('Lead', id);
    const [activities, bookings] = await Promise.all([leads.listActivities(id), demos.listByLead(id)]);
    return { ...this.view(lead, this.clock.now()), activities, demos: bookings };
  }

  /**
   * Public web form (LEAD-05/06, L-02, L-03). Never reveals whether the phone already existed:
   * a repeated submission silently merges into the open lead.
   */
  async captureWeb(input: WebEnquiryInput): Promise<void> {
    const phone = this.requirePhone(input.phone);
    this.checkDob(input.childDob);
    const now = this.clock.now();
    const attempt = () =>
      this.uow.run(async (repos) => {
        await this.assertRefs(repos, input);
        const slot = await this.webDemoSlot(repos, input, now); // before the phone is looked up, so an error says nothing about it
        const open = await repos.leads.findOpenByPhone(phone, input.childName);
        if (open) {
          await repos.leads.fillMissing(open.id, this.refs(input));
          // A box left empty this time does not take back consent given before.
          await repos.leads.grantWhatsappConsent(open.id, { utility: !!input.whatsappConsent, marketing: !!input.whatsappMarketingConsent }, now);
          await repos.leads.addActivity({
            leadId: open.id,
            type: 'NOTE',
            body: 'Submitted the web enquiry form again.',
            countsAsResponse: true,
            actorUserId: null,
          });
          await repos.leads.touchResponse(open.id, now);
          await repos.audit.append({ ...SYSTEM_ACTOR, action: 'lead.merge', entityType: 'lead', entityId: open.id, after: { source: 'WEBSITE', ...this.consentAudit(input, 'WEB_FORM') } });
          if (slot) await this.bookWebDemo(repos, open.id, slot, now);
          return;
        }
        const lead = await repos.leads.create({
          code: formatLeadCode(await repos.leads.nextSequence(LEAD_SEQUENCE)),
          source: 'WEBSITE',
          sourceRef: input.sourceRef,
          parentName: input.parentName,
          phoneE164: phone,
          ...this.refs(input),
          priorityFlag: true, // LEAD-06: call back on priority
          lastResponseAt: now,
          consentAt: now, // sending the form is the consent; the form says so next to its button (DPDP)
          ...this.consentDates(input, now),
          notes: input.message,
        });
        await repos.leads.addActivity({ leadId: lead.id, type: 'SYSTEM', body: 'Web enquiry form submitted.', countsAsResponse: true, actorUserId: null });
        await repos.audit.append({
          ...SYSTEM_ACTOR,
          action: 'lead.capture',
          entityType: 'lead',
          entityId: lead.id,
          after: { source: 'WEBSITE', phone: maskPhone(phone), stage: lead.stage, ...this.consentAudit(input, 'WEB_FORM') },
        });
        await repos.events.append('LEAD_CAPTURED', { leadId: lead.id, source: 'WEBSITE' });
        if (slot) await this.bookWebDemo(repos, lead.id, slot, now);
      });
    try {
      await attempt();
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      await attempt(); // two submissions raced: the second now finds the open lead and merges
    }
  }

  /** LEAD-07/08, L-04: phone, walk-in, Instagram, referral and WhatsApp leads typed in by the admin. */
  async create(actor: ActorContext, input: ManualLeadInput, idempotency?: IdempotencyRequest): Promise<Lead> {
    const phone = this.requirePhone(input.phone);
    this.checkDob(input.childDob);
    const now = this.clock.now();
    // The key stores only the id: a replay reads the lead again, with real dates.
    const { id } = await this.uow.run(async (repos) => {
      await this.assertRefs(repos, input);
      const existing = await repos.leads.findOpenByPhone(phone, input.childName);
      if (existing) {
        const who = existing.childName ? `${existing.childName} (${existing.parentName})` : existing.parentName;
        throw new ConflictError(`${who} is already an open lead with this number. Open that lead instead, or use another kid's name for a sibling.`);
      }
      const lead = await repos.leads.create({
        code: formatLeadCode(await repos.leads.nextSequence(LEAD_SEQUENCE)),
        source: input.source,
        sourceRef: input.sourceRef,
        parentName: input.parentName,
        phoneE164: phone,
        ...this.refs(input),
        priorityFlag: false,
        lastResponseAt: now,
        ...this.consentDates(input, now),
        notes: input.message,
        createdBy: actor.userId,
      });
      await repos.leads.addActivity({ leadId: lead.id, type: 'SYSTEM', body: `Lead added (${input.source}).`, countsAsResponse: true, actorUserId: actor.userId });
      await repos.audit.append(
        auditFrom(actor, { action: 'lead.create', entityType: 'lead', entityId: lead.id, after: { source: lead.source, phone: maskPhone(phone), stage: lead.stage, ...this.consentAudit(input, 'STAFF') } }),
      );
      await repos.events.append('LEAD_CAPTURED', { leadId: lead.id, source: lead.source });
      return { id: lead.id };
    }, idempotency);
    const saved = await this.uow.repos.leads.findById(id);
    if (!saved) throw new NotFoundError('Lead', id);
    return saved;
  }

  /** L-10: optimistic edit of contact and interest fields. */
  update(actor: ActorContext, id: string, version: number, input: LeadEditInput): Promise<Lead> {
    const { whatsappConsent, whatsappMarketingConsent, ...changes } = input;
    return this.uow.run(async (repos) => {
      const before = await repos.leads.findById(id);
      if (!before) throw new NotFoundError('Lead', id);
      await this.assertRefs(repos, {
        programId: changes.programInterestId,
        centerId: changes.preferredCenterId,
      });
      this.checkDob(changes.childDob);
      const now = this.clock.now();
      const edits = {
        ...changes,
        ...(changes.childDob ? { childAgeMonths: ageInMonths(changes.childDob, todayIst(now)) } : {}),
        // Still ticked keeps the date it was first given.
        ...(whatsappConsent !== undefined ? { whatsappConsentAt: whatsappConsent ? (before.whatsappConsentAt ?? now) : null } : {}),
        ...(whatsappMarketingConsent !== undefined ? { whatsappMarketingConsentAt: whatsappMarketingConsent ? (before.whatsappMarketingConsentAt ?? now) : null } : {}),
      };
      let after: Lead | null;
      try {
        after = await repos.leads.edit(id, version, edits);
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        throw new ConflictError('Another open enquiry already uses this phone number for a kid with this name.');
      }
      if (!after) throw new ConflictError('This lead was changed by someone else. Reload it and try again.'); // 409
      await repos.audit.append(
        auditFrom(actor, { action: 'lead.update', entityType: 'lead', entityId: id, after: { fields: Object.keys(input), ...(whatsappConsent !== undefined || whatsappMarketingConsent !== undefined ? this.consentAudit(input, 'STAFF') : {}) } }),
      );
      return after;
    });
  }

  /** L-07, L-09: a logged call or reply is a response; the first call clears the priority flag. */
  logActivity(actor: ActorContext, id: string, input: ActivityInput): Promise<LeadActivity> {
    const now = this.clock.now();
    return this.uow.run(async (repos) => {
      const lead = await repos.leads.findById(id);
      if (!lead) throw new NotFoundError('Lead', id);
      const activity = await repos.leads.addActivity({
        leadId: id,
        type: input.type,
        body: input.body ?? null,
        countsAsResponse: input.countsAsResponse,
        actorUserId: actor.userId,
      });
      if (input.countsAsResponse) await repos.leads.touchResponse(id, now, input.type === 'CALL');
      else if (input.type === 'CALL') await repos.leads.touchResponse(id, lead.lastResponseAt, true);
      if (input.type === 'CALL' && lead.stage === 'NEW') await repos.leads.applyStage(id, { stage: 'CONTACTED' });
      await repos.audit.append(auditFrom(actor, { action: 'lead.activity', entityType: 'lead', entityId: id, after: { type: input.type, countsAsResponse: input.countsAsResponse } }));
      return activity;
    });
  }

  /** L-08: CONTACTED, CLOSED, LOST or reopen. A live demo is cancelled when the lead is closed or lost. */
  changeStage(actor: ActorContext, id: string, input: StageInput): Promise<Lead> {
    const now = this.clock.now();
    return this.uow.run(async (repos) => {
      const lead = await repos.leads.findById(id);
      if (!lead) throw new NotFoundError('Lead', id);
      if (!canMoveManually(lead.stage, input.stage)) {
        throw new BusinessRuleError('STAGE_NOT_ALLOWED', `A ${lead.stage.toLowerCase().replace('_', ' ')} lead cannot be moved to ${input.stage.toLowerCase()}.`);
      }
      const needsReason = input.stage !== 'CONTACTED' || isReopen(lead.stage, input.stage);
      if (needsReason && !input.reason) throw new ValidationError('Please give a reason.');
      if (input.stage !== 'CONTACTED') {
        const live = await repos.demos.findLiveForLead(id);
        if (live) {
          await repos.demos.transition(live.id, ['BOOKED'], { status: 'CANCELLED', cancelReason: `Lead ${input.stage.toLowerCase()}: ${input.reason}` });
          await repos.events.append('DEMO_CANCELLED', { demoId: live.id, leadId: id });
        }
      }
      const after = await repos.leads.applyStage(id, {
        stage: input.stage,
        lostReason: input.stage === 'LOST' ? input.reason : null,
        closedReason: input.stage === 'CLOSED' ? input.reason : null,
        lastResponseAt: now,
        ...(input.stage === 'CONTACTED' ? { priorityFlag: false } : {}),
      });
      await repos.leads.addActivity({
        leadId: id,
        type: 'STAGE_CHANGE',
        body: `${lead.stage} → ${input.stage}${input.reason ? `: ${input.reason}` : ''}`,
        countsAsResponse: true,
        actorUserId: actor.userId,
      });
      await repos.audit.append(
        auditFrom(actor, { action: 'lead.stage', entityType: 'lead', entityId: id, before: { stage: lead.stage }, after: { stage: after.stage }, reason: input.reason ?? null }),
      );
      if (input.stage === 'LOST') await repos.events.append('LEAD_LOST', { leadId: id, reason: 'MANUAL' });
      return after;
    });
  }

  private view(lead: Lead, now: Date): LeadView {
    return { ...lead, isStale: isStale(lead, now), daysSinceResponse: daysSinceResponse(lead.lastResponseAt, now) };
  }

  /** The same limits as kids (K-02): born before today and under 15 years. */
  private checkDob(dob: string | null | undefined): void {
    if (dob && !validDob(dob, todayIst(this.clock.now()))) throw new ValidationError("Enter a valid date of birth (under 15 years old).");
  }

  private requirePhone(input: string): string {
    const phone = normaliseIndianMobile(input);
    if (!phone) throw new ValidationError('Enter a valid 10-digit mobile number.'); // L-01
    return phone;
  }

  private consentDates(input: WebEnquiryInput, now: Date) {
    // Every enquiry gets the class messages (demo booked, date changed); offers only when asked for.
    return { whatsappConsentAt: now, whatsappMarketingConsentAt: input.whatsappMarketingConsent ? now : null };
  }

  /** What was ticked and where, for the audit log. */
  private consentAudit(input: Pick<WebEnquiryInput, 'whatsappConsent' | 'whatsappMarketingConsent'>, consentSource: 'WEB_FORM' | 'STAFF') {
    return { whatsappConsent: input.whatsappConsent ?? null, whatsappMarketingConsent: input.whatsappMarketingConsent ?? null, consentSource };
  }

  private refs(input: WebEnquiryInput) {
    return {
      email: input.email,
      childName: input.childName,
      // L-11: a date of birth gives the age; an age typed alone is kept as is.
      childAgeMonths: input.childDob ? ageInMonths(input.childDob, todayIst(this.clock.now())) : input.childAgeMonths,
      childDob: input.childDob,
      childGender: input.childGender,
      programInterestId: input.programId,
      preferredCenterId: input.centerId,
    };
  }

  /** L-12: the demo class picked on the web form, checked: a real upcoming class, for the kid's age. */
  private async webDemoSlot(repos: LeadRepos, input: WebEnquiryInput, now: Date): Promise<WebDemoSlot | null> {
    const { demoDate, demoTime: startTime, centerId, programId, childDob } = input;
    if (!demoDate && !startTime) return null;
    const childName = input.childName?.trim();
    if (!demoDate || !startTime || !centerId || !programId || !childName || !childDob) {
      throw new ValidationError("To pick a demo class, fill the kid's name, date of birth, centre, program, demo date and time.");
    }
    const program = await repos.programs.findById(programId);
    const childAgeMonths = ageInMonths(childDob, todayIst(now));
    if (!program || !inAgeBand(childAgeMonths, program)) throw new BusinessRuleError('AGE_OUT_OF_BAND', "That program is not for your kid's age. Please pick another program.");
    const classes = await repos.demos.openings({ centerId, programId, after: now, toDate: demoDate });
    if (!classes.some((c) => c.date === demoDate && c.startTime === startTime)) throw new BusinessRuleError('CLASS_NOT_AVAILABLE', 'That class is no longer available. Please pick another date or time.');
    return { centerId, programId, demoDate, startTime, childName, childAgeMonths };
  }

  /** L-12: books it when the lead never had a demo (one booking per lead); otherwise the wish is noted for the Admin. */
  private async bookWebDemo(repos: LeadRepos, leadId: string, slot: WebDemoSlot, now: Date): Promise<void> {
    if ((await repos.demos.listByLead(leadId)).length > 0) {
      await repos.leads.addActivity({ leadId, type: 'NOTE', body: `Asked on the web form for a demo on ${slot.demoDate} at ${slot.startTime}.`, countsAsResponse: true, actorUserId: null });
      return;
    }
    const demo = await repos.demos.create({ ...slot, code: formatDemoCode(await repos.demos.nextSequence(DEMO_SEQUENCE)), leadId, bookedVia: 'WEBSITE', createdBy: null });
    await repos.leads.applyStage(leadId, { stage: 'DEMO_REQUESTED', lastResponseAt: now, priorityFlag: true }); // still to be called (LEAD-06)
    await repos.leads.addActivity({ leadId, type: 'STAGE_CHANGE', body: `Demo picked on the web form: ${demo.demoDate} ${demo.startTime} at ${demo.centerName} (${demo.programName}).`, countsAsResponse: true, actorUserId: null });
    await repos.audit.append({ ...SYSTEM_ACTOR, action: 'demo.book', entityType: 'demo', entityId: demo.id, after: { bookedVia: 'WEBSITE', leadStage: 'DEMO_REQUESTED', centerId: slot.centerId, programId: slot.programId, demoDate: slot.demoDate, startTime: slot.startTime } });
    await repos.events.append('DEMO_BOOKED', { demoId: demo.id, leadId });
  }

  private async assertRefs(repos: Pick<LeadRepos, 'centers' | 'programs'>, input: { programId?: string | null | undefined; centerId?: string | null | undefined }) {
    if (input.programId) {
      const program = await repos.programs.findById(input.programId);
      if (!program || program.status !== 'ACTIVE') throw new ValidationError('Choose one of the available programs.');
    }
    if (input.centerId) {
      const center = await repos.centers.findById(input.centerId);
      if (!center || center.status !== 'ACTIVE') throw new ValidationError('Choose one of the available centres.');
    }
  }
}
