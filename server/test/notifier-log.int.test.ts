// Regression guard: with the production notifier and logger, no OTP code, invite or reset link, link
// token, session cookie or password ever reaches the log output, across the full sign-in flows. R2-05: nor does a
// recipient's full email address or phone number; the masked forms are logged instead.
import { Writable } from 'node:stream';
import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createContainer } from '../src/container.js';
import { createLogNotifier, MemoryNotifier, type Notifier } from '../src/integrations/notifier.js';
import { createLogger } from '../src/lib/logger.js';
import { createPrismaClient } from '../src/lib/prisma.js';
import { PlainTextHasher, TEST_AUTH_SECRET, TEST_FIELD_KEY } from './fakes.js';
import { createUser, resetDatabase, TEST_PASSWORD, WEB_ORIGIN } from './helpers.js';

let app: FastifyInstance;
let prisma: PrismaClient;
const lines: string[] = [];
const sent = new MemoryNotifier();

beforeAll(async () => {
  const config = loadConfig({
    LOGIN_RATE_LIMIT_PER_MINUTE: '1000', RATE_LIMIT_PER_IP_PER_MINUTE: '100000', RATE_LIMIT_PER_USER_PER_MINUTE: '100000',
    AUTH_SECRET: TEST_AUTH_SECRET, FIELD_ENCRYPTION_KEY: TEST_FIELD_KEY, APP_BASE_URL: WEB_ORIGIN, MFA_REQUIRED_ROLES: '',
    NODE_ENV: 'test', WEB_ORIGINS: WEB_ORIGIN,
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://postgres@localhost:5432/ls_test?schema=public',
  });
  // Exactly what server.ts builds in production, writing into memory instead of stdout.
  const sink = new Writable({ write(chunk, _enc, done) { lines.push(String(chunk)); done(); } });
  const logger = createLogger({ logLevel: 'info', nodeEnv: 'production' }, sink);
  const production = createLogNotifier('production', logger);
  // The test also keeps each message so it knows which secrets to look for.
  const tee: Notifier = { send: async (m) => { await sent.send(m); await production.send(m); } };
  prisma = createPrismaClient(config.databaseUrl);
  app = await buildApp(config, createContainer(config, prisma, tee, { hasher: new PlainTextHasher() }), logger);
  await app.ready();
  await resetDatabase(prisma);
});
afterAll(async () => { await app.close(); await prisma.$disconnect(); });

const tokenOf = (link: string) => new URL(link).hash.replace('#token=', '');
const post = (url: string, payload: object, cookie?: string) =>
  app.inject({ method: 'POST', url, payload, headers: { origin: WEB_ORIGIN, ...(cookie ? { cookie } : {}) } });

it('never writes OTP codes, invite or reset links, tokens, cookies or passwords to the production log', async () => {
  const secrets: string[] = [TEST_PASSWORD];

  await createUser(prisma, 'ADMIN', 'admin@test.local');
  const login = await post('/api/v1/auth/login', { email: 'admin@test.local', password: TEST_PASSWORD });
  const session = login.cookies.find((c) => c.name === 'ls_session')!.value;
  const admin = `ls_session=${session}`;
  secrets.push(session);

  // Invite, resend, inspect and accept.
  const invited = await post('/api/v1/users', { email: 'coach@test.local', fullName: 'Coach Karthik', roles: ['COACH'] }, admin);
  expect(invited.statusCode).toBe(201);
  const resent = await post(`/api/v1/users/${invited.json().user.id}/resend-invite`, {}, admin);
  const inviteLink: string = resent.json().inviteUrl;
  secrets.push(invited.json().inviteUrl, tokenOf(invited.json().inviteUrl), inviteLink, tokenOf(inviteLink));
  expect((await post('/api/v1/auth/invite/inspect', { token: tokenOf(inviteLink) })).statusCode).toBe(200);
  expect((await post('/api/v1/auth/invite/accept', { token: tokenOf(inviteLink), password: 'green-mango-river-ninety' })).statusCode).toBe(204);
  secrets.push('green-mango-river-ninety');

  // Forgot and reset password.
  expect((await post('/api/v1/auth/password/forgot', { email: 'coach@test.local' })).statusCode).toBe(202);
  const resetLink = sent.last('PASSWORD_RESET')!.params.link!;
  secrets.push(resetLink, tokenOf(resetLink));
  expect((await post('/api/v1/auth/password/reset', { token: tokenOf(resetLink), password: 'blue-kettle-orbit-seventy' })).statusCode).toBe(204);
  secrets.push('blue-kettle-orbit-seventy');

  // Parent OTP over WhatsApp.
  await createUser(prisma, 'PARENT', 'parent@test.local', { phoneE164: '+919876543210' });
  expect((await post('/api/v1/auth/otp/request', { phone: '98765 43210' })).statusCode).toBe(202);
  const code = sent.last('OTP_LOGIN')!.params.code!;
  const otp = await post('/api/v1/auth/otp/verify', { phone: '9876543210', code });
  expect(otp.statusCode).toBe(200);
  secrets.push(code, otp.cookies.find((c) => c.name === 'ls_session')!.value);

  const log = lines.join('');
  // The guard is only meaningful if the messages were logged at all.
  for (const template of ['LOGIN_INVITE', 'PASSWORD_RESET', 'OTP_LOGIN']) expect(log).toContain(`[notifier:log] ${template}`);
  expect(log).toContain('[redacted]');
  // R2-05: recipients appear only masked.
  const recipients = ['admin@test.local', 'coach@test.local', '+919876543210', '9876543210', '98765 43210'];
  for (const recipient of recipients) expect(log.includes(recipient), `a recipient (${recipient}) was written to the log`).toBe(false);
  expect(log).toContain('co***@test.local');
  expect(log).toContain('+91 ••••• •3210');
  for (const secret of secrets) {
    expect(secret.length).toBeGreaterThanOrEqual(6);
    expect(log.includes(secret), 'a secret was written to the log').toBe(false);
  }
});
