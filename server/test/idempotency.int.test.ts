// F-11: Idempotency-Key on create endpoints. The API runs as ls_app (test/helpers.ts), so this also proves
// the grants on idempotency_keys are enough.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { purgeIdempotencyKeys } from '../src/db/idempotency.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

const clock = new FakeClock(new Date('2026-11-29T04:30:00Z')); // Sun 29 Nov 2026, 10:00 IST
let ctx: TestContext;
let batchId: string;
let admin: Record<string, string>;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  const centerId = (await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } })).id;
  const programId = (await ctx.prisma.program.create({ data: { name: 'Multi-Sports Gamers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } })).id;
  admin = { cookie: await loginAs(ctx, 'ADMIN'), origin: WEB_ORIGIN };
  const batch = await ctx.app.inject({ method: 'POST', url: '/api/v1/batches', headers: admin, payload: { programId, centerId, name: 'Gamers Tue/Thu', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: '2026-12-01' } });
  expect(batch.statusCode, batch.body).toBe(201);
  batchId = batch.json().batch.id;
});

const kid = (firstName = 'Aarav', phone = '98400 12345') => ({
  child: { firstName, dob: '2022-03-10', specialNeeds: false },
  guardians: [{ phone, fullName: 'Priya', relationship: 'MOTHER' }],
  consent: { dataProcessing: true, photoVideo: false, whatsapp: true },
  enrolment: { batchId, startDate: '2026-12-01' },
});
const postKid = (payload: object, key?: string) =>
  ctx.app.inject({ method: 'POST', url: '/api/v1/kids', headers: { ...admin, ...(key ? { 'idempotency-key': key } : {}) }, payload });

describe('F-11 Idempotency-Key on POST /kids', () => {
  it('two identical parallel requests with one key create exactly one child and both get its record', async () => {
    const [a, b] = await Promise.all([postKid(kid(), 'enrol-key-0001'), postKid(kid(), 'enrol-key-0001')]);
    expect([a.statusCode, b.statusCode], `${a.body} ${b.body}`).toEqual([201, 201]);
    expect(a.json().id).toBe(b.json().id);
    expect(await ctx.prisma.child.count()).toBe(1);
    expect(await ctx.prisma.enrolment.count()).toBe(1);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'child.create' } })).toBe(1);
    const stored = await ctx.prisma.idempotencyKey.findFirstOrThrow({ where: { key: 'enrol-key-0001' } });
    expect(stored).toMatchObject({ responseStatus: 201, responseBody: { childId: a.json().id } });
  });

  it('a different key creates a second child', async () => {
    expect((await postKid(kid('Aarav'), 'enrol-key-0001')).statusCode).toBe(201);
    expect((await postKid(kid('Diya', '98400 54321'), 'enrol-key-0002')).statusCode).toBe(201);
    expect(await ctx.prisma.child.count()).toBe(2);
  });

  it('the same key with a different body is refused with 422 IDEMPOTENCY_KEY_REUSED', async () => {
    expect((await postKid(kid('Aarav'), 'enrol-key-0001')).statusCode).toBe(201);
    const reused = await postKid(kid('Diya', '98400 54321'), 'enrol-key-0001');
    expect(reused.statusCode).toBe(422);
    expect(reused.json().code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await ctx.prisma.child.count()).toBe(1);
  });

  it('a refused create stores nothing, so a corrected retry with the same key works', async () => {
    const refused = await postKid({ ...kid(), consent: { dataProcessing: false, photoVideo: false, whatsapp: true } }, 'enrol-key-0001');
    expect(refused.statusCode).toBe(422);
    expect(await ctx.prisma.idempotencyKey.count()).toBe(0);
    expect((await postKid(kid(), 'enrol-key-0001')).statusCode).toBe(201);
  });

  it('without a key the behaviour is unchanged, and a malformed key is a 400', async () => {
    expect((await postKid(kid())).statusCode).toBe(201);
    expect((await postKid(kid('Diya', '98400 54321'))).statusCode).toBe(201);
    expect(await ctx.prisma.idempotencyKey.count()).toBe(0);
    expect((await postKid(kid('Kavin', '98400 99999'), 'short')).statusCode).toBe(400);
  });

  it('keys are per user: the same key held by another user does not replay or block', async () => {
    await loginAs(ctx, 'SUPER_COACH');
    const other = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'super_coach@test.local' } });
    await ctx.prisma.idempotencyKey.create({ data: { key: 'enrol-key-0001', userId: other.id, requestHash: 'another request', responseStatus: 201, responseBody: { childId: 'someone else' } } });
    const res = await postKid(kid(), 'enrol-key-0001');
    expect(res.statusCode, res.body).toBe(201);
    expect(await ctx.prisma.child.count()).toBe(1);
    expect(await ctx.prisma.idempotencyKey.count({ where: { key: 'enrol-key-0001' } })).toBe(2);
  });

  it('the nightly purge (as ls_app) deletes keys older than 48 hours only', async () => {
    await postKid(kid(), 'enrol-key-0001');
    await ctx.prisma.idempotencyKey.updateMany({ data: { createdAt: new Date('2026-11-27T04:00:00Z') } }); // 48.5 hours old
    await postKid(kid('Diya', '98400 54321'), 'enrol-key-0002');
    await ctx.prisma.idempotencyKey.updateMany({ where: { key: 'enrol-key-0002' }, data: { createdAt: new Date('2026-11-27T05:00:00Z') } }); // 47.5 hours old
    expect(await purgeIdempotencyKeys(ctx.appPrisma, clock.now())).toBe(1);
    expect((await ctx.prisma.idempotencyKey.findMany()).map((k) => k.key)).toEqual(['enrol-key-0002']);
  });
});

describe('F-07 Idempotency-Key on lead, make-up slot and extra class creates', () => {
  const post = (url: string, payload: object, key: string) =>
    ctx.app.inject({ method: 'POST', url: `/api/v1${url}`, headers: { ...admin, 'idempotency-key': key }, payload });
  const twice = async (url: string, payload: object, key: string) => {
    const first = await post(url, payload, key);
    const again = await post(url, payload, key);
    expect([first.statusCode, again.statusCode], `${first.body} ${again.body}`).toEqual([201, 201]);
    return [first.json(), again.json()];
  };

  it('a repeated lead create returns the first lead', async () => {
    const [a, b] = await twice('/leads', { source: 'WALK_IN', parentName: 'Priya', phone: '98400 12345' }, 'lead-key-0001');
    expect(b.id).toBe(a.id);
    expect(await ctx.prisma.lead.count()).toBe(1);
  });

  it('a repeated make-up slot create makes one slot', async () => {
    const batch = await ctx.prisma.batch.findUniqueOrThrow({ where: { id: batchId } });
    const [a, b] = await twice('/compensation-slots', { centerId: batch.centerId, programId: batch.programId, batchLabel: 'Make-up A', date: '2026-12-12', startTime: '08:00', endTime: '09:00', capacity: 2 }, 'slot-key-0001');
    expect(b.id).toBe(a.id);
    expect(await ctx.prisma.compensationSlot.count()).toBe(1);
  });

  it('a repeated extra class create adds the class once', async () => {
    const before = await ctx.prisma.session.count();
    const [a, b] = await twice('/class-plan/sessions', { batchId, dates: ['2026-12-05'], startTime: '08:00', endTime: '09:00' }, 'class-key-0001');
    expect(b).toEqual(a);
    expect(await ctx.prisma.session.count()).toBe(before + 1);
  });
});
