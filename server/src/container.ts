import type { PrismaClient } from '@prisma/client';
import type { AppConfig } from './config/env.js';
import { systemClock, type Clock } from './core/context.js';
import { PrismaUnitOfWork } from './db/unit-of-work.js';
import { Argon2PasswordHasher, type PasswordHasher } from './lib/password-hasher.js';
import { PrismaAuditRepository } from './modules/audit/audit.repository.js';
import { CenterService } from './modules/centers/center.service.js';
import type { HealthCheck } from './modules/health/health.routes.js';
import { AuthService } from './modules/identity/auth.service.js';
import {
  CachedPermissionRepository,
  PrismaPermissionRepository,
  PrismaSessionRepository,
  PrismaUserRepository,
} from './modules/identity/identity.repository.js';
import { ProgramService } from './modules/programs/program.service.js';

export interface Container {
  authService: AuthService;
  centerService: CenterService;
  programService: ProgramService;
  health: HealthCheck;
}

/**
 * Composition root: the ONLY place that knows concrete implementations.
 * Everything else depends on interfaces passed in through constructors.
 */
export function createContainer(
  config: AppConfig,
  prisma: PrismaClient,
  overrides: { clock?: Clock; hasher?: PasswordHasher } = {},
): Container {
  const clock = overrides.clock ?? systemClock;
  const hasher = overrides.hasher ?? new Argon2PasswordHasher();
  const uow = new PrismaUnitOfWork(prisma);

  const authService = new AuthService({
    users: new PrismaUserRepository(prisma),
    sessions: new PrismaSessionRepository(prisma),
    permissions: new CachedPermissionRepository(new PrismaPermissionRepository(prisma)),
    audit: new PrismaAuditRepository(prisma),
    hasher,
    clock,
    options: { sessionTtlHours: config.sessionTtlHours },
  });

  return {
    authService,
    centerService: new CenterService(uow, clock),
    programService: new ProgramService(uow, clock),
    health: { pingDatabase: async () => void (await prisma.$queryRaw`SELECT 1`) },
  };
}
