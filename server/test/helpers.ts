import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createContainer, type Container, type ContainerOverrides } from '../src/container.js';
import { DEFAULT_ROLE_PERMISSIONS, ROLES, type RoleName } from '../src/core/permissions.js';
import { createPrismaClient } from '../src/lib/prisma.js';
import { MemoryNotifier } from '../src/integrations/notifier.js';
import { noPlaceLookup } from '../src/integrations/place-lookup.js';
import { PlainTextHasher, TEST_AUTH_SECRET, TEST_FIELD_KEY } from './fakes.js';

export const WEB_ORIGIN = 'http://localhost:5173';
export const TEST_PASSWORD = 'a-very-long-test-password';

export interface TestContext {
  app: FastifyInstance;
  /** Owner connection: test setup, truncation and assertions only. */
  prisma: PrismaClient;
  /** R2-02: the connection the API under test uses, as the least-privilege role `ls_app`. */
  appPrisma: PrismaClient;
  notifier: MemoryNotifier;
  container: Container;
}

/** The ls_app URL made by test/global-setup.ts (random password per run). */
export function appDatabaseUrl(): string {
  const url = process.env.TEST_APP_DATABASE_URL;
  if (!url) throw new Error('TEST_APP_DATABASE_URL is missing: run the tests through vitest so test/global-setup.ts sets it');
  return url;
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
  // R2-02: the API runs exactly as in production, connected as ls_app; it is closed with the app.
  const appPrisma = createPrismaClient(appDatabaseUrl());
  // Fast hasher keeps the suite quick; argon2 itself is covered by its own library.
  const notifier = new MemoryNotifier();
  const container = createContainer(config, appPrisma, notifier, { hasher: new PlainTextHasher(), placeLookup: noPlaceLookup, ...overrides });
  const app = await buildApp(config, container);
  app.addHook('onClose', async () => { await appPrisma.$disconnect(); });
  await app.ready();
  return { app, prisma, appPrisma, notifier, container };
}

/** Clears data between tests. Audit logs are append-only, so we TRUNCATE (which bypasses row triggers). */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE push_subscriptions, push_keys, whatsapp_chat_reads, whatsapp_contacts, whatsapp_automation_events, whatsapp_messages, whatsapp_campaigns, whatsapp_templates, whatsapp_connection, payments, offer_plans, offers, membership_plans, evaluation_skills, development_dimensions, observation_points, compensation_slot_bookings, compensation_slots, app_settings, day_notes, session_details, batch_waitlist, domain_events, id_sequences, consents, guardianships, enrolments, children, parents, sessions, holidays, batches, audit_logs, auth_sessions, auth_tokens, document_acceptances, legal_documents, user_roles, users, role_permissions, centers, programs, equipment_items, attendance, coach_leaves, coach_attendance, compensation_bookings, compensation_credits RESTART IDENTITY CASCADE',
  );
  // The automation rows come with the migration (the app may only update them): reset, not truncate.
  await prisma.$executeRawUnsafe(
    `UPDATE whatsapp_automations SET enabled = false, enabled_at = NULL, template_name = NULL, template_language = NULL, params = '[]',
            offset_days = CASE key WHEN 'FEE_DUE_REMINDER' THEN 3 WHEN 'FEE_OVERDUE' THEN 8 ELSE 0 END, updated_by = NULL`,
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
