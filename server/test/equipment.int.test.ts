import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
const START = new Date('2026-12-01T04:30:00Z');
let ctx: TestContext;
let kkNagar: string;
let annaNagar: string;
let cones: string;
let coachProfile: string;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
const api = (method: Method, url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers, ...(payload ? { payload } : {}) });
const confirm = { confirm: true, reason: 'Stock count done' };
const stock = { qtyGood: 10, qtyNeedsMaintenance: 1, qtyDamaged: 2, qtyMissing: 3 };

async function requestAs(role: RoleName, body: object) {
  return api('POST', '/equipment-requests', await as(role), body);
}

beforeEach(async () => {
  clock.current = new Date(START);
  await resetDatabase(ctx.prisma);
  kkNagar = (await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063, Munusamy Salai, Chennai' } })).id;
  annaNagar = (await ctx.prisma.center.create({ data: { name: 'Anna Nagar', address: '12 Second Avenue, Chennai' } })).id;
  const admin = await as('ADMIN');
  cones = (await api('POST', '/equipment-items', admin, { name: 'Training Cones', category: 'Cones' })).json().id;

  // A coach profile for the coach@test.local login, assigned (by a Super Coach) to KK Nagar only.
  await as('COACH');
  const user = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
  coachProfile = (await ctx.prisma.coach.create({ data: { userId: user.id, code: 'COACH-0001', joinedOn: new Date('2026-01-01') } })).id;
  const program = await ctx.prisma.program.create({ data: { name: 'Movers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, defaultSessionsTotal: 24 } });
  const batch = (
    await api('POST', '/batches', admin, { programId: program.id, centerId: kkNagar, name: 'Movers KK', daysOfWeek: [2, 4], startTime: '17:00', endTime: '18:00', capacity: 10, validFrom: '2026-12-01' })
  ).json().batch.id;
  const assigned = await api('POST', '/coach-assignments', await as('SUPER_COACH'), { coachId: coachProfile, role: 'COACH_1', batchId: batch, from: '2026-12-01', to: '2026-12-08' });
  expect(assigned.statusCode, assigned.body).toBe(201);
});

describe('equipment master list', () => {
  it('only the Admin writes; staff and coaches read; parents cannot', async () => {
    const body = { name: 'Footballs', category: 'Football' };
    expect((await api('POST', '/equipment-items', await as('ADMIN'), body)).statusCode).toBe(201);
    expect((await api('POST', '/equipment-items', await as('SUPER_COACH'), { ...body, name: 'Basketballs' })).statusCode).toBe(201); // the Super Coach keeps the list too
    expect((await api('POST', '/equipment-items', await as('COACH'), { ...body, name: 'Hoops' })).statusCode).toBe(403);
    for (const [role, code] of [['ADMIN', 200], ['SUPER_COACH', 200], ['COACH', 200], ['PARENT', 403]] as const) {
      expect((await api('GET', '/equipment-items', await as(role))).statusCode, role).toBe(code);
    }
  });

  it('a name is unique regardless of case, and an item can be deactivated', async () => {
    const admin = await as('ADMIN');
    const dup = await api('POST', '/equipment-items', admin, { name: 'training cones', category: 'Cones' });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().code).toBe('ITEM_EXISTS');
    expect((await api('PATCH', `/equipment-items/${cones}`, admin, { status: 'INACTIVE' })).json().status).toBe('INACTIVE');
    expect((await api('GET', '/equipment-items?status=ACTIVE', admin)).json().items).toHaveLength(0);
    expect(await ctx.prisma.auditLog.count({ where: { action: 'equipment_item.update' } })).toBe(1);
  });
});

describe('stock per centre', () => {
  it('Admin and Super Coach set counts with a reason; the change is audited; a coach cannot', async () => {
    const put = (role: RoleName, body: object) => as(role).then((h) => api('PUT', `/centers/${kkNagar}/equipment/${cones}`, h, body));
    expect((await put('SUPER_COACH', { ...confirm, ...stock, verified: true })).statusCode).toBe(200);
    expect((await put('ADMIN', { ...confirm, ...stock, qtyGood: 12 })).statusCode).toBe(200);
    expect((await put('COACH', { ...confirm, ...stock })).statusCode).toBe(403);
    expect((await put('ADMIN', stock)).statusCode).toBe(400); // no reason
    expect((await put('ADMIN', { ...confirm, ...stock, qtyGood: -1 })).statusCode).toBe(400);
    const row = await ctx.prisma.centerEquipment.findFirstOrThrow({ where: { centerId: kkNagar, itemId: cones } });
    expect(row).toMatchObject({ qtyGood: 12, qtyMissing: 3 });
    expect(row.lastVerifiedAt).not.toBeNull();
    expect(await ctx.prisma.auditLog.count({ where: { action: 'equipment_stock.update' } })).toBe(2);
  });

  it('a coach sees the stock only of the centres they are assigned to', async () => {
    const admin = await as('ADMIN');
    for (const centre of [kkNagar, annaNagar]) await api('PUT', `/centers/${centre}/equipment/${cones}`, admin, { ...confirm, ...stock });
    expect((await api('GET', '/equipment-stock', admin)).json().items).toHaveLength(2);
    const mine = (await api('GET', '/equipment-stock', await as('COACH'))).json().items;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ center: { name: 'KK Nagar' }, item: { name: 'Training Cones' }, qtyGood: 10 });
  });
});

describe('equipment requests', () => {
  const ask = { type: 'NEW', qty: 6, notes: 'Cones are worn out' };

  it('E-01 only a coach raises, for a centre they work at and an active item', async () => {
    expect((await requestAs('COACH', { centerId: kkNagar, itemId: cones, ...ask })).statusCode).toBe(201);
    expect((await requestAs('ADMIN', { centerId: kkNagar, itemId: cones, ...ask })).statusCode).toBe(403);
    expect((await requestAs('SUPER_COACH', { centerId: kkNagar, itemId: cones, ...ask })).statusCode).toBe(403);
    const elsewhere = await requestAs('COACH', { centerId: annaNagar, itemId: cones, ...ask });
    expect(elsewhere.statusCode).toBe(422);
    expect(elsewhere.json().code).toBe('NOT_YOUR_CENTRE');
    await api('PATCH', `/equipment-items/${cones}`, await as('ADMIN'), { status: 'INACTIVE' });
    expect((await requestAs('COACH', { centerId: kkNagar, itemId: cones, ...ask })).json().code).toBe('ITEM_NOT_AVAILABLE');
    expect((await requestAs('COACH', { centerId: kkNagar, itemId: cones, ...ask, qty: 0 })).statusCode).toBe(400);
    expect(await ctx.prisma.domainEvent.count({ where: { type: 'EQUIPMENT_REQUESTED' } })).toBe(1);
    // R2-06: the audit row says notes were given, without their text.
    const audit = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'equipment_request.create' } });
    expect(audit.after).toMatchObject({ qty: 6, type: 'NEW', notesGiven: true });
    expect(JSON.stringify(audit)).not.toContain('Cones are worn out');
  });

  it('E-02 the Super Coach approves (qty may change) or rejects with a reason; Admin and coach cannot review', async () => {
    const id = (await requestAs('COACH', { centerId: kkNagar, itemId: cones, ...ask })).json().id;
    const review = (role: RoleName, body: object) => as(role).then((h) => api('POST', `/equipment-requests/${id}/review`, h, body));
    expect((await review('ADMIN', { decision: 'APPROVE' })).statusCode).toBe(403);
    expect((await review('COACH', { decision: 'APPROVE' })).statusCode).toBe(403);
    expect((await review('SUPER_COACH', { decision: 'REJECT' })).json().code).toBe('REASON_REQUIRED');
    expect((await review('SUPER_COACH', { decision: 'APPROVE', approvedQty: 4 })).statusCode).toBe(200);
    const again = await review('SUPER_COACH', { decision: 'REJECT', note: 'too late' });
    expect(again.statusCode).toBe(409);
    expect(again.json().code).toBe('REQUEST_NOT_PENDING');
    const mine = (await api('GET', '/equipment-requests', await as('COACH'))).json().items;
    expect(mine[0]).toMatchObject({ status: 'APPROVED', qty: 6, approvedQty: 4, coach: { code: 'COACH-0001' } });
  });

  it('E-03 Admin fulfils an approved request and the centre stock moves; a coach cannot, and it happens once', async () => {
    const admin = await as('ADMIN');
    await api('PUT', `/centers/${kkNagar}/equipment/${cones}`, admin, { ...confirm, ...stock });
    const id = (await requestAs('COACH', { centerId: kkNagar, itemId: cones, type: 'REPLACEMENT', qty: 5 })).json().id;
    expect((await api('POST', `/equipment-requests/${id}/fulfil`, admin)).json().code).toBe('REQUEST_NOT_APPROVED'); // not reviewed yet
    await api('POST', `/equipment-requests/${id}/review`, await as('SUPER_COACH'), { decision: 'APPROVE', approvedQty: 5 });
    expect((await api('POST', `/equipment-requests/${id}/fulfil`, await as('COACH'))).statusCode).toBe(403);
    expect((await api('POST', `/equipment-requests/${id}/fulfil`, admin)).statusCode).toBe(200);
    expect((await api('POST', `/equipment-requests/${id}/fulfil`, admin)).statusCode).toBe(409);
    // 5 more good; the 2 damaged are replaced (not below zero).
    expect(await ctx.prisma.centerEquipment.findFirstOrThrow({ where: { centerId: kkNagar, itemId: cones } })).toMatchObject({ qtyGood: 15, qtyDamaged: 0, qtyMissing: 3 });
    expect(await ctx.prisma.auditLog.count({ where: { action: 'equipment_request.fulfil' } })).toBe(1);
    expect(await ctx.prisma.domainEvent.count({ where: { type: 'EQUIPMENT_FULFILLED' } })).toBe(1);
  });

  it('a first-time item at a centre gets its stock row on fulfilment', async () => {
    const id = (await requestAs('COACH', { centerId: kkNagar, itemId: cones, ...ask })).json().id;
    await api('POST', `/equipment-requests/${id}/review`, await as('SUPER_COACH'), { decision: 'APPROVE' });
    await api('POST', `/equipment-requests/${id}/fulfil`, await as('ADMIN'));
    expect(await ctx.prisma.centerEquipment.findFirstOrThrow({ where: { centerId: kkNagar, itemId: cones } })).toMatchObject({ qtyGood: 6 });
  });

  it('E-04 only the coach who raised a pending request can cancel it', async () => {
    const id = (await requestAs('COACH', { centerId: kkNagar, itemId: cones, ...ask })).json().id;
    expect((await api('POST', `/equipment-requests/${id}/cancel`, await as('ADMIN'))).statusCode).toBe(403);
    expect((await api('POST', `/equipment-requests/${id}/cancel`, await as('COACH'))).statusCode).toBe(200);
    expect((await api('POST', `/equipment-requests/${id}/cancel`, await as('COACH'))).json().code).toBe('REQUEST_NOT_PENDING');
    expect((await api('POST', `/equipment-requests/${id}/review`, await as('SUPER_COACH'), { decision: 'APPROVE' })).json().code).toBe('REQUEST_NOT_PENDING');
  });

  it('lists: staff see all (filterable), a coach only their own', async () => {
    await requestAs('COACH', { centerId: kkNagar, itemId: cones, ...ask });
    const other = await ctx.prisma.user.create({ data: { email: 'other.coach@test.local', fullName: 'Other Coach', status: 'ACTIVE', passwordHash: 'x', roles: { create: [{ role: 'COACH' }] } } });
    const otherCoach = await ctx.prisma.coach.create({ data: { userId: other.id, code: 'COACH-0002', joinedOn: new Date('2026-01-01') } });
    await ctx.prisma.equipmentRequest.create({ data: { centerId: kkNagar, coachId: otherCoach.id, itemId: cones, type: 'NEW', qty: 1 } });
    expect((await api('GET', '/equipment-requests', await as('SUPER_COACH'))).json().items).toHaveLength(2);
    expect((await api('GET', '/equipment-requests?status=PENDING_REVIEW', await as('ADMIN'))).json().items).toHaveLength(2);
    expect((await api('GET', `/equipment-requests?centerId=${annaNagar}`, await as('ADMIN'))).json().items).toHaveLength(0);
    expect((await api('GET', '/equipment-requests', await as('COACH'))).json().items).toHaveLength(1);
    expect((await api('GET', '/equipment-requests', await as('PARENT'))).statusCode).toBe(403);
  });
});

describe('inventory details, removal and history (E-07)', () => {
  const url = () => `/centers/${kkNagar}/equipment/${cones}`;

  it('keeps purchase date and remarks, removes the row and records both in the history', async () => {
    const admin = await as('ADMIN');
    const put = await api('PUT', url(), admin, { ...confirm, ...stock, purchaseDate: '2026-11-01', remarks: 'Rack 2' });
    expect(put.statusCode, put.body).toBe(200);
    await api('PUT', url(), admin, { ...confirm, ...stock });
    const row = (await api('GET', '/equipment-stock', admin)).json().items[0];
    expect(row).toMatchObject({ purchaseDate: '2026-11-01', remarks: 'Rack 2' });
    expect(row.updatedByName).toBeTruthy();
    expect((await api('DELETE', url(), admin, confirm)).statusCode).toBe(200);
    expect((await api('GET', '/equipment-stock', admin)).json().items).toHaveLength(0);
    const history = (await api('GET', '/equipment-stock/history', admin)).json().items;
    expect(history.map((h: { action: string }) => h.action)).toEqual(['equipment_stock.remove', 'equipment_stock.update', 'equipment_stock.update']);
  });

  it('the Super Coach reads the history and removes a row, and the removal names them', async () => {
    await api('PUT', url(), await as('ADMIN'), { ...confirm, ...stock });
    const sc = await as('SUPER_COACH');
    expect((await api('DELETE', url(), sc, confirm)).statusCode).toBe(200);
    const history = await api('GET', '/equipment-stock/history', sc);
    expect(history.statusCode).toBe(200);
    expect(history.json().items[0]).toMatchObject({ action: 'equipment_stock.remove', userRole: 'SUPER_COACH' });
  });

  it('coaches and parents cannot remove stock or read the history', async () => {
    for (const role of ['COACH', 'PARENT'] as const) {
      expect((await api('DELETE', url(), await as(role), confirm)).statusCode, role).toBe(403);
      expect((await api('GET', '/equipment-stock/history', await as(role))).statusCode, role).toBe(403);
    }
    expect((await api('GET', '/equipment-stock/history', {})).statusCode).toBe(401);
  });
});

describe('equipment check confirmation (E-08)', () => {
  const setStock = async (centerId: string) => api('PUT', `/centers/${centerId}/equipment/${cones}`, await as('ADMIN'), { ...confirm, ...stock });

  it('a coach confirms the check of their own centre: every item there is stamped and audited', async () => {
    expect((await setStock(kkNagar)).statusCode).toBe(200);
    const before = (await api('GET', '/equipment-stock', await as('COACH'))).json().items[0];
    expect(before.lastVerifiedAt).toBeNull();

    const res = await api('POST', `/centers/${kkNagar}/equipment/check`, await as('COACH'));
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ checked: 1 });

    const after = (await api('GET', '/equipment-stock', await as('COACH'))).json().items[0];
    expect(after.lastVerifiedAt).not.toBeNull();
    expect(after.updatedByName).toBe('Test COACH');
    expect(after).toMatchObject({ qtyGood: 10, qtyDamaged: 2 }); // the counts do not change
    expect(await ctx.prisma.auditLog.count({ where: { action: 'equipment_stock.check', entityId: kkNagar } })).toBe(1);
    const history = (await api('GET', '/equipment-stock/history', await as('ADMIN'))).json().items;
    expect(history[0]).toMatchObject({ action: 'equipment_stock.check', userRole: 'COACH', item: { id: cones }, center: { id: kkNagar } });
  });

  it('only for a centre the coach is assigned to, and only when it has equipment', async () => {
    await setStock(annaNagar);
    const other = await api('POST', `/centers/${annaNagar}/equipment/check`, await as('COACH'));
    expect(other.statusCode).toBe(422);
    expect(other.json().code).toBe('NOT_YOUR_CENTRE');
    const empty = await api('POST', `/centers/${kkNagar}/equipment/check`, await as('COACH'));
    expect(empty.statusCode).toBe(422);
    expect(empty.json().code).toBe('NOTHING_TO_CHECK');
  });

  it('the Admin, Super Coach, parent and a stranger cannot confirm a check', async () => {
    await setStock(kkNagar);
    for (const role of ['ADMIN', 'SUPER_COACH', 'PARENT'] as const) {
      expect((await api('POST', `/centers/${kkNagar}/equipment/check`, await as(role))).statusCode, role).toBe(403);
    }
    expect((await api('POST', `/centers/${kkNagar}/equipment/check`, { origin: WEB_ORIGIN })).statusCode).toBe(401);
  });
});
