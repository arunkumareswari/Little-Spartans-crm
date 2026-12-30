import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock, MemoryFileStore } from './fakes.js';
import { createTestContext, createUser, loginAs, resetDatabase, TEST_PASSWORD, WEB_ORIGIN, type TestContext } from './helpers.js';

// Tue 1 Dec 2026. The batch runs Tue and Thu 17:00-18:00 IST (11:30-12:30 UTC).
const clock = new FakeClock(new Date('2026-12-01T10:00:00Z'));
const at = (iso: string) => {
  clock.current = new Date(iso);
};
const files = new MemoryFileStore();
// A tiny but real JPEG start (magic bytes ff d8 ff) and PNG start, as the browser would send them.
const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64')}`;
const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9]).toString('base64')}`;
let ctx: TestContext;
let tue: string;
let thu: string;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock, fileStore: files });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
const api = (method: Method, url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers, ...(payload ? { payload } : {}) });
const checkIn = async (sessionId: string, extra: object = {}) => api('POST', '/coach-attendance/check-in', await as('COACH'), { sessionId, ...extra });
const checkOut = async (sessionId: string, extra: object = {}) => api('POST', '/coach-attendance/check-out', await as('COACH'), { sessionId, ...extra });

beforeEach(async () => {
  at('2026-12-01T10:00:00Z');
  files.files.clear();
  await resetDatabase(ctx.prisma);
  const center = await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } });
  const program = await ctx.prisma.program.create({ data: { name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } });
  const admin = await as('ADMIN');
  const batch = (await api('POST', '/batches', admin, { programId: program.id, centerId: center.id, name: 'Movers KK', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: '2026-12-01' })).json().batch.id;
  const sessions = (await api('GET', `/sessions?from=2026-12-01&to=2026-12-15&batchId=${batch}`, admin)).json().items as Array<{ id: string; sessionDate: string }>;
  tue = sessions.find((s) => s.sessionDate === '2026-12-01')!.id;
  thu = sessions.find((s) => s.sessionDate === '2026-12-03')!.id;
  await as('COACH');
  const user = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
  const coach = await ctx.prisma.coach.create({ data: { userId: user.id, code: 'COACH-0001', joinedOn: new Date('2026-01-01') } });
  const res = await api('POST', '/coach-assignments', await as('SUPER_COACH'), { coachId: coach.id, role: 'COACH_1', sessionIds: [tue] });
  expect(res.statusCode, res.body).toBe(201);
});

describe('check-in', () => {
  it('CA-02 + CA-04 on time is PRESENT, with the location stored', async () => {
    at('2026-12-01T11:25:00Z'); // 16:55 IST
    const res = await checkIn(tue, { lat: 13.0827, lng: 80.2707 });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().status).toBe('PRESENT');
    const row = await ctx.prisma.coachAttendance.findFirstOrThrow();
    expect(Number(row.checkInLat)).toBeCloseTo(13.0827, 4);
  });

  it('CA-04 more than 10 minutes after the start is LATE; exactly 10 is still on time', async () => {
    at('2026-12-01T11:40:00Z');
    expect((await checkIn(tue)).json().status).toBe('PRESENT');
    await ctx.prisma.coachAttendance.deleteMany();
    at('2026-12-01T11:41:00Z');
    expect((await checkIn(tue)).json().status).toBe('LATE');
  });

  it('CA-02 not before the window opens, not after the session ends', async () => {
    at('2026-12-01T10:00:00Z'); // 15:30 IST, 90 minutes early
    const early = await checkIn(tue);
    expect(early.statusCode).toBe(422);
    expect(early.json().code).toBe('CHECK_IN_NOT_OPEN');
    at('2026-12-01T12:31:00Z');
    expect((await checkIn(tue)).json().code).toBe('CHECK_IN_CLOSED');
  });

  it('CA-03 only once per session', async () => {
    at('2026-12-01T11:30:00Z');
    expect((await checkIn(tue)).statusCode).toBe(200);
    const again = await checkIn(tue);
    expect(again.statusCode).toBe(409);
    expect(again.json().code).toBe('ALREADY_CHECKED_IN');
  });

  it('CA-01 only an assigned coach, only a session that can happen, and only coaches', async () => {
    at('2026-12-03T11:30:00Z');
    expect((await checkIn(thu)).statusCode).toBe(403); // not assigned to Thursday
    at('2026-12-01T11:30:00Z');
    await api('POST', `/sessions/${tue}/cancel`, await as('ADMIN'), { confirm: true, reason: 'Rain' });
    expect((await checkIn(tue)).statusCode).toBe(422);
    expect((await api('POST', '/coach-attendance/check-in', await as('ADMIN'), { sessionId: tue })).statusCode).toBe(403);
  });

  it('a bad location is a 400', async () => {
    at('2026-12-01T11:30:00Z');
    expect((await checkIn(tue, { lat: 120, lng: 80 })).statusCode).toBe(400);
  });
});

describe('check-out', () => {
  it('CA-05 needs a check-in, works once', async () => {
    at('2026-12-01T11:30:00Z');
    expect((await checkOut(tue)).json().code).toBe('NOT_CHECKED_IN');
    await checkIn(tue);
    at('2026-12-01T12:30:00Z');
    expect((await checkOut(tue, { lat: 13.05, lng: 80.21 })).statusCode).toBe(200);
    const items = (await api('GET', '/coach-attendance?from=2026-12-01&to=2026-12-01', await as('ADMIN'))).json().items;
    expect(items[0]).toMatchObject({ checkInLat: null, checkOutLat: 13.05, checkOutLng: 80.21 });
    const again = await checkOut(tue);
    expect(again.statusCode).toBe(409);
    expect(again.json().code).toBe('ALREADY_CHECKED_OUT');
    expect((await ctx.prisma.coachAttendance.findFirstOrThrow()).checkOutAt).not.toBeNull();
  });
});

describe('register', () => {
  it('shows UPCOMING, then PRESENT, then MISSED for a session nobody checked in to', async () => {
    const range = '/coach-attendance?from=2026-12-01&to=2026-12-02';
    at('2026-12-01T10:00:00Z');
    expect((await api('GET', range, await as('ADMIN'))).json().items[0]).toMatchObject({ status: 'UPCOMING', coach: { code: 'COACH-0001' }, session: { sessionDate: '2026-12-01' }, checkInAt: null });
    at('2026-12-01T11:30:00Z');
    await checkIn(tue);
    expect((await api('GET', range, await as('SUPER_COACH'))).json().items[0]).toMatchObject({ status: 'PRESENT' });
    await ctx.prisma.coachAttendance.deleteMany();
    at('2026-12-02T04:00:00Z');
    expect((await api('GET', range, await as('ADMIN'))).json().items[0].status).toBe('MISSED');
  });

  it('a coach sees only their own rows; a parent is refused; the range is capped', async () => {
    expect((await api('GET', '/coach-attendance?from=2026-12-01&to=2026-12-02', await as('COACH'))).json().items).toHaveLength(1);
    expect((await api('GET', '/coach-attendance?from=2026-12-01&to=2026-12-02', await as('PARENT'))).statusCode).toBe(403);
    expect((await api('GET', '/coach-attendance?from=2026-12-01&to=2027-03-01', await as('ADMIN'))).statusCode).toBe(400);
  });
});

describe('photo proof (CA-06, CA-07)', () => {
  let coachId: string;
  beforeEach(async () => {
    coachId = (await ctx.prisma.coach.findFirstOrThrow()).id;
    at('2026-12-01T11:25:00Z'); // 16:55 IST
  });

  it('CA-06 a check-in and a check-out keep their photos in the file store', async () => {
    expect((await checkIn(tue, { photo: jpeg })).statusCode).toBe(200);
    at('2026-12-01T12:20:00Z');
    expect((await checkOut(tue, { photo: png })).statusCode).toBe(200);
    expect([...files.files.keys()].sort()).toEqual([`coach-attendance/${tue}/${coachId}/check-in.jpg`, `coach-attendance/${tue}/${coachId}/check-out.png`]);
    const row = (await api('GET', '/coach-attendance?from=2026-12-01&to=2026-12-01', await as('COACH'))).json().items[0];
    expect(row).toMatchObject({ hasCheckInPhoto: true, hasCheckOutPhoto: true, checkInPhotoNote: null });
    const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'coach_attendance.check_in' } });
    expect(JSON.stringify(audit?.after)).not.toContain('base64'); // the photo itself never goes into the audit log
  });

  it('without a photo the reason is kept; nothing is stored', async () => {
    expect((await checkIn(tue, { exceptionReason: 'Camera hardware unavailable' })).statusCode).toBe(200);
    const row = (await api('GET', '/coach-attendance?from=2026-12-01&to=2026-12-01', await as('COACH'))).json().items[0];
    expect(row).toMatchObject({ hasCheckInPhoto: false, checkInPhotoNote: 'Camera hardware unavailable' });
    expect(files.files.size).toBe(0);
  });

  it('only a real JPEG or PNG of at most 2 MB is accepted, and a bad photo checks nobody in', async () => {
    const fake = `data:image/jpeg;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`; // not an image, whatever the label says
    for (const photo of ['not a data url', fake, 'data:image/gif;base64,R0lGODlh']) {
      const res = await checkIn(tue, { photo });
      expect(res.statusCode, photo.slice(0, 30)).toBe(422);
      expect(res.json().code).toBe('BAD_PHOTO');
    }
    const huge = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2 * 1024 * 1024)]).toString('base64')}`;
    expect((await checkIn(tue, { photo: huge })).json().code).toBe('BAD_PHOTO');
    expect(await ctx.prisma.coachAttendance.count()).toBe(0);
    expect(files.files.size).toBe(0);
  });

  it('CA-07 the coach, Super Coach and Admin can open a photo; another coach, a parent and a stranger cannot', async () => {
    await checkIn(tue, { photo: jpeg });
    const url = `/coach-attendance/${tue}/${coachId}/photo/check-in`;
    for (const role of ['COACH', 'SUPER_COACH', 'ADMIN'] as const) {
      const res = await api('GET', url, await as(role));
      expect(res.statusCode, role).toBe(200);
      expect(res.headers['content-type']).toContain('image/jpeg');
      expect(res.headers['cache-control']).toContain('no-store');
      expect(res.rawPayload.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    }
    expect((await api('GET', `/coach-attendance/${tue}/${coachId}/photo/check-out`, await as('ADMIN'))).statusCode).toBe(404); // no check-out photo
    expect((await api('GET', url, await as('PARENT'))).statusCode).toBe(403);
    expect((await api('GET', url, { origin: WEB_ORIGIN })).statusCode).toBe(401);

    // Another coach cannot open it, even with the right ids.
    const other = await createUser(ctx.prisma, 'COACH', 'other.coach@test.local');
    await ctx.prisma.coach.create({ data: { userId: other.id, code: 'COACH-0002', joinedOn: new Date('2026-01-01') } });
    const login = await ctx.app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'other.coach@test.local', password: TEST_PASSWORD } });
    const cookie = `ls_session=${login.cookies.find((c) => c.name === 'ls_session')!.value}`;
    expect((await api('GET', url, { cookie, origin: WEB_ORIGIN })).statusCode).toBe(403);
  });
});
