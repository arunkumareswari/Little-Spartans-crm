import { beforeEach, describe, expect, it } from 'vitest';
import { KK_NAGAR, KILPAUK, MOVERS, schedulingWorld, type SchedulingWorld } from '../../../test/scheduling-fakes.js';
import { SessionGenerator } from './session-generator.js';
import type { BatchRecord } from './scheduling.types.js';

async function makeBatch(w: SchedulingWorld, over: Partial<Parameters<SchedulingWorld['batches']['create']>[0]> = {}): Promise<BatchRecord> {
  return w.batches.create({
    programId: MOVERS, centerId: KK_NAGAR, name: 'Movers Tue/Thu', daysOfWeek: [2, 4], startTime: '16:00', endTime: '17:00',
    capacity: 12, validFrom: '2026-12-01', validTo: null, ...over,
  }, 'admin-1');
}

describe('SessionGenerator', () => {
  let w: SchedulingWorld;
  let generator: SessionGenerator;
  beforeEach(() => {
    w = schedulingWorld();
    generator = new SessionGenerator(w.clock);
  });

  it('A1: creates 17 Tue/Thu sessions from today to the 56-day horizon and records generatedThrough', async () => {
    const batch = await makeBatch(w);
    const created = await generator.generate(w.repos, batch, { skipPast: true });
    expect(created).toBe(17);
    expect(w.classSessions.sessions.every((s) => s.status === 'SCHEDULED' && s.origin === 'REGULAR')).toBe(true);
    expect(w.classSessions.sessions[0]).toMatchObject({ sessionDate: '2026-12-01', startAt: new Date('2026-12-01T10:30:00Z') });
    expect(batch.generatedThrough).toBe('2027-01-26');
  });

  it('S-22: on creation a session that already started today is not created; the daily job does not skip', async () => {
    const batch = await makeBatch(w, { startTime: '09:00', endTime: '10:00', daysOfWeek: [1, 2] });
    await generator.generate(w.repos, batch, { skipPast: true });
    expect(w.classSessions.sessions[0]!.sessionDate).toBe('2026-12-07'); // A2
  });

  it('S-23: sessions covered by a holiday are created as HOLIDAY with the holiday id (BATCH beats GLOBAL)', async () => {
    const global = await w.holidays.create({ scope: 'GLOBAL', centerId: null, batchId: null, dateFrom: '2026-12-23', dateTo: '2026-12-24', reason: 'PUBLIC', note: null }, 'a');
    const batch = await makeBatch(w);
    const own = await w.holidays.create({ scope: 'BATCH', centerId: null, batchId: batch.id, dateFrom: '2026-12-24', dateTo: '2026-12-24', reason: 'OTHER', note: null }, 'a');
    await generator.generate(w.repos, batch, { skipPast: true });
    const dec24 = w.classSessions.sessions.find((s) => s.sessionDate === '2026-12-24')!;
    expect(dec24).toMatchObject({ status: 'HOLIDAY', holidayId: own.id });
    expect(global.id).not.toBe(own.id);
    expect(w.classSessions.sessions.filter((s) => s.status === 'HOLIDAY')).toHaveLength(1);
  });

  it('S-24: running again never duplicates, even if generatedThrough is lost', async () => {
    const batch = await makeBatch(w);
    await generator.generate(w.repos, batch, { skipPast: true });
    expect(await generator.generate(w.repos, batch, { skipPast: true })).toBe(0);
    batch.generatedThrough = null;
    expect(await generator.generate(w.repos, batch, { skipPast: false })).toBe(0);
    expect(w.classSessions.sessions).toHaveLength(17);
  });

  it('S-25: paused and closed batches generate nothing', async () => {
    const paused = await makeBatch(w);
    paused.status = 'PAUSED';
    const closed = await makeBatch(w, { name: 'Closed one' });
    closed.status = 'CLOSED';
    expect(await generator.generate(w.repos, paused, { skipPast: false })).toBe(0);
    expect(await generator.generate(w.repos, closed, { skipPast: false })).toBe(0);
  });

  it('S-26: extendAll tops up every active batch as time moves on, and reports totals', async () => {
    await makeBatch(w);
    await makeBatch(w, { name: 'Kilpauk Sat', centerId: KILPAUK, daysOfWeek: [6] });
    const first = await generator.extendAll(w.uow);
    expect(first).toEqual({ batches: 2, created: 17 + 8 }); // Saturdays 5 Dec … 23 Jan = 8

    w.clock.advanceMinutes(7 * 24 * 60); // a week later: horizon moves to 2 Feb
    const second = await generator.extendAll(w.uow);
    expect(second.batches).toBe(2);
    expect(second.created).toBe(2 + 1); // 27 Jan – 2 Feb holds Thu 28 Jan and Tue 2 Feb, plus Sat 30 Jan
    expect(w.classSessions.sessions).toHaveLength(17 + 8 + 3);
  });

  it('respects validTo and validFrom', async () => {
    const batch = await makeBatch(w, { validFrom: '2026-12-10', validTo: '2026-12-20' });
    await generator.generate(w.repos, batch, { skipPast: true });
    expect(w.classSessions.sessions.map((s) => s.sessionDate)).toEqual(['2026-12-10', '2026-12-15', '2026-12-17']);
    expect(batch.generatedThrough).toBe('2026-12-20');
  });
});
