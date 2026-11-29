import type { PrismaClient } from '@prisma/client';
import type { AppConfig } from './config/env.js';
import { systemClock, type Clock } from './core/context.js';
import { PrismaUnitOfWork } from './db/unit-of-work.js';
import type { Notifier } from './integrations/notifier.js';
import { AesGcmFieldCipher } from './lib/field-crypto.js';
import { Argon2PasswordHasher, type PasswordHasher } from './lib/password-hasher.js';
import { TokenHasher } from './lib/token-hasher.js';
import { PrismaAuditRepository } from './modules/audit/audit.repository.js';
import { CenterService } from './modules/centers/center.service.js';
import type { HealthCheck } from './modules/health/health.routes.js';
import { AccessGatePolicy } from './modules/identity/access-gate.policy.js';
import { AccountService } from './modules/identity/account.service.js';
import { AuthService } from './modules/identity/auth.service.js';
import {
  CachedPermissionRepository,
  PrismaAuthTokenRepository,
  PrismaPermissionRepository,
  PrismaSessionRepository,
  PrismaUserRepository,
} from './modules/identity/identity.repository.js';
import { LoginGuard } from './modules/identity/login-guard.js';
import { MfaService } from './modules/identity/mfa.service.js';
import { OtpLoginService } from './modules/identity/otp-login.service.js';
import { SessionIssuer } from './modules/identity/session-issuer.js';
import { UserAdminService } from './modules/identity/user-admin.service.js';
import { PrismaLegalRepository } from './modules/legal/legal.repository.js';
import { LegalService } from './modules/legal/legal.service.js';
import { ProgramService } from './modules/programs/program.service.js';
import { EnrolmentService } from './modules/kids/enrolment.service.js';
import { KidQueryService } from './modules/kids/kid-query.service.js';
import { KidService } from './modules/kids/kid.service.js';
import { BatchService } from './modules/scheduling/batch.service.js';
import { HolidayService } from './modules/scheduling/holiday.service.js';
import { NoDependencies, type SessionDependencies } from './modules/scheduling/session-dependencies.js';
import { SessionGenerator } from './modules/scheduling/session-generator.js';
import { SessionService } from './modules/scheduling/session.service.js';

export interface Container {
  authService: AuthService;
  otpLoginService: OtpLoginService;
  mfaService: MfaService;
  accountService: AccountService;
  userAdminService: UserAdminService;
  legalService: LegalService;
  centerService: CenterService;
  programService: ProgramService;
  batchService: BatchService;
  holidayService: HolidayService;
  sessionService: SessionService;
  kidQueryService: KidQueryService;
  kidService: KidService;
  enrolmentService: EnrolmentService;
  health: HealthCheck;
}

export interface ContainerOverrides {
  clock?: Clock;
  hasher?: PasswordHasher;
  /** Later modules (demos, rosters, assignments) register what depends on a session. */
  sessionDependencies?: SessionDependencies;
}

/**
 * Composition root: the ONLY place that knows concrete implementations.
 * Everything else depends on interfaces passed in through constructors.
 */
export function createContainer(config: AppConfig, prisma: PrismaClient, notifier: Notifier, overrides: ContainerOverrides = {}): Container {
  const clock = overrides.clock ?? systemClock;
  const hasher = overrides.hasher ?? new Argon2PasswordHasher();
  const tokenHasher = new TokenHasher(config.authSecret);
  const cipher = new AesGcmFieldCipher(config.fieldEncryptionKey);
  const uow = new PrismaUnitOfWork(prisma);

  const users = new PrismaUserRepository(prisma);
  const sessions = new PrismaSessionRepository(prisma);
  const tokens = new PrismaAuthTokenRepository(prisma);
  const audit = new PrismaAuditRepository(prisma);
  const legal = new PrismaLegalRepository(prisma);
  const permissions = new CachedPermissionRepository(new PrismaPermissionRepository(prisma));

  const guard = new LoginGuard({ users, audit, clock });
  const issuer = new SessionIssuer({ sessions, users, audit, clock }, { staff: config.sessionTtlHours, parent: config.parentSessionTtlHours });
  const gates = new AccessGatePolicy(legal, config.mfaRequiredRoles);
  const accountService = new AccountService({ users, tokens, sessions, audit, hasher, tokenHasher, notifier, clock, appBaseUrl: config.appBaseUrl, passwordMinLength: config.passwordMinLength });

  const enrolmentService = new EnrolmentService({ uow, cipher, clock });

  return {
    authService: new AuthService({ users, sessions, tokens, permissions, audit, hasher, tokenHasher, cipher, guard, issuer, gates, clock }),
    otpLoginService: new OtpLoginService({ users, tokens, audit, tokenHasher, notifier, guard, issuer, clock }),
    mfaService: new MfaService({ users, audit, cipher, clock }),
    accountService,
    userAdminService: new UserAdminService({ uow, accounts: accountService, clock }),
    legalService: new LegalService({ legal, audit, gates, clock }),
    centerService: new CenterService(uow, clock),
    programService: new ProgramService(uow, clock),
    batchService: new BatchService({ uow, generator: new SessionGenerator(clock), dependencies: overrides.sessionDependencies ?? new NoDependencies(), clock, enrolments: enrolmentService }),
    holidayService: new HolidayService({ uow, clock, enrolments: enrolmentService }),
    sessionService: new SessionService({ uow, clock, enrolments: enrolmentService }),
    kidQueryService: new KidQueryService({ uow, clock }),
    kidService: new KidService({ uow, cipher, clock, accounts: accountService }),
    enrolmentService,
    health: { pingDatabase: async () => void (await prisma.$queryRaw`SELECT 1`) },
  };
}
