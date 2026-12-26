import type { ActorContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ConflictError, NotFoundError, ValidationError } from '../../core/errors.js';
import type { ConfirmedChange, Page } from '../../core/pagination.js';
import type { RoleName } from '../../core/permissions.js';
import { normaliseIndianMobile } from '../../lib/phone.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { AccountService } from './account.service.js';
import type { UnitOfWork } from '../../db/unit-of-work.js';
import type { SessionRepository, UserFilter, UserRecord, UserRepository } from './identity.repository.js';

type UserAdminRepos = { users: UserRepository; sessions: SessionRepository; audit: AuditRepository };

/** Staff roles an admin can grant here. Parents are created by enrolment (Module 3). */
export const STAFF_ROLES = ['ADMIN', 'SUPER_COACH', 'COACH'] as const satisfies readonly RoleName[];
export type StaffRole = (typeof STAFF_ROLES)[number];

export interface InviteStaffInput {
  email: string;
  fullName: string;
  phone?: string | null | undefined;
  roles: StaffRole[];
}

export interface UpdateUserInput {
  status?: 'ACTIVE' | 'SUSPENDED' | undefined;
  roles?: StaffRole[] | undefined;
  resetMfa?: boolean | undefined;
  fullName?: string | undefined;
  email?: string | undefined;
  /** Empty or null removes the number. */
  phone?: string | null | undefined;
}

/** Public view of a user for admin screens (never exposes hashes or secrets). */
export interface UserSummary {
  id: string;
  email: string | null;
  phoneE164: string | null;
  fullName: string;
  status: UserRecord['status'];
  roles: RoleName[];
  mfaEnabled: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
}

export function toSummary(u: UserRecord): UserSummary {
  return {
    id: u.id, email: u.email, phoneE164: u.phoneE164, fullName: u.fullName, status: u.status,
    roles: u.roles, mfaEnabled: u.mfaEnabled, lastLoginAt: u.lastLoginAt, createdAt: u.createdAt,
  };
}

/** UC-71: invite staff, change roles, suspend/reactivate, reset 2FA, resend invites. */
export class UserAdminService {
  constructor(
    private readonly deps: {
      uow: UnitOfWork<UserAdminRepos>;
      accounts: AccountService;
      clock: Clock;
    },
  ) {}

  async list(filter: UserFilter): Promise<Page<UserSummary>> {
    const page = await this.deps.uow.repos.users.list(filter);
    return { ...page, items: page.items.map(toSummary) };
  }

  async invite(actor: ActorContext, input: InviteStaffInput): Promise<{ user: UserSummary; inviteUrl: string }> {
    const { accounts } = this.deps;
    const { users, audit } = this.deps.uow.repos;
    const email = input.email.trim().toLowerCase();
    const phone = input.phone ? normaliseIndianMobile(input.phone) : null;
    if (input.phone && !phone) throw new ValidationError('Enter a valid mobile number', [{ path: 'phone', message: 'Enter a valid 10-digit mobile number' }]);
    if (await users.findByEmail(email)) throw new ConflictError('Someone with this email already has an account');
    if (phone && (await users.findByPhone(phone))) throw new ConflictError('Someone with this mobile number already has an account');

    const user = await users.create({ email, phoneE164: phone, fullName: input.fullName.trim(), roles: input.roles, status: 'INVITED', grantedBy: actor.userId });
    const inviteUrl = await accounts.issueInvite(user);
    await audit.append(auditFrom(actor, { action: 'user.invite', entityType: 'user', entityId: user.id, after: toSummary(user) }));
    return { user: toSummary(user), inviteUrl };
  }

  async resendInvite(actor: ActorContext, id: string): Promise<{ inviteUrl: string }> {
    const user = await this.getUser(this.deps.uow.repos.users, id);
    if (user.status !== 'INVITED') throw new BusinessRuleError('NOT_INVITED', 'This person has already set up their account');
    const inviteUrl = await this.deps.accounts.issueInvite(user);
    await this.deps.uow.repos.audit.append(auditFrom(actor, { action: 'user.invite_resent', entityType: 'user', entityId: id }));
    return { inviteUrl };
  }

  /** The link to hand to a staff member: an invite if they have not set up yet, else a password reset. */
  async loginLink(actor: ActorContext, id: string): Promise<{ url: string; kind: 'INVITE' | 'RESET' }> {
    const user = await this.getUser(this.deps.uow.repos.users, id);
    if (user.roles.includes('PARENT')) throw new BusinessRuleError('PARENT_DETAILS', 'Parent details are changed from the child record, not here');
    if (user.status === 'SUSPENDED') throw new BusinessRuleError('USER_SUSPENDED', 'Activate this account first.');
    const invited = user.status === 'INVITED';
    const url = invited ? await this.deps.accounts.issueInvite(user) : await this.deps.accounts.issueResetLink(user);
    await this.deps.uow.repos.audit.append(auditFrom(actor, { action: invited ? 'user.invite_resent' : 'user.reset_link', entityType: 'user', entityId: id }));
    return { url, kind: invited ? 'INVITE' : 'RESET' };
  }

  update(actor: ActorContext, id: string, input: UpdateUserInput, change: ConfirmedChange): Promise<UserSummary> {
    return this.deps.uow.run((repos) => this.applyUpdate(repos, actor, id, input, change));
  }

  private async applyUpdate(
    { users, sessions, audit }: UserAdminRepos, actor: ActorContext, id: string, input: UpdateUserInput, change: ConfirmedChange,
  ): Promise<UserSummary> {
    const { clock } = this.deps;
    const before = await this.getUser(users, id);
    const isSelf = id === actor.userId;

    if (isSelf && (input.status === 'SUSPENDED' || (input.roles && !input.roles.includes('ADMIN')))) {
      throw new BusinessRuleError('SELF_LOCKOUT', 'You cannot suspend yourself or remove your own admin role');
    }
    if (before.roles.includes('PARENT') && input.roles) {
      throw new BusinessRuleError('PARENT_ROLES', 'Parent accounts are managed from enrolment, not here');
    }
    const details = input.fullName !== undefined || input.email !== undefined || input.phone !== undefined;
    if (details && before.roles.includes('PARENT')) {
      throw new BusinessRuleError('PARENT_DETAILS', 'Parent details are changed from the child record, not here');
    }
    const email = input.email?.trim().toLowerCase();
    const newEmail = email !== undefined && email !== before.email ? email : undefined;
    if (newEmail && (await users.findByEmail(newEmail))) throw new ConflictError('Someone with this email already has an account');
    let newPhone: string | null | undefined;
    if (input.phone !== undefined) {
      const phone = input.phone?.trim() ? normaliseIndianMobile(input.phone) : null;
      if (input.phone?.trim() && !phone) throw new ValidationError('Enter a valid mobile number', [{ path: 'phone', message: 'Enter a valid 10-digit mobile number' }]);
      if (phone !== before.phoneE164) newPhone = phone;
      if (newPhone && (await users.findByPhone(newPhone))) throw new ConflictError('Someone with this mobile number already has an account');
    }
    if (input.status === 'ACTIVE' && before.status === 'INVITED') {
      throw new BusinessRuleError('INVITE_PENDING', 'Invited people become active when they accept their invite');
    }
    const losesAdmin =
      before.roles.includes('ADMIN') && before.status === 'ACTIVE' &&
      (input.status === 'SUSPENDED' || (input.roles !== undefined && !input.roles.includes('ADMIN')));
    if (losesAdmin && (await users.countActiveWithRole('ADMIN')) <= 1) {
      throw new BusinessRuleError('LAST_ADMIN', 'There must always be at least one active admin');
    }

    const now = clock.now();
    if (input.roles) await users.setRoles(id, input.roles, actor.userId);
    if (input.fullName !== undefined) await users.setFullName(id, input.fullName.trim());
    if (newEmail) await users.setEmail(id, newEmail);
    if (newPhone !== undefined) await users.setPhone(id, newPhone);
    // Someone who never set a password goes back to "invited", so the invite can be sent again.
    const status = input.status === 'ACTIVE' && before.status === 'SUSPENDED' && !before.passwordHash ? 'INVITED' : input.status;
    if (status && status !== before.status) await users.setStatus(id, status);
    if (input.resetMfa) await users.setMfa(id, { totpSecretEnc: null, mfaEnabled: false, mfaLastStep: null });
    // Any change to access signs the person out everywhere so it takes effect immediately.
    if (input.status === 'SUSPENDED' || input.roles || input.resetMfa || (newEmail && !isSelf)) await sessions.revokeAllForUser(id, now);
    // A link sent to the old address must stop working.
    if (newEmail) await this.deps.accounts.revokeLinks(id);

    const after = await this.getUser(users, id);
    await audit.append(
      auditFrom(actor, {
        action: input.resetMfa ? 'user.update_reset_mfa' : 'user.update', entityType: 'user', entityId: id,
        before: toSummary(before), after: toSummary(after), reason: change.reason,
      }),
    );
    return toSummary(after);
  }

  private async getUser(users: UserRepository, id: string): Promise<UserRecord> {
    const user = await users.findById(id);
    if (!user) throw new NotFoundError('User', id);
    return user;
  }
}
