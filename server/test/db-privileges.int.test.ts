// R2-02: the API connects as `ls_app`, a role that cannot change the audit log, the schema or its own rights.
// The plan below must match migration 20261221100000_app_role_least_privilege. A table without an explicit
// decision here (for example one added by a new migration) fails the first test.
import { Prisma, type PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '../src/lib/prisma.js';
import { FakeClock } from './fakes.js';
import { appDatabaseUrl, createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

type Grant = 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';
const S: Grant[] = ['SELECT'];
const SI: Grant[] = ['SELECT', 'INSERT'];
const SID: Grant[] = ['SELECT', 'INSERT', 'DELETE'];
const SU: Grant[] = ['SELECT', 'UPDATE'];
const SIU: Grant[] = ['SELECT', 'INSERT', 'UPDATE'];
const SIUD: Grant[] = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];

const PLAN: Record<string, Grant[]> = {
  audit_logs: SI,
  role_permissions: S,
  legal_documents: SI, lead_activities: SI, domain_events: SI, child_observation_scores: SI,
  user_roles: SID,
  auth_sessions: SIUD, auth_tokens: SIUD, sessions: SIUD, day_notes: SIUD, batch_waitlist: SIUD,
  guardianships: SIUD, offer_plans: SIUD, center_equipment: SIUD, child_evaluation_scores: SIUD, idempotency_keys: SIUD, coach_calendar_events: SIU, whatsapp_chat_reads: SIU, push_keys: SI, push_subscriptions: SIUD,
  users: SIUD, membership_plans: SIUD, offers: SIU, payments: SIU, centers: SIU, programs: SIU, batches: SIU, coach_assignments: SIU, session_details: SIU, app_settings: SIU,
  class_moves: SIU, compensation_slots: SIU, compensation_slot_bookings: SIU, compensation_credits: SIU, compensation_bookings: SIU,
  whatsapp_connection: SIU, whatsapp_messages: SIU, whatsapp_templates: SIUD, whatsapp_campaigns: SIU, whatsapp_automations: SU, whatsapp_automation_events: SI, whatsapp_contacts: SIUD,
  holidays: SIU, parents: SIUD, children: SIUD, consents: SIUD, enrolments: SIUD, child_comments: SID, id_sequences: SIU, leads: SIU,
  demo_bookings: SIU, coaches: SIUD, coach_sensitive: SIU, equipment_items: SIU, equipment_requests: SIU,
  attendance: SIU, coach_leaves: SIU, coach_attendance: SIU, coach_ratings: SIU, evaluation_skills: SIU,
  child_evaluations: SIU, badges: SIU, milestones: SIU, child_badge_progress: SIU, child_achievements: SIU,
  development_dimensions: SIU, observation_points: SIU, child_observations: SIU, document_acceptances: SIU,
  coach_issues: SIU,
};
const NOT_FOR_THE_APP = ['_prisma_migrations'];
const ALL_PRIVILEGES = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] as const;

let ctx: TestContext; // ctx.prisma = owner, ctx.appPrisma = ls_app (the API's connection)
let app: PrismaClient; // a separate ls_app connection for the refused statements

beforeAll(async () => {
  ctx = await createTestContext({}, { clock: new FakeClock(new Date('2026-11-29T04:30:00Z')) }); // Sun 29 Nov 2026, 10:00 IST
  app = createPrismaClient(appDatabaseUrl());
  // Safety: the destructive statements below must never run as a role that could succeed.
  const [me] = await app.$queryRaw<{ user: string; super: boolean }[]>`SELECT current_user AS "user", rolsuper AS "super" FROM pg_roles WHERE rolname = current_user`;
  if (me?.super) throw new Error('TEST_APP_DATABASE_URL connects as a superuser; refusing to run the privilege tests');
});
afterAll(async () => {
  await app.$disconnect();
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

/** Runs one statement as ls_app inside a transaction that is always rolled back, and returns the database error. */
async function refused(sql: string): Promise<string> {
  class Rollback extends Error {}
  try {
    await app.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(sql);
      throw new Rollback();
    });
  } catch (error) {
    if (error instanceof Rollback) return 'ALLOWED';
    return error instanceof Prisma.PrismaClientKnownRequestError || error instanceof Error ? error.message : String(error);
  }
  return 'ALLOWED';
}
const PERMISSION = /permission denied|must be owner/i;

describe('R2-02 ls_app role', () => {
  it('has an explicit privilege decision for every table, and exactly the planned grants', async () => {
    const tables = (await ctx.prisma.$queryRaw<{ name: string }[]>`
      SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`)
      .map((t) => t.name).filter((t) => !NOT_FOR_THE_APP.includes(t)).sort();
    const undecided = tables.filter((t) => !(t in PLAN));
    expect(undecided, 'new table(s) without a GRANT decision for ls_app: add them to the migration and to PLAN').toEqual([]);
    expect(Object.keys(PLAN).sort()).toEqual(tables);

    const rows = await ctx.prisma.$queryRaw<{ name: string; privilege: string; granted: boolean }[]>`
      SELECT t.name, p.privilege, has_table_privilege('ls_app', 'public.' || quote_ident(t.name), p.privilege) AS granted
      FROM unnest(${[...tables, ...NOT_FOR_THE_APP]}::text[]) AS t(name), unnest(${[...ALL_PRIVILEGES]}::text[]) AS p(privilege)`;
    const actual: Record<string, string[]> = {};
    for (const r of rows) if (r.granted) (actual[r.name] ??= []).push(r.privilege);
    const expected = Object.fromEntries(Object.entries(PLAN).map(([t, g]) => [t, [...g].sort()]));
    expect(Object.fromEntries(Object.entries(actual).map(([t, g]) => [t, g.sort()]))).toEqual(expected);
  });

  it('is not a superuser and cannot create databases, roles or bypass row security', async () => {
    const [role] = await app.$queryRaw<{ user: string; rolsuper: boolean; rolcreatedb: boolean; rolcreaterole: boolean; rolbypassrls: boolean; rolreplication: boolean }[]>`
      SELECT current_user AS "user", rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolreplication FROM pg_roles WHERE rolname = current_user`;
    expect(role).toEqual({ user: 'ls_app', rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolbypassrls: false, rolreplication: false });
  });

  it.each([
    ['TRUNCATE audit_logs', 'TRUNCATE audit_logs'],
    ['UPDATE audit_logs', 'UPDATE audit_logs SET action = action'],
    ['DELETE FROM audit_logs', 'DELETE FROM audit_logs'],
    ['DISABLE TRIGGER on audit_logs', 'ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_no_update_delete'],
    ['DROP TABLE audit_logs', 'DROP TABLE audit_logs'],
    ['CREATE TABLE in public', 'CREATE TABLE public.zz_probe (id int)'],
  ])('refuses %s with a permission error', async (_name, sql) => {
    expect(await refused(sql)).toMatch(PERMISSION);
  });

  it('cannot give itself more rights: GRANT is a no-op without the grant option', async () => {
    // Inside a transaction that is rolled back, so a wrongly privileged connection cannot keep the grant.
    let after: { t: boolean; u: boolean; d: boolean } | undefined;
    await app.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('GRANT TRUNCATE, UPDATE, DELETE ON audit_logs TO ls_app'); // Postgres only warns
      [after] = await tx.$queryRaw<{ t: boolean; u: boolean; d: boolean }[]>`
        SELECT has_table_privilege('ls_app', 'public.audit_logs', 'TRUNCATE') AS t, has_table_privilege('ls_app', 'public.audit_logs', 'UPDATE') AS u,
               has_table_privilege('ls_app', 'public.audit_logs', 'DELETE') AS d`;
      await tx.$executeRawUnsafe('REVOKE TRUNCATE, UPDATE, DELETE ON audit_logs FROM ls_app'); // no-op for ls_app; undoes a wrong grant
    });
    expect(after).toEqual({ t: false, u: false, d: false });
  });

  it('runs a normal operation: the API (as ls_app) enrols a kid and writes the audit row', async () => {
    const [who] = await ctx.appPrisma.$queryRaw<{ user: string }[]>`SELECT current_user AS "user"`;
    expect(who?.user).toBe('ls_app');
    await resetDatabase(ctx.prisma);
    const centerId = (await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } })).id;
    const programId = (await ctx.prisma.program.create({ data: { name: 'Multi-Sports Gamers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } })).id;
    const headers = { cookie: await loginAs(ctx, 'ADMIN'), origin: WEB_ORIGIN };
    const batch = await ctx.app.inject({ method: 'POST', url: '/api/v1/batches', headers, payload: { programId, centerId, name: 'Gamers Tue/Thu', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 4, validFrom: '2026-12-01' } });
    expect(batch.statusCode, batch.body).toBe(201);
    const kid = await ctx.app.inject({
      method: 'POST', url: '/api/v1/kids', headers,
      payload: {
        child: { firstName: 'Aarav', dob: '2022-03-10', specialNeeds: false },
        guardians: [{ phone: '98400 12345', fullName: 'Priya', relationship: 'MOTHER' }],
        consent: { dataProcessing: true, photoVideo: false, whatsapp: true },
        enrolment: { batchId: batch.json().batch.id, startDate: '2026-12-01' },
      },
    });
    expect(kid.statusCode, kid.body).toBe(201);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'child.create', entityId: kid.json().id } })).toBe(1);
  });
});
