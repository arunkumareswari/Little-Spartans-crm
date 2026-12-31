import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, CodedConflictError, NotFoundError, ValidationError } from '../../core/errors.js';
import type { ConfirmedChange } from '../../core/pagination.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import type { FieldCipher } from '../../lib/field-crypto.js';
import { isForeignKeyViolation } from '../../lib/prisma.js';
import { maskPhone } from '../../lib/phone.js';
import { todayIst } from '../../lib/time-ist.js';
import { auditFrom } from '../audit/audit.repository.js';
import { ageInMonths, inAgeBand, validDob } from './age.js';
import { normaliseGuardians, type GuardianInput } from './enrolment-rules.js';
import { phaseOf } from './enrolment-phase.js';
import { PAPER_POLICY_VERSION } from './enrolment.service.js';
import type { ChildPatch } from './kid.repository.js';
import type { ConsentPurpose, ConsentRecord, Gender, ParentRecord, Relationship } from './kid.types.js';
import type { AccountService } from '../identity/account.service.js';
import { resolveParent } from './parent-resolver.js';

import type { KidComment } from './kid.repository.js';

export type KidRepos = Pick<Repositories, 'kids' | 'enrolments' | 'users' | 'sessions' | 'audit'>;

export interface UpdateKidInput {
  firstName?: string;
  lastName?: string | null;
  dob?: string;
  gender?: Gender | null;
  specialNeeds?: boolean;
  /** Needed when the new date of birth puts a running enrolment outside its age band (K-60). */
  ageBandOverrideReason?: string | null | undefined;
}

export interface UpdateGuardianInput {
  fullName?: string;
  email?: string | null;
  relationship?: Relationship;
  isPrimary?: true;
  /** K-08: changing the phone changes the parent's login. Needs a confirmed reason. */
  phone?: { value: string; change: ConfirmedChange };
}

/** The parent flag each WhatsApp consent purpose sets. Other purposes have none. */
const WHATSAPP_FLAG: Partial<Record<ConsentPurpose, 'whatsappOptIn' | 'whatsappMarketingOptIn'>> = {
  WHATSAPP_UTILITY: 'whatsappOptIn',
  WHATSAPP_MARKETING: 'whatsappMarketingOptIn',
};

/** Everything about a kid that is not enrolling: edits, parents, consents and the encrypted care notes (K-02 … K-12, K-60, K-61). */
export class KidService {
  constructor(private readonly deps: { uow: UnitOfWork<KidRepos>; cipher: FieldCipher; clock: Clock; accounts: Pick<AccountService, 'issueInvite'> }) {}

  async comments(childId: string): Promise<KidComment[]> {
    const { kids } = this.deps.uow.repos;
    if (!(await kids.findChild(childId))) throw new NotFoundError('Kid', childId);
    return kids.listComments(childId);
  }

  addComment(actor: ActorContext, childId: string, body: string): Promise<KidComment> {
    return this.deps.uow.run(async ({ kids, users, audit }) => {
      if (!(await kids.findChild(childId))) throw new NotFoundError('Kid', childId);
      const author = await users.findById(actor.userId);
      const comment = await kids.addComment({ childId, authorId: actor.userId, authorName: author?.fullName ?? 'Staff', body });
      // The text stays out of the audit log: it may name health or family matters.
      await audit.append(auditFrom(actor, { action: 'child.comment', entityType: 'child', entityId: childId }));
      return comment;
    });
  }

  /**
   * Deletes a kid for good: for one added by mistake. A kid with payments, attendance or other records cannot be
   * deleted, because those must stay; withdraw them instead.
   */
  async remove(actor: ActorContext, childId: string, change: ConfirmedChange): Promise<void> {
    try {
      await this.deps.uow.run(async ({ kids, audit }) => {
        const child = await this.requireChild(kids, childId);
        await audit.append(auditFrom(actor, { action: 'child.delete', entityType: 'child', entityId: childId, before: { code: child.code, firstName: child.firstName, lastName: child.lastName }, after: null, reason: change.reason }));
        await kids.deletePermanently(childId);
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new CodedConflictError('KID_HAS_HISTORY', 'This kid has payments, attendance or other records, so they cannot be deleted. Withdraw them instead.');
      }
      throw error;
    }
  }

  update(actor: ActorContext, childId: string, input: UpdateKidInput): Promise<void> {
    return this.deps.uow.run(async ({ kids, enrolments, audit }) => {
      const child = await this.requireChild(kids, childId);
      const today = todayIst(this.deps.clock.now());
      const { ageBandOverrideReason, ...patch } = input;
      if (patch.dob !== undefined && !validDob(patch.dob, today)) throw new ValidationError('Please fix the highlighted fields', [{ path: 'dob', message: 'Enter a date of birth in the past, for a kid under 15' }]); // K-02

      if (patch.dob !== undefined && patch.dob !== child.dob) {
        const live = (await enrolments.forChild(childId)).filter((e) => ['RUNNING', 'UPCOMING'].includes(phaseOf(e, today)));
        const outside = live.filter((e) => !inAgeBand(ageInMonths(patch.dob!, e.firstSessionDate > today ? e.firstSessionDate : today), e.program) && !e.ageBandOverrideReason);
        if (outside.length > 0) {
          if ((ageBandOverrideReason?.trim().length ?? 0) < 3) throw new BusinessRuleError('OUTSIDE_AGE_BAND', 'With this date of birth the kid is outside the age band of a current enrolment. Give a reason to continue.'); // K-60
          for (const e of outside) await enrolments.setAgeBandOverride(e.id, ageBandOverrideReason!.trim());
        }
      }
      const changed = (Object.keys(patch) as (keyof ChildPatch)[]).filter((k) => patch[k] !== undefined && patch[k] !== child[k]);
      if (changed.length === 0) return;
      await kids.updateChild(childId, patch as ChildPatch);
      await audit.append(auditFrom(actor, { action: 'child.update', entityType: 'child', entityId: childId, after: { changedFields: changed } })); // field names only
    });
  }

  // ─── Guardians ────────────────────────────────────────────────────

  addGuardian(actor: ActorContext, childId: string, input: Omit<GuardianInput, 'isPrimary'>): Promise<void> {
    return this.deps.uow.run(async (repos) => {
      const { kids, audit } = repos;
      await this.requireChild(kids, childId);
      const existing = await kids.guardiansOf(childId);
      if (existing.length >= 2) throw new BusinessRuleError('TOO_MANY_GUARDIANS', 'A kid can have at most two parents or guardians.'); // K-07
      const [g] = normaliseGuardians([{ ...input, isPrimary: true }]);
      if (existing.some((x) => x.parent.phoneE164 === g!.phoneE164)) throw new CodedConflictError('ALREADY_LINKED', 'This parent is already linked to the kid.');
      const { parent } = await resolveParent(repos, actor, g!, { utility: false, marketing: false });
      await kids.link(parent.id, childId, false);
      await audit.append(auditFrom(actor, { action: 'guardian.add', entityType: 'child', entityId: childId, after: { parentId: parent.id, phone: maskPhone(parent.phoneE164) } }));
    });
  }

  updateGuardian(actor: ActorContext, childId: string, parentId: string, input: UpdateGuardianInput): Promise<void> {
    return this.deps.uow.run(async ({ kids, users, sessions, audit }) => {
      const links = await kids.guardiansOf(childId);
      const link = links.find((l) => l.parent.id === parentId);
      if (!link) throw new NotFoundError('Guardian', parentId);
      const { phone, isPrimary, ...rest } = input;

      if (phone) {
        const [g] = normaliseGuardians([{ phone: phone.value, fullName: link.parent.fullName, relationship: link.parent.relationship, isPrimary: true }]);
        if (g!.phoneE164 !== link.parent.phoneE164) {
          const owner = await users.findByPhone(g!.phoneE164);
          if ((await kids.findParentByPhone(g!.phoneE164)) || (owner && owner.id !== link.parent.userId)) throw new CodedConflictError('PHONE_IN_USE', 'This mobile number already belongs to another account.'); // K-08
          await users.setPhone(link.parent.userId, g!.phoneE164);
          await kids.updateParent(parentId, { phoneE164: g!.phoneE164 });
          await sessions.revokeAllForUser(link.parent.userId, this.deps.clock.now());
          await audit.append(auditFrom(actor, { action: 'parent.phone_change', entityType: 'parent', entityId: parentId, before: { phone: maskPhone(link.parent.phoneE164) }, after: { phone: maskPhone(g!.phoneE164) }, reason: phone.change.reason }));
        }
      }
      const newEmail = rest.email?.trim().toLowerCase();
      if (newEmail && newEmail !== link.parent.email?.toLowerCase()) {
        const owner = await users.findByEmail(newEmail);
        if (owner && owner.id !== link.parent.userId) throw new CodedConflictError('EMAIL_IN_USE', 'This email already belongs to another account.');
        await users.setEmail(link.parent.userId, newEmail); // the login email follows the parent's email
      }
      const patch: Partial<Pick<ParentRecord, 'fullName' | 'email' | 'relationship'>> = {};
      if (rest.fullName !== undefined) patch.fullName = rest.fullName.trim();
      if (rest.email !== undefined) patch.email = rest.email?.trim() || null;
      if (rest.relationship !== undefined) patch.relationship = rest.relationship;
      if (Object.keys(patch).length > 0) {
        await kids.updateParent(parentId, patch);
        await audit.append(auditFrom(actor, { action: 'parent.update', entityType: 'parent', entityId: parentId, after: { changedFields: Object.keys(patch) } }));
      }
      if (isPrimary && !link.isPrimary) {
        await kids.setPrimary(childId, parentId);
        await audit.append(auditFrom(actor, { action: 'guardian.set_primary', entityType: 'child', entityId: childId, after: { parentId } }));
      }
    });
  }

  removeGuardian(actor: ActorContext, childId: string, parentId: string, change: ConfirmedChange): Promise<void> {
    return this.deps.uow.run(async ({ kids, audit }) => {
      const links = await kids.guardiansOf(childId);
      const link = links.find((l) => l.parent.id === parentId);
      if (!link) throw new NotFoundError('Guardian', parentId);
      const remaining = links.filter((l) => l.parent.id !== parentId);
      if (remaining.length === 0) throw new BusinessRuleError('LAST_GUARDIAN', 'A kid needs at least one parent or guardian.'); // K-09
      await kids.unlink(parentId, childId);
      if (link.isPrimary) await kids.setPrimary(childId, remaining[0]!.parent.id);
      await audit.append(auditFrom(actor, { action: 'guardian.remove', entityType: 'child', entityId: childId, before: { parentId, phone: maskPhone(link.parent.phoneE164) }, reason: change.reason }));
    });
  }

  /**
   * Gives a parent a way to sign in with email and password: a one-time link (72 hours) to choose their own password.
   * The admin never sees or sets the password. The link is also returned so it can be shared on WhatsApp.
   */
  async inviteGuardian(actor: ActorContext, childId: string, parentId: string): Promise<{ link: string }> {
    const { kids, users } = this.deps.uow.repos;
    const link = (await kids.guardiansOf(childId)).find((l) => l.parent.id === parentId);
    if (!link) throw new NotFoundError('Guardian', parentId);
    const user = await users.findById(link.parent.userId);
    if (!user) throw new NotFoundError('Account', link.parent.userId);
    if (!user.email) throw new BusinessRuleError('PARENT_EMAIL_REQUIRED', 'Add the parent’s email first. They can still sign in with a WhatsApp code.');
    if (user.passwordHash) throw new CodedConflictError('ALREADY_HAS_PASSWORD', 'This parent already has a password. They can use “Forgot password” on the sign-in page.');
    if (user.status === 'SUSPENDED') throw new CodedConflictError('ACCOUNT_SUSPENDED', 'This account is suspended.');
    const url = await this.deps.accounts.issueInvite(user);
    await this.deps.uow.run(({ audit }) => audit.append(auditFrom(actor, { action: 'guardian.invite', entityType: 'child', entityId: childId, after: { parentId } }))); // the link itself is never logged
    return { link: url };
  }

  // ─── Consents ─────────────────────────────────────────────────────

  recordConsent(actor: ActorContext, childId: string, input: { purpose: ConsentPurpose; parentId?: string | undefined; evidenceNote?: string | null | undefined }): Promise<ConsentRecord> {
    return this.deps.uow.run(async ({ kids, audit }) => {
      await this.requireChild(kids, childId);
      const links = await kids.guardiansOf(childId);
      const link = input.parentId ? links.find((l) => l.parent.id === input.parentId) : links.find((l) => l.isPrimary);
      if (!link || !link.canConsent) throw new BusinessRuleError('NOT_A_GUARDIAN', 'Only a parent or guardian of this kid can give consent.');
      const consent = await kids.addConsent({ childId, parentId: link.parent.id, purpose: input.purpose, policyVersion: PAPER_POLICY_VERSION, method: 'PAPER', evidenceNote: input.evidenceNote?.trim() || null }, actor.userId);
      const flag = WHATSAPP_FLAG[input.purpose];
      if (flag && !link.parent[flag]) await kids.updateParent(link.parent.id, { [flag]: true });
      await audit.append(auditFrom(actor, { action: 'consent.record', entityType: 'child', entityId: childId, after: { consentId: consent.id, purpose: input.purpose } }));
      return consent;
    });
  }

  /** K-12: consents are never deleted. Data-processing consent cannot go while a term is running. */
  withdrawConsent(actor: ActorContext, childId: string, consentId: string, change: ConfirmedChange): Promise<void> {
    return this.deps.uow.run(async ({ kids, enrolments, audit }) => {
      const consent = await kids.findConsent(consentId);
      if (!consent || consent.childId !== childId) throw new NotFoundError('Consent', consentId);
      if (consent.withdrawnAt) throw new CodedConflictError('ALREADY_WITHDRAWN', 'This consent was already withdrawn.');
      const today = todayIst(this.deps.clock.now());
      if (consent.purpose === 'DATA_PROCESSING' && (await enrolments.forChild(childId)).some((e) => e.status === 'ACTIVE' && e.endDate >= today)) {
        throw new BusinessRuleError('CONSENT_IN_USE', 'The kid still has a running enrolment. Withdraw the enrolment first.');
      }
      await kids.withdrawConsent(consentId, this.deps.clock.now());
      const flag = WHATSAPP_FLAG[consent.purpose];
      if (flag) await kids.updateParent(consent.parentId, { [flag]: false });
      await audit.append(auditFrom(actor, { action: 'consent.withdraw', entityType: 'child', entityId: childId, after: { consentId, purpose: consent.purpose }, reason: change.reason }));
    });
  }

  /**
   * Sets what a parent agreed to receive on WhatsApp. The answer is the parent's, not the kid's: turning it off
   * withdraws it for all their kids. Only what changed is written, and earlier consent rows stay as history (K-12).
   */
  setWhatsappConsent(actor: ActorContext, childId: string, parentId: string, input: { utility: boolean; marketing: boolean }): Promise<void> {
    return this.deps.uow.run(async ({ kids, audit }) => {
      await this.requireChild(kids, childId);
      const link = (await kids.guardiansOf(childId)).find((l) => l.parent.id === parentId);
      if (!link || !link.canConsent) throw new BusinessRuleError('NOT_A_GUARDIAN', 'Only a parent or guardian of this kid can give consent.');
      const answers = [['WHATSAPP_UTILITY', input.utility], ['WHATSAPP_MARKETING', input.marketing]] as const;
      for (const [purpose, granted] of answers) {
        const flag = WHATSAPP_FLAG[purpose]!;
        if (link.parent[flag] === granted) continue;
        if (granted) {
          await kids.addConsent({ childId, parentId, purpose, policyVersion: PAPER_POLICY_VERSION, method: 'PAPER', evidenceNote: 'Recorded by staff on the kid profile' }, actor.userId);
        } else {
          await kids.withdrawConsentsOfParent(parentId, purpose, this.deps.clock.now());
        }
        await kids.updateParent(parentId, { [flag]: granted });
        await audit.append(auditFrom(actor, { action: granted ? 'consent.record' : 'consent.withdraw', entityType: 'child', entityId: childId, after: { parentId, purpose } }));
      }
    });
  }

  // ─── Care notes (encrypted; every read is logged) ─────────────────

  async readSensitive(actor: ActorContext, childId: string): Promise<{ specialNeedsNotes: string | null; medicalNotes: string | null }> {
    return this.deps.uow.run(async ({ kids, audit }) => {
      await this.requireChild(kids, childId);
      const notes = await kids.getSensitive(childId);
      await audit.append(auditFrom(actor, { action: 'child.sensitive.read', entityType: 'child', entityId: childId }));
      return {
        specialNeedsNotes: notes?.specialNeedsNotesEnc ? this.deps.cipher.decrypt(notes.specialNeedsNotesEnc) : null,
        medicalNotes: notes?.medicalNotesEnc ? this.deps.cipher.decrypt(notes.medicalNotesEnc) : null,
      };
    });
  }

  writeSensitive(actor: ActorContext, childId: string, input: { specialNeedsNotes?: string | undefined; medicalNotes?: string | undefined }): Promise<void> {
    return this.deps.uow.run(async ({ kids, audit }) => {
      await this.requireChild(kids, childId);
      const enc = (text: string) => (text.trim() ? this.deps.cipher.encrypt(text.trim()) : null); // empty clears
      await kids.setSensitive(childId, {
        ...(input.specialNeedsNotes !== undefined ? { specialNeedsNotesEnc: enc(input.specialNeedsNotes) } : {}),
        ...(input.medicalNotes !== undefined ? { medicalNotesEnc: enc(input.medicalNotes) } : {}),
      });
      await audit.append(auditFrom(actor, { action: 'child.sensitive.update', entityType: 'child', entityId: childId, after: { changedFields: Object.keys(input).filter((k) => input[k as keyof typeof input] !== undefined) } })); // no values
    });
  }

  private async requireChild(kids: Pick<Repositories['kids'], 'findChild'>, id: string) {
    const child = await kids.findChild(id);
    if (!child) throw new NotFoundError('Kid', id);
    return child;
  }
}
