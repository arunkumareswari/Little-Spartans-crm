import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createContainer, type Container, type ContainerOverrides } from '../src/container.js';
import { DEFAULT_ROLE_PERMISSIONS, ROLES, type RoleName } from '../src/core/permissions.js';
import { createPrismaClient } from '../src/lib/prisma.js';
import { MemoryNotifier } from '../src/integrations/notifier.js';
import { PlainTextHasher, TEST_AUTH_SECRET, TEST_FIELD_KEY } from './fakes.js';

export const WEB_ORIGIN = 'http://localhost:5173';
export const TEST_PASSWORD = 'a-very-long-test-password';

export interface TestContext {
  app: FastifyInstance;
  prisma: PrismaClient;
  notifier: MemoryNotifier;
  container: Container;
}

export async function createTestContext(env: Record<string, string> = {}, overrides: ContainerOverrides = {}): Promise<TestContext> {
  const config = loadConfig({
    LOGIN_RATE_LIMIT_PER_MINUTE: '1000',
    RATE_LIMIT_PER_IP_PER_MINUTE: '100000',
    RATE_LIMIT_PER_USER_PER_MINUTE: '100000',
    AUTH_SECRET: TEST_AUTH_SECRET,
    FIELD_ENCRYPTION_KEY: TEST_FIELD_KEY,
    APP_BASE_URL: 'http://localhost:5173',
    // Gates are tested explicitly in identity.int.test.ts; other suites run without them.
    MFA_REQUIRED_ROLES: '',
    NODE_ENV: 'test',
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://postgres@localhost:5432/ls_test?schema=public',
    WEB_ORIGINS: WEB_ORIGIN,
    ...env,
  });
  const prisma = createPrismaClient(config.databaseUrl);
  // Fast hasher keeps the suite quick; argon2 itself is covered by its own library.
  const notifier = new MemoryNotifier();
  const container = createContainer(config, prisma, notifier, { hasher: new PlainTextHasher(), ...overrides });
  const app = await buildApp(config, container);
  await app.ready();
  return { app, prisma, notifier, container };
}

/** Clears data between tests. Audit logs are append-only, so we TRUNCATE (which bypasses row triggers). */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE evaluation_skills, development_dimensions, observation_points, compensation_slot_bookings, compensation_slots, app_settings, day_notes, session_details, batch_waitlist, domain_events, id_sequences, consents, guardianships, enrolments, children, parents, sessions, holidays, batches, audit_logs, auth_sessions, auth_tokens, document_acceptances, legal_documents, user_roles, users, role_permissions, centers, programs, equipment_items, attendance, coach_leaves, coach_attendance, compensation_bookings, compensation_credits RESTART IDENTITY CASCADE',
  );
  await prisma.rolePermission.createMany({
    data: ROLES.flatMap((role) => DEFAULT_ROLE_PERMISSIONS[role].map((permission) => ({ role, permission }))),
  });
}

export async function createUser(prisma: PrismaClient, role: RoleName, email = `${role.toLowerCase()}@test.local`, extra: { phoneE164?: string; mfaEnabled?: boolean } = {}) {
  return prisma.user.create({
    data: {
      ...extra,
      email,
      fullName: `Test ${role}`,
      passwordHash: await new PlainTextHasher().hash(TEST_PASSWORD),
      status: 'ACTIVE',
      roles: { create: [{ role }] },
    },
  });
}

/** Logs in and returns the Cookie header value to use on later requests. */
export async function loginAs(ctx: TestContext, role: RoleName): Promise<string> {
  const email = `${role.toLowerCase()}@test.local`;
  if (!(await ctx.prisma.user.findUnique({ where: { email } }))) await createUser(ctx.prisma, role, email);
  const res = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password: TEST_PASSWORD } });
  if (res.statusCode !== 200) throw new Error(`login failed: ${res.statusCode} ${res.body}`);
  const cookie = res.cookies.find((c) => c.name === 'ls_session');
  return `ls_session=${cookie!.value}`;
}
