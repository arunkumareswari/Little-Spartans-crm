import { randomUUID } from 'node:crypto';
import type { ActorContext, Clock } from '../../core/context.js';
import type { FileStore } from '../../integrations/file-store.js';
import { parseImageDataUrl } from '../../lib/image-upload.js';
import { BusinessRuleError, CodedConflictError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../core/errors.js';
import type { ConfirmedChange, Page } from '../../core/pagination.js';
import type { Permission, RoleName } from '../../core/permissions.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import { isForeignKeyViolation, isUniqueViolation } from '../../lib/prisma.js';
import { normaliseIndianMobile } from '../../lib/phone.js';
import { todayIst } from '../../lib/time-ist.js';
import { auditFrom, type AuditItem } from '../audit/audit.repository.js';
import type { AccountService } from '../identity/account.service.js';
import { cleanSkills, validCoachDob } from './coach-rules.js';
import type { CoachEdit, CoachFilter, CoachGender, CoachRecord, CoachRole, CoachStatus, EmploymentType } from './coach.types.js';

export type CoachRepos = Pick<Repositories, 'coaches' | 'users' | 'sessions' | 'demos' | 'assignments' | 'audit' | 'auditLog' | 'events'>;

export const COACH_SEQUENCE = 'coach';
/** C-04: the employee ID, "LS-EMP-26001" (two-digit joining year glued to the counter, like a kid's ID). */
export const formatCoachCode = (joinedOn: string, n: number): string => `LS-EMP-${joinedOn.slice(2, 4)}${String(n).padStart(3, '0')}`;

/** How much of a coach record the caller may see (BR-26). */
export type ViewLevel = 'ADMIN' | 'PEER' | 'SELF';

export interface Viewer {
  userId: string;
  level: ViewLevel;
}

/**
 * Admin (`coach:write`) sees everything, a Coach only themselves, a Super Coach the profile without personal or KYC data.
 * Parents hold `coach:read` for the public profile of their child's coach (a later endpoint), not for this master list.
 */
export function viewerOf(auth: { userId: string; role: RoleName; permissions: ReadonlySet<Permission> }): Viewer {
  if (auth.role === 'PARENT') throw new ForbiddenError();
  if (auth.permissions.has('coach:write')) return { userId: auth.userId, level: 'ADMIN' };
  return { userId: auth.userId, level: auth.role === 'COACH' ? 'SELF' : 'PEER' };
}

/** A coach as an API response: personal fields (dob, address, WhatsApp, last login) are hidden from peers. */
export type CoachView = Omit<CoachRecord, 'userId'> & { userId: string };

export function toCoachView(c: CoachRecord, level: ViewLevel): CoachView {
  if (level === 'PEER') return { ...c, dob: null, address: null, whatsappE164: null, lastLoginAt: null };
  if (level === 'SELF') return { ...c, lastLoginAt: null };
  return c;
}

export interface CreateCoachInput {
  fullName: string;
  email: string;
  phone: string;
  roles: CoachRole[];
  dob?: string | null | undefined;
  gender?: CoachGender | null | undefined;
  address?: string | null | undefined;
  whatsapp?: string | null | undefined;
  specialization?: string | null | undefined;
  experienceYears?: number | undefined;
  qualifications?: string | null | undefined;
  certification?: string | null | undefined;
  skills?: string[] | undefined;
  employmentType?: EmploymentType | undefined;
  joinedOn?: string | undefined;
  code?: string | undefined;
}

export interface UpdateCoachInput {
  version: number;
  code?: string | undefined;
  fullName?: string | undefined;
  phone?: string | undefined;
  dob?: string | null | undefined;
  gender?: CoachGender | null | undefined;
  address?: string | null | undefined;
  whatsapp?: string | null | undefined;
  specialization?: string | null | undefined;
  experienceYears?: number | undefined;
  qualifications?: string | null | undefined;
  certification?: string | null | undefined;
  skills?: string[] | undefined;
  employmentType?: EmploymentType | undefined;
  joinedOn?: string | undefined;
}

const duplicateCode = (code: string) => new ConflictError(`Employee ID ${code} is already given to another coach`);
const clean = (v: string | null | undefined): string | null | undefined => (v === undefined ? undefined : v === null || v.trim() === '' ? null : v.trim());

/** Onboarding, profile edits and leaving/returning of coaches (C-01 … C-08). KYC is in CoachSensitiveService. */
export class CoachService {
  constructor(private readonly deps: { uow: UnitOfWork<CoachRepos>; accounts: Pick<AccountService, 'issueInvite'>; clock: Clock; files: FileStore }) {}

  /** Admin: the coach's profile photo (JPEG or PNG data URL, up to 2 MB). */
  async setPhoto(actor: ActorContext, id: string, dataUrl: string): Promise<void> {
    await this.require(this.deps.uow.repos.coaches, id);
    const image = parseImageDataUrl(dataUrl);
    const key = `coaches/${id}/${randomUUID()}.${image.ext}`;
    await this.deps.files.save(key, image.data);
    await this.deps.uow.run(async ({ coaches, audit }) => {
      await coaches.setPhotoKey(id, key);
      await audit.append(auditFrom(actor, { action: 'coach.photo_update', entityType: 'coach', entityId: id }));
    });
  }

  /** The stored photo; a coach sees only their own. */
  async photo(viewer: Viewer, id: string): Promise<{ data: Buffer; contentType: string }> {
    await this.get(viewer, id);
    const key = await this.deps.uow.repos.coaches.photoKey(id);
    const data = key ? await this.deps.files.read(key) : null;
    if (!key || !data) throw new NotFoundError('Coach photo', id);
    return { data, contentType: key.endsWith('.png') ? 'image/png' : 'image/jpeg' };
  }

  async list(viewer: Viewer, filter: Omit<CoachFilter, 'onlyUserId'>): Promise<Page<CoachView>> {
    const page = await this.deps.uow.repos.coaches.list({ ...filter, onlyUserId: viewer.level === 'SELF' ? viewer.userId : undefined });
    return { ...page, items: page.items.map((c) => toCoachView(c, viewer.level)) };
  }

  async get(viewer: Viewer, id: string): Promise<CoachView> {
    const coach = await this.require(this.deps.uow.repos.coaches, id);
    if (viewer.level === 'SELF' && coach.userId !== viewer.userId) throw new NotFoundError('Coach', id); // a coach cannot tell other coaches exist
    return toCoachView(coach, viewer.level);
  }

  /** C-01: user + profile + audit + event in one transaction; the invite goes out after it commits. */
  async create(actor: ActorContext, input: CreateCoachInput): Promise<{ coach: CoachView; inviteUrl: string }> {
    const now = this.deps.clock.now();
    const today = todayIst(now);
    const email = input.email.trim().toLowerCase();
    const phone = normaliseIndianMobile(input.phone);
    if (!phone) throw new ValidationError('Enter a valid mobile number', [{ path: 'phone', message: 'Enter a valid 10-digit mobile number' }]);
    const whatsapp = clean(input.whatsapp);
    const whatsappE164 = whatsapp ? normaliseIndianMobile(whatsapp) : null;
    if (whatsapp && !whatsappE164) throw new ValidationError('Enter a valid WhatsApp number', [{ path: 'whatsapp', message: 'Enter a valid 10-digit mobile number' }]);
    if (input.dob && !validCoachDob(input.dob, today)) throw new ValidationError('Please fix the highlighted fields', [{ path: 'dob', message: 'A coach must be at least 16 and born in the past' }]); // C-05

    let created: { coach: CoachRecord; user: Awaited<ReturnType<CoachRepos['users']['create']>> };
    try {
      created = await this.deps.uow.run(async ({ coaches, users, audit, events }) => {
        if (await users.findByEmail(email)) throw new ConflictError('Someone with this email already has an account'); // C-02
        if (await users.findByPhone(phone)) throw new ConflictError('Someone with this mobile number already has an account'); // C-02
        const user = await users.create({ email, phoneE164: phone, fullName: input.fullName.trim(), roles: input.roles, status: 'INVITED', grantedBy: actor.userId });
        let code = input.code;
        if (code && (await coaches.codeTaken(code))) throw duplicateCode(code);
        // C-04: none typed, so the next number that nobody has taken by hand
        while (!code) {
          const next = formatCoachCode(input.joinedOn ?? today, await coaches.nextSequence(COACH_SEQUENCE));
          if (!(await coaches.codeTaken(next))) code = next;
        }
        const coach = await coaches.create({
          userId: user.id, code, dob: input.dob ?? null, gender: input.gender ?? null, address: clean(input.address) ?? null, whatsappE164,
          specialization: clean(input.specialization) ?? null, experienceYears: input.experienceYears ?? 0, qualifications: clean(input.qualifications) ?? null, certification: clean(input.certification) ?? null,
          skills: cleanSkills(input.skills ?? []), employmentType: input.employmentType ?? 'FULL_TIME', joinedOn: input.joinedOn ?? today, createdBy: actor.userId,
        });
        await audit.append(auditFrom(actor, { action: 'coach.create', entityType: 'coach', entityId: coach.id, after: { code, roles: input.roles, email } }));
        await events.append('COACH_CREATED', { coachId: coach.id, userId: user.id });
        return { coach, user };
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictError('Someone with this email or mobile number already has an account'); // two admins at once
      throw error;
    }
    const inviteUrl = await this.deps.accounts.issueInvite(created.user);
    return { coach: toCoachView(created.coach, 'ADMIN'), inviteUrl };
  }

  /** C-06: stale `version` gives 409. The audit entry names the fields that changed, not their values. */
  async update(actor: ActorContext, id: string, input: UpdateCoachInput): Promise<CoachView> {
    const today = todayIst(this.deps.clock.now());
    return this.deps.uow.run(async ({ coaches, users, audit }) => {
      const before = await this.require(coaches, id);
      if (before.version !== input.version) throw this.stale();
      if (input.dob && !validCoachDob(input.dob, today)) throw new ValidationError('Please fix the highlighted fields', [{ path: 'dob', message: 'A coach must be at least 16 and born in the past' }]); // C-05

      const whatsapp = clean(input.whatsapp);
      const whatsappE164 = whatsapp ? normaliseIndianMobile(whatsapp) : whatsapp;
      if (whatsapp && !whatsappE164) throw new ValidationError('Enter a valid WhatsApp number', [{ path: 'whatsapp', message: 'Enter a valid 10-digit mobile number' }]);

      const changes: CoachEdit = {};
      const set = <K extends keyof CoachEdit>(key: K, value: CoachEdit[K] | undefined) => {
        if (value !== undefined && JSON.stringify(value) !== JSON.stringify(before[key as keyof CoachRecord])) changes[key] = value;
      };
      set('dob', input.dob);
      set('gender', input.gender);
      set('address', clean(input.address));
      set('whatsappE164', whatsappE164);
      set('specialization', clean(input.specialization));
      set('experienceYears', input.experienceYears);
      set('qualifications', clean(input.qualifications));
      set('certification', clean(input.certification));
      set('skills', input.skills === undefined ? undefined : cleanSkills(input.skills));
      set('employmentType', input.employmentType);
      set('joinedOn', input.joinedOn);
      if (input.code !== undefined && input.code !== before.code) {
        if (input.code.toUpperCase() !== before.code.toUpperCase() && (await coaches.codeTaken(input.code))) throw duplicateCode(input.code);
        set('code', input.code);
      }

      const changed: string[] = Object.keys(changes);
      if (input.fullName !== undefined && input.fullName.trim() !== before.fullName) {
        await users.setFullName(before.userId, input.fullName.trim());
        changed.push('fullName');
      }
      if (input.phone !== undefined) {
        const phone = normaliseIndianMobile(input.phone);
        if (!phone) throw new ValidationError('Enter a valid mobile number', [{ path: 'phone', message: 'Enter a valid 10-digit mobile number' }]);
        if (phone !== before.phoneE164) {
          const owner = await users.findByPhone(phone);
          if (owner && owner.id !== before.userId) throw new ConflictError('Someone with this mobile number already has an account'); // C-02
          await users.setPhone(before.userId, phone);
          changed.push('phone');
        }
      }
      if (changed.length === 0) return toCoachView(before, 'ADMIN');

      // The version always moves with an edit, so a login-only change (name, phone) also counts.
      const saved = await coaches.edit(id, input.version, changes);
      if (!saved) throw this.stale();
      await audit.append(auditFrom(actor, { action: 'coach.update', entityType: 'coach', entityId: id, after: { changedFields: changed } }));
      return toCoachView(saved, 'ADMIN');
    });
  }

  /** C-07: the coach leaves. The login is suspended and every session ends; booked demos must be handed over first. */
  deactivate(actor: ActorContext, id: string, change: ConfirmedChange): Promise<CoachView> {
    const now = this.deps.clock.now();
    return this.deps.uow.run(async ({ coaches, users, sessions, demos, assignments, audit, events }) => {
      const coach = await this.require(coaches, id);
      if (coach.status === 'LEFT') throw new BusinessRuleError('COACH_ALREADY_LEFT', 'This coach has already left.');
      if (coach.roles.includes('ADMIN')) throw new BusinessRuleError('COACH_IS_ADMIN', 'This person is also an admin. Manage their access in Settings > Staff Logins.');
      if (coach.userId === actor.userId) throw new BusinessRuleError('SELF_LOCKOUT', 'You cannot deactivate yourself.');
      const upcoming = await demos.countBookedForCoach(coach.userId, todayIst(now));
      if (upcoming > 0) {
        throw new BusinessRuleError('COACH_HAS_UPCOMING_DEMOS', `This coach still has ${upcoming} booked demo${upcoming === 1 ? '' : 's'}. Assign another coach first.`, { upcomingDemos: upcoming });
      }
      const sessionsLeft = await assignments.countUpcomingForCoach(id, now);
      if (sessionsLeft > 0) {
        throw new BusinessRuleError('COACH_HAS_UPCOMING_SESSIONS', `This coach is still assigned to ${sessionsLeft} upcoming session${sessionsLeft === 1 ? '' : 's'}. A Super Coach must reassign them first.`, { upcomingSessions: sessionsLeft });
      }
      const saved = await coaches.setStatus(id, coach.version, { status: 'LEFT', leftOn: todayIst(now), leftReason: change.reason });
      if (!saved) throw this.stale();
      await users.setStatus(coach.userId, 'SUSPENDED');
      await sessions.revokeAllForUser(coach.userId, now); // takes effect immediately
      const after = (await coaches.findById(id)) ?? saved;
      await audit.append(auditFrom(actor, { action: 'coach.deactivate', entityType: 'coach', entityId: id, before: { status: coach.status }, after: { status: 'LEFT' }, reason: change.reason }));
      await events.append('COACH_DEACTIVATED', { coachId: id, userId: coach.userId });
      return toCoachView(after, 'ADMIN');
    });
  }

  /**
   * Deletes a coach for good: for one added by mistake or never used. A coach with any history (classes, attendance,
   * leave, ratings, evaluations, demos...) cannot be deleted, because those records must stay; deactivate them instead.
   */
  async remove(actor: ActorContext, id: string, change: ConfirmedChange): Promise<void> {
    try {
      await this.deps.uow.run(async ({ coaches, audit }) => {
        const coach = await this.require(coaches, id);
        if (coach.roles.includes('ADMIN')) throw new BusinessRuleError('COACH_IS_ADMIN', 'This person is also an admin. Manage their access in Settings > Staff Logins.');
        if (coach.userId === actor.userId) throw new BusinessRuleError('SELF_LOCKOUT', 'You cannot delete yourself.');
        await audit.append(auditFrom(actor, { action: 'coach.delete', entityType: 'coach', entityId: id, before: { code: coach.code, fullName: coach.fullName, email: coach.email, phoneE164: coach.phoneE164, roles: coach.roles }, after: null, reason: change.reason }));
        await coaches.deletePermanently(id, coach.userId);
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new CodedConflictError('COACH_HAS_HISTORY', 'This coach already has classes, attendance or other records, so they cannot be deleted. Deactivate them instead.');
      }
      throw error;
    }
  }

  /** C-08: back to work. The login is active again if the person ever set a password, otherwise it waits for the invite. */
  reactivate(actor: ActorContext, id: string, change: ConfirmedChange): Promise<CoachView> {
    return this.deps.uow.run(async ({ coaches, users, audit, events }) => {
      const coach = await this.require(coaches, id);
      if (coach.status !== 'LEFT') throw new BusinessRuleError('COACH_NOT_LEFT', 'This coach is already active.');
      const user = await users.findById(coach.userId);
      if (!user) throw new NotFoundError('User', coach.userId);
      const saved = await coaches.setStatus(id, coach.version, { status: 'ACTIVE' satisfies CoachStatus, leftOn: null, leftReason: null });
      if (!saved) throw this.stale();
      await users.setStatus(coach.userId, user.passwordHash ? 'ACTIVE' : 'INVITED');
      const after = (await coaches.findById(id)) ?? saved;
      await audit.append(auditFrom(actor, { action: 'coach.reactivate', entityType: 'coach', entityId: id, before: { status: 'LEFT' }, after: { status: 'ACTIVE' }, reason: change.reason }));
      await events.append('COACH_REACTIVATED', { coachId: id, userId: coach.userId });
      return toCoachView(after, 'ADMIN');
    });
  }

  /** The coach's history: onboarding, edits, leaving and returning, KYC changes and reveals (newest first). */
  async history(id: string): Promise<AuditItem[]> {
    const { coaches, auditLog } = this.deps.uow.repos;
    await this.require(coaches, id);
    return auditLog.listForEntity('coach', id, 100);
  }

  /** A fresh invite link for a coach who has not accepted yet (older links stop working). */
  async resendInvite(actor: ActorContext, id: string): Promise<{ inviteUrl: string }> {
    const { coaches, users, audit } = this.deps.uow.repos;
    const coach = await this.require(coaches, id);
    const user = await users.findById(coach.userId);
    if (!user) throw new NotFoundError('User', coach.userId);
    if (user.status !== 'INVITED') throw new BusinessRuleError('NOT_INVITED', 'This coach has already set up their account.');
    const inviteUrl = await this.deps.accounts.issueInvite(user);
    await audit.append(auditFrom(actor, { action: 'coach.invite_resent', entityType: 'coach', entityId: id }));
    return { inviteUrl };
  }

  private async require(coaches: CoachRepos['coaches'], id: string): Promise<CoachRecord> {
    const coach = await coaches.findById(id);
    if (!coach) throw new NotFoundError('Coach', id);
    return coach;
  }

  private stale(): CodedConflictError {
    return new CodedConflictError('VERSION_CONFLICT', 'This coach was changed by someone else. Reload and try again.');
  }
}
