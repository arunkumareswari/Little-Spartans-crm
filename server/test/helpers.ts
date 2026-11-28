import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createContainer } from '../src/container.js';
import { DEFAULT_ROLE_PERMISSIONS, ROLES, type RoleName } from '../src/core/permissions.js';
import { createPrismaClient } from '../src/lib/prisma.js';
import { PlainTextHasher } from './fakes.js';

export const WEB_ORIGIN = 'http://localhost:5173';
export const TEST_PASSWORD = 'a-very-long-test-password';

export interface TestContext {
  app: FastifyInstance;
  prisma: PrismaClient;
}

export async function createTestContext(env: Record<string, string> = {}): Promise<TestContext> {
  const config = loadConfig({
    LOGIN_RATE_LIMIT_PER_MINUTE: '1000',
    NODE_ENV: 'test',
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://postgres@localhost:5432/ls_test?schema=public',
    WEB_ORIGINS: WEB_ORIGIN,
    ...env,
  });
  const prisma = createPrismaClient(config.databaseUrl);
  // Fast hasher keeps the suite quick; argon2 itself is covered by its own library.
  const app = await buildApp(config, createContainer(config, prisma, { hasher: new PlainTextHasher() }));
  await app.ready();
  return { app, prisma };
}

/** Clears data between tests. Audit logs are append-only, so we TRUNCATE (which bypasses row triggers). */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE audit_logs, auth_sessions, document_acceptances, user_roles, users, role_permissions, centers, programs RESTART IDENTITY CASCADE',
  );
  await prisma.rolePermission.createMany({
    data: ROLES.flatMap((role) => DEFAULT_ROLE_PERMISSIONS[role].map((permission) => ({ role, permission }))),
  });
}

export async function createUser(prisma: PrismaClient, role: RoleName, email = `${role.toLowerCase()}@test.local`) {
  return prisma.user.create({
    data: {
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
