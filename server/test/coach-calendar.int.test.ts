import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Mail } from '../src/integrations/smtp-notifier.js';
import { CoachCalendarService } from '../src/modules/calendar/coach-calendar.service.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

// "Now" = Tue 1 Dec 2026, 10:00 IST. The batch runs Tue/Thu 17:00-18:00.
const START = new Date('2026-12-01T04:30:00Z');
const clock = new FakeClock(new Date(START));
let ctx: TestContext;
let batchId: string;
let coachId: string;
let mails: Mail[];
let fail: boolean;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

const admin = async () => ({ cookie: await loginAs(ctx, 'ADMIN'), origin: WEB_ORIGIN });
const post = async (url: string, payload: object) => {
  const res = await ctx.app.inject({ method: 'POST', url: `/api/v1${url}`, headers: await admin(), payload });
  expect(res.statusCode, res.body).toBeLessThan(300);
  return res.json();
};
const service = () => new CoachCalendarService({
  prisma: ctx.prisma, clock, from: 'Little Spartans <academy@academy.test>', logger: { info: () => {}, warn: () => {} },
  sendMail: async (mail) => {
    if (fail) throw new Error('mail server down');
    mails.push(mail);
  },
});
const ics = (mail: Mail) => mail.icalEvent!.content.replace(/\r\n /g, '');

beforeEach(async () => {
  clock.current = new Date(START);
  mails = [];
  fail = false;
  await resetDatabase(ctx.prisma);
  const centerId = (await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '12 Salai, Chennai' } })).id;
  const programId = (await ctx.prisma.program.create({ data: { name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } })).id;
  batchId = (await post('/batches', { programId, centerId, name: 'Movers KK', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: '2026-12-01' })).batch.id;
  coachId = (await post('/coaches', { fullName: 'Ravi Kumar', email: 'ravi@academy.test', phone: '98400 11111' })).coach.id;
});

const assign = () => post('/coach-assignments', { coachId, role: 'COACH_1', batchId, from: '2026-12-01', to: '2026-12-15' });

describe('coach calendar invites', () => {
  it('sends one weekly invite per weekday, once', async () => {
    await assign();
    expect(await service().sync()).toBe(2);
    expect(mails.map((m) => m.to)).toEqual(['ravi@academy.test', 'ravi@academy.test']);
    const tuesday = ics(mails[0]!);
    expect(tuesday).toContain('METHOD:REQUEST');
    expect(tuesday).toContain('DTSTART;TZID=Asia/Kolkata:20261201T170000');
    expect(tuesday).toContain('RRULE:FREQ=WEEKLY;UNTIL=20261215T113000Z');
    expect(tuesday).toContain('LOCATION:KK Nagar\\, 12 Salai\\, Chennai');
    expect(await service().sync()).toBe(0);
  });

  it('updates the same event when a class is taken away, and cancels when none are left', async () => {
    await assign();
    await service().sync();
    const uid = /UID:(.+)/.exec(ics(mails[0]!))![1];
    const remove = (date: string) => ctx.prisma.coachAssignment.updateMany({ where: { session: { sessionDate: new Date(date) } }, data: { status: 'REMOVED' } });

    await remove('2026-12-08');
    mails = [];
    expect(await service().sync()).toBe(1);
    expect(ics(mails[0]!)).toContain(`UID:${uid}`);
    expect(ics(mails[0]!)).toContain('SEQUENCE:1');
    expect(ics(mails[0]!)).toContain('EXDATE;TZID=Asia/Kolkata:20261208T170000');

    await ctx.prisma.coachAssignment.updateMany({ data: { status: 'REMOVED' } });
    mails = [];
    expect(await service().sync()).toBe(2);
    expect(mails.every((m) => m.icalEvent!.method === 'CANCEL')).toBe(true);
    expect(await service().sync()).toBe(0);
  });

  it('keeps the classes already held, and does not send again just because a day passed', async () => {
    await assign();
    await service().sync();
    mails = [];
    clock.current = new Date('2026-12-09T04:30:00Z');
    expect(await service().sync()).toBe(0);
  });

  it('tries again after a failed send', async () => {
    await assign();
    fail = true;
    expect(await service().sync()).toBe(0);
    fail = false;
    expect(await service().sync()).toBe(2);
  });
});
