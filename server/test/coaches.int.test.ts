import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { FakeClock } from './fakes.js';
import { MemoryFileStore } from './fakes.js';
import { createTestContext, createUser, loginAs, resetDatabase, TEST_PASSWORD, WEB_ORIGIN, type TestContext } from './helpers.js';

// "Now" = Tue 1 Dec 2026, 10:00 IST.
const clock = new FakeClock(new Date('2026-12-01T04:30:00Z'));
const START = new Date('2026-12-01T04:30:00Z');
let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext({}, { clock, fileStore: new MemoryFileStore() });
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});
beforeEach(async () => {
  clock.current = new Date(START);
  await resetDatabase(ctx.prisma);
});

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT';
const api = (method: Method, url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers, ...(payload ? { payload } : {}) });
const audits = (action: string) => ctx.prisma.auditLog.count({ where: { action } });
const events = (type: string) => ctx.prisma.domainEvent.count({ where: { type } });

const newCoach = (over: object = {}) => ({ fullName: 'Ravi Kumar', email: 'ravi@academy.test', phone: '98400 11111', ...over });
async function createCoach(headers: Record<string, string>, over: object = {}) {
  const res = await api('POST', '/coaches', headers, newCoach(over));
  expect(res.statusCode, res.body).toBe(201);
  return res.json().coach as { id: string; userId: string; code: string; version: number; photoRef: string | null };
}
const confirm = { confirm: true, reason: 'As discussed with the coach' };

describe('RBAC on coaches (LLD §5)', () => {
  it.each<[RoleName, number]>([['ADMIN', 200], ['SUPER_COACH', 200], ['COACH', 200], ['PARENT', 403]])('%s GET /coaches → %i', async (role, expected) => {
    expect((await api('GET', '/coaches', await as(role))).statusCode).toBe(expected);
  });

  it.each<[RoleName, number]>([['ADMIN', 201], ['SUPER_COACH', 201], ['COACH', 403], ['PARENT', 403]])('%s POST /coaches → %i', async (role, expected) => {
    expect((await api('POST', '/coaches', await as(role), newCoach())).statusCode).toBe(expected);
  });

  it.each<[RoleName, number]>([['ADMIN', 200], ['SUPER_COACH', 200], ['COACH', 403], ['PARENT', 403]])('%s GET /coaches/:id/sensitive → %i', async (role, expected) => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    // a COACH is allowed to ask but only for their own record (404 for someone else's)
    const res = await api('GET', `/coaches/${coach.id}/sensitive`, await as(role));
    expect(res.statusCode).toBe(role === 'COACH' ? 404 : expected);
  });
});

describe('C-01 … C-05 onboarding', () => {
  it('C-01 creates the login and the profile together, audits it, queues the event and invites', async () => {
    const res = await api('POST', '/coaches', await as('ADMIN'), newCoach({ specialization: 'Football', certification: 'Level 1 Youth Specialist', qualifications: 'B.P.Ed', experienceYears: 4, skills: ['Football', ' football ', 'Agility'], gender: 'MALE', dob: '1995-04-02' }));
    expect(res.statusCode, res.body).toBe(201);
    const { coach, inviteUrl } = res.json();
    expect(coach).toMatchObject({ code: 'LS-EMP-26001', fullName: 'Ravi Kumar', phoneE164: '+919840011111', roles: ['COACH'], userStatus: 'INVITED', status: 'ACTIVE', specialization: 'Football', certification: 'Level 1 Youth Specialist', qualifications: 'B.P.Ed', experienceYears: 4, skills: ['Football', 'Agility'], version: 1, joinedOn: '2026-12-01' });
    expect(inviteUrl).toContain('/accept-invite#token=');
    expect(ctx.notifier.sent.some((m) => m.to === 'ravi@academy.test' && m.template === 'LOGIN_INVITE')).toBe(true);
    expect(await audits('coach.create')).toBe(1);
    expect(await events('COACH_CREATED')).toBe(1);
  });

  it('C-04 codes count up and are never reused', async () => {
    const admin = await as('ADMIN');
    expect((await createCoach(admin)).code).toBe('LS-EMP-26001');
    expect((await createCoach(admin, { email: 'meena@academy.test', phone: '98400 22222' })).code).toBe('LS-EMP-26002');
  });

  it('C-02 email and mobile are unique across every account', async () => {
    const admin = await as('ADMIN');
    await createCoach(admin);
    const sameEmail = await api('POST', '/coaches', admin, newCoach({ phone: '98400 33333' }));
    expect(sameEmail.statusCode).toBe(409);
    const samePhone = await api('POST', '/coaches', admin, newCoach({ email: 'other@academy.test' }));
    expect(samePhone.statusCode).toBe(409);
    await createUser(ctx.prisma, 'PARENT', 'parent@test.local', { phoneE164: '+919840044444' });
    expect((await api('POST', '/coaches', admin, newCoach({ email: 'third@academy.test', phone: '98400 44444' }))).statusCode).toBe(409);
    expect(await ctx.prisma.coach.count()).toBe(1);
    expect((await api('POST', '/coaches', admin, newCoach({ email: 'bad@academy.test', phone: '123' }))).statusCode).toBe(400);
  });

  it('C-03 only COACH and SUPER_COACH can be granted here, never ADMIN', async () => {
    const admin = await as('ADMIN');
    const sc = await api('POST', '/coaches', admin, newCoach({ roles: ['SUPER_COACH'] }));
    expect(sc.statusCode).toBe(201);
    expect(sc.json().coach.roles).toEqual(['SUPER_COACH']);
    expect((await api('POST', '/coaches', admin, newCoach({ email: 'a@academy.test', phone: '98400 55555', roles: ['ADMIN'] }))).statusCode).toBe(400);
  });

  it('C-05 a coach must be at least 16 and born in the past', async () => {
    const admin = await as('ADMIN');
    const young = await api('POST', '/coaches', admin, newCoach({ dob: '2012-01-01' }));
    expect(young.statusCode).toBe(400);
    expect(young.json().errors ?? young.json().details).toBeDefined();
    expect((await api('POST', '/coaches', admin, newCoach({ dob: '2030-01-01' }))).statusCode).toBe(400);
    expect(await ctx.prisma.user.count({ where: { email: 'ravi@academy.test' } })).toBe(0); // nothing half-created
  });
});

describe('C-06 editing', () => {
  it('updates the profile and the login together, bumps the version and audits field names only', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    const res = await api('PATCH', `/coaches/${coach.id}`, admin, { version: 1, fullName: 'Ravi K', specialization: 'Athletics', address: '12 Anna Nagar', experienceYears: 6 });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ fullName: 'Ravi K', specialization: 'Athletics', address: '12 Anna Nagar', experienceYears: 6, version: 2 });
    const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'coach.update' } });
    expect(JSON.stringify(log.after)).toContain('changedFields');
    expect(JSON.stringify(log.after)).not.toContain('12 Anna Nagar');
  });

  it('a stale version is refused with VERSION_CONFLICT and changes nothing', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    expect((await api('PATCH', `/coaches/${coach.id}`, admin, { version: 1, specialization: 'Yoga' })).statusCode).toBe(200);
    const stale = await api('PATCH', `/coaches/${coach.id}`, admin, { version: 1, specialization: 'Swimming', fullName: 'Someone Else' });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().code).toBe('VERSION_CONFLICT');
    const row = await ctx.prisma.coach.findFirstOrThrow({ include: { user: true } });
    expect(row.specialization).toBe('Yoga');
    expect(row.user.fullName).toBe('Ravi Kumar');
  });

  it('C-02 a new mobile number that belongs to someone else is refused, and an empty edit is a 400', async () => {
    const admin = await as('ADMIN');
    const a = await createCoach(admin);
    await createCoach(admin, { email: 'meena@academy.test', phone: '98400 22222' });
    expect((await api('PATCH', `/coaches/${a.id}`, admin, { version: 1, phone: '98400 22222' })).statusCode).toBe(409);
    expect((await api('PATCH', `/coaches/${a.id}`, admin, { version: 1 })).statusCode).toBe(400);
    const moved = await api('PATCH', `/coaches/${a.id}`, admin, { version: 1, phone: '98400 77777' });
    expect(moved.json().phoneE164).toBe('+919840077777');
  });
});

describe('BR-26 who sees what', () => {
  it('the Super Coach, like the admin, gets the whole profile (changed from BR-26 on the client\'s request)', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin, { dob: '1995-04-02', address: '12 Anna Nagar', whatsapp: '98400 11111', specialization: 'Football' });
    const asAdmin = (await api('GET', `/coaches/${coach.id}`, admin)).json();
    expect(asAdmin).toMatchObject({ dob: '1995-04-02', address: '12 Anna Nagar', whatsappE164: '+919840011111' });
    const asSc = (await api('GET', `/coaches/${coach.id}`, await as('SUPER_COACH'))).json();
    expect(asSc).toMatchObject({ code: coach.code, specialization: 'Football', dob: '1995-04-02', address: '12 Anna Nagar', whatsappE164: '+919840011111' });
  });

  it('a Coach lists and opens only their own record', async () => {
    const admin = await as('ADMIN');
    await createCoach(admin);
    const coachHeaders = await as('COACH'); // creates the COACH test login
    const me = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
    const mine = await ctx.prisma.coach.create({ data: { userId: me.id, code: 'COACH-0099', joinedOn: new Date('2026-01-01') } });
    const list = (await api('GET', '/coaches', coachHeaders)).json();
    expect(list.total).toBe(1);
    expect(list.items[0].id).toBe(mine.id);
    const other = await ctx.prisma.coach.findFirstOrThrow({ where: { code: 'LS-EMP-26001' } });
    expect((await api('GET', `/coaches/${other.id}`, coachHeaders)).statusCode).toBe(404);
    expect((await api('GET', `/coaches/${mine.id}`, coachHeaders)).statusCode).toBe(200);
  });

  it('takes the employee ID that is typed and never gives one twice', async () => {
    const admin = await as('ADMIN');
    const first = await createCoach(admin, { code: 'ls-101' });
    expect(first.code).toBe('LS-101');
    const again = await api('POST', '/coaches', admin, { fullName: 'Meena', email: 'meena@academy.test', phone: '98400 22222', code: 'LS-101' });
    expect(again.statusCode).toBe(409);
    const other = await createCoach(admin, { email: 'meena@academy.test', phone: '98400 22222' });
    expect((await api('PATCH', `/coaches/${other.id}`, admin, { version: other.version, code: 'LS-101' })).statusCode).toBe(409);
    expect((await api('PATCH', `/coaches/${other.id}`, admin, { version: other.version, code: 'LS-102' })).json().code).toBe('LS-102');
  });

  it('search and status filters work', async () => {
    const admin = await as('ADMIN');
    await createCoach(admin);
    const b = await createCoach(admin, { fullName: 'Meena Iyer', email: 'meena@academy.test', phone: '98400 22222', specialization: 'Swimming' });
    expect((await api('GET', '/coaches?search=swim', admin)).json().total).toBe(1);
    expect((await api('GET', '/coaches?search=meena', admin)).json().items[0].id).toBe(b.id);
    expect((await api('GET', '/coaches?search=LS-EMP-26001', admin)).json().total).toBe(1);
    expect((await api('GET', '/coaches?status=LEFT', admin)).json().total).toBe(0);
  });
});

describe('C-07 / C-08 leaving and returning', () => {
  it('deactivating needs a confirmed reason, suspends the login and ends their sessions', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    await ctx.prisma.user.update({ where: { id: coach.userId }, data: { status: 'ACTIVE', passwordHash: 'plain:' + TEST_PASSWORD } });
    expect((await api('POST', `/coaches/${coach.id}/deactivate`, admin, { reason: 'Left' })).statusCode).toBe(400); // no confirm
    const res = await api('POST', `/coaches/${coach.id}/deactivate`, admin, { confirm: true, reason: 'Moved to another city' });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ status: 'LEFT', leftOn: '2026-12-01', leftReason: 'Moved to another city', userStatus: 'SUSPENDED' });
    expect(await audits('coach.deactivate')).toBe(1);
    expect(await events('COACH_DEACTIVATED')).toBe(1);
    const again = await api('POST', `/coaches/${coach.id}/deactivate`, admin, confirm);
    expect(again.json().code).toBe('COACH_ALREADY_LEFT');
  });

  it('C-07 a coach with booked demos from today on cannot leave until they are handed over', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    await ctx.prisma.user.update({ where: { id: coach.userId }, data: { status: 'ACTIVE' } });
    const centerId = (await ctx.prisma.center.create({ data: { name: 'KK Nagar', address: '#1063 KK Nagar, Chennai' } })).id;
    const programId = (await ctx.prisma.program.create({ data: { name: 'Gamers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60 } })).id;
    const lead = await ctx.app.inject({ method: 'POST', url: '/api/v1/public/enquiries', headers: { origin: WEB_ORIGIN }, payload: { parentName: 'Priya Raman', phone: '98765 43210', childName: 'Aarav', childAgeMonths: 48, programId, centerId, consent: true } });
    expect(lead.statusCode).toBe(202);
    const leadId = (await ctx.prisma.lead.findFirstOrThrow()).id;
    const demo = (await api('POST', '/demos', admin, { leadId, centerId, programId, demoDate: '2026-12-05', startTime: '17:00' })).json();
    expect((await api('POST', `/demos/${demo.id}/coach`, admin, { coachId: coach.userId })).statusCode).toBe(200);

    const blocked = await api('POST', `/coaches/${coach.id}/deactivate`, admin, confirm);
    expect(blocked.statusCode).toBe(422);
    expect(blocked.json().code).toBe('COACH_HAS_UPCOMING_DEMOS');
    expect((await ctx.prisma.coach.findFirstOrThrow()).status).toBe('ACTIVE');

    await api('POST', `/demos/${demo.id}/cancel`, admin, { confirm: true, reason: 'Parent asked', loseLead: false });
    expect((await api('POST', `/coaches/${coach.id}/deactivate`, admin, confirm)).statusCode).toBe(200);
  });

  it('an admin account is managed in Access Management, not here', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    await ctx.prisma.userRole.create({ data: { userId: coach.userId, role: 'ADMIN' } });
    const res = await api('POST', `/coaches/${coach.id}/deactivate`, admin, confirm);
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('COACH_IS_ADMIN');
  });

  it('C-08 reactivating restores the profile; the login returns to ACTIVE only if a password was ever set', async () => {
    const admin = await as('ADMIN');
    const withPassword = await createCoach(admin);
    const never = await createCoach(admin, { email: 'meena@academy.test', phone: '98400 22222' });
    await ctx.prisma.user.update({ where: { id: withPassword.userId }, data: { status: 'ACTIVE', passwordHash: 'x' } });
    for (const c of [withPassword, never]) expect((await api('POST', `/coaches/${c.id}/deactivate`, admin, confirm)).statusCode).toBe(200);

    expect((await api('POST', `/coaches/${withPassword.id}/reactivate`, admin, confirm)).json()).toMatchObject({ status: 'ACTIVE', leftOn: null, leftReason: null, userStatus: 'ACTIVE' });
    expect((await api('POST', `/coaches/${never.id}/reactivate`, admin, confirm)).json().userStatus).toBe('INVITED');
    const again = await api('POST', `/coaches/${never.id}/reactivate`, admin, confirm);
    expect(again.json().code).toBe('COACH_NOT_LEFT');
    expect(await audits('coach.reactivate')).toBe(2);
  });

  it('an invite can be re-sent until the coach accepts', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    const res = await api('POST', `/coaches/${coach.id}/invite`, admin);
    expect(res.statusCode).toBe(200);
    expect(res.json().inviteUrl).toContain('/accept-invite#token=');
    await ctx.prisma.user.update({ where: { id: coach.userId }, data: { status: 'ACTIVE' } });
    expect((await api('POST', `/coaches/${coach.id}/invite`, admin)).json().code).toBe('NOT_INVITED');
  });
});

describe('coach history', () => {
  it('the admin sees onboarding, edits, KYC changes and reveals, newest first, with who did it and no secret values', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    await api('PATCH', `/coaches/${coach.id}`, admin, { version: 1, specialization: 'Yoga' });
    await api('PUT', `/coaches/${coach.id}/sensitive`, admin, { ...confirm, pan: 'ABCDE1234F' });
    await api('GET', `/coaches/${coach.id}/sensitive?reveal=true`, admin);
    const res = await api('GET', `/coaches/${coach.id}/audit`, admin);
    expect(res.statusCode).toBe(200);
    const items = res.json().items as { action: string; actorName: string; actorRole: string }[];
    expect(items.map((i) => i.action)).toEqual(['VIEW_SENSITIVE', 'coach.sensitive_update', 'coach.update', 'coach.create']);
    expect(items[0]).toMatchObject({ actorName: 'Test ADMIN', actorRole: 'ADMIN' });
    expect(res.body).not.toContain('ABCDE1234F');
    expect((await api('GET', `/coaches/${coach.id}/audit`, await as('SUPER_COACH'))).statusCode).toBe(403);
  });
});

describe('delete a coach for good', () => {
  it('the Super Coach (or the admin) deletes an unused coach with their login, KYC and roles, audited with a reason', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    await api('PUT', `/coaches/${coach.id}/sensitive`, admin, { ...confirm, pan: 'ABCDE1234F' });
    const sc = await as('SUPER_COACH');
    expect((await api('DELETE', `/coaches/${coach.id}`, sc, { confirm: true })).statusCode).toBe(400); // a reason is needed
    const res = await api('DELETE', `/coaches/${coach.id}`, sc, confirm);
    expect(res.statusCode, res.body).toBe(204);
    expect(await ctx.prisma.coach.count({ where: { id: coach.id } })).toBe(0);
    expect(await ctx.prisma.user.count({ where: { email: 'ravi@academy.test' } })).toBe(0);
    expect(await audits('coach.delete')).toBe(1);
    expect((await api('GET', `/coaches/${coach.id}`, admin)).statusCode).toBe(404);
    // The same email and phone can be used again.
    expect((await api('POST', '/coaches', admin, newCoach())).statusCode).toBe(201);
  });

  it('a coach with history cannot be deleted (deactivate instead); a Coach or Parent cannot delete', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    const reporter = await ctx.prisma.user.findFirstOrThrow({ where: { email: { not: 'ravi@academy.test' } } });
    await ctx.prisma.coachIssue.create({ data: { coachId: coach.id, type: 'PUNCTUALITY', priority: 'LOW', description: 'Late', reportedBy: reporter.id } });
    const res = await api('DELETE', `/coaches/${coach.id}`, admin, confirm);
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('COACH_HAS_HISTORY');
    expect(await ctx.prisma.coach.count({ where: { id: coach.id } })).toBe(1);
    expect(await audits('coach.delete')).toBe(0);
    for (const role of ['COACH', 'PARENT'] as RoleName[]) expect((await api('DELETE', `/coaches/${coach.id}`, await as(role), confirm)).statusCode).toBe(403);
  });
});

describe('C-09 / C-10 KYC and bank details', () => {
  const kyc = { aadhaar: '2345 6789 0123', pan: 'abcde1234f', bankAccount: '1234567890', ifsc: 'hdfc0001234', bankName: 'HDFC Bank', branch: 'Anna Nagar', accountHolder: 'Ravi Kumar' };

  it('formats are checked and every problem is listed by field; nothing is saved', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    const res = await api('PUT', `/coaches/${coach.id}/sensitive`, admin, { ...confirm, aadhaar: '123', pan: 'nope' });
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(res.json())).toContain('aadhaar');
    expect(await ctx.prisma.coachSensitive.count()).toBe(0);
    expect((await api('PUT', `/coaches/${coach.id}/sensitive`, admin, { aadhaar: '234567890123' })).statusCode).toBe(400); // no confirm
  });

  it('is stored encrypted, read masked, and audited without any value', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    expect((await api('PUT', `/coaches/${coach.id}/sensitive`, admin, { ...confirm, ...kyc })).statusCode).toBe(200);

    const row = await ctx.prisma.coachSensitive.findUniqueOrThrow({ where: { coachId: coach.id } });
    expect(Buffer.from(row.aadhaarEnc!).toString('utf8')).not.toContain('234567890123');
    expect(Buffer.from(row.panEnc!).toString('utf8')).not.toContain('ABCDE1234F');

    const masked = (await api('GET', `/coaches/${coach.id}/sensitive`, admin)).json();
    expect(masked).toMatchObject({ aadhaar: 'XXXXXXXX0123', pan: 'XXXXXX234F', bankAccount: 'XXXXXX7890', ifsc: 'HDFC0001234', bankName: 'HDFC Bank', branch: 'Anna Nagar', accountHolder: 'Ravi Kumar', revealed: false, hasAny: true });
    expect(await audits('VIEW_SENSITIVE')).toBe(0); // a masked read is not a reveal

    const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'coach.sensitive_update' } });
    const text = JSON.stringify(log);
    for (const secret of ['234567890123', 'ABCDE1234F', '1234567890', 'HDFC0001234']) expect(text).not.toContain(secret);
    expect(log.after).toMatchObject({ changedFields: expect.arrayContaining(['aadhaar', 'pan', 'bankAccount', 'ifsc']) });
  });

  it('C-10 a reveal returns the full values and is audited as VIEW_SENSITIVE', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    await api('PUT', `/coaches/${coach.id}/sensitive`, admin, { ...confirm, ...kyc });
    const full = (await api('GET', `/coaches/${coach.id}/sensitive?reveal=true`, admin)).json();
    expect(full).toMatchObject({ aadhaar: '234567890123', pan: 'ABCDE1234F', bankAccount: '1234567890', revealed: true });
    expect(await audits('VIEW_SENSITIVE')).toBe(1);
  });

  it('a partial write leaves the other fields alone, and null clears one', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    await api('PUT', `/coaches/${coach.id}/sensitive`, admin, { ...confirm, ...kyc });
    await api('PUT', `/coaches/${coach.id}/sensitive`, admin, { ...confirm, pan: 'ZZZZZ9999Z', bankName: null });
    const view = (await api('GET', `/coaches/${coach.id}/sensitive?reveal=true`, admin)).json();
    expect(view).toMatchObject({ pan: 'ZZZZZ9999Z', aadhaar: '234567890123', bankName: null, accountHolder: 'Ravi Kumar' });
  });

  it('a Super Coach reads and saves KYC like the admin; a Coach sees only their own, masked, and cannot reveal', async () => {
    const admin = await as('ADMIN');
    const other = await createCoach(admin);
    await api('PUT', `/coaches/${other.id}/sensitive`, admin, { ...confirm, ...kyc });
    expect((await api('GET', `/coaches/${other.id}/sensitive`, await as('SUPER_COACH'))).statusCode).toBe(200);
    expect((await api('PUT', `/coaches/${other.id}/sensitive`, await as('SUPER_COACH'), { ...confirm, pan: 'ZZZZZ9999Z' })).statusCode).toBe(200);

    const coachHeaders = await as('COACH');
    const me = await ctx.prisma.user.findUniqueOrThrow({ where: { email: 'coach@test.local' } });
    const mine = await ctx.prisma.coach.create({ data: { userId: me.id, code: 'COACH-0099', joinedOn: new Date('2026-01-01') } });
    expect((await api('GET', `/coaches/${other.id}/sensitive`, coachHeaders)).statusCode).toBe(404);
    expect((await api('PUT', `/coaches/${mine.id}/sensitive`, coachHeaders, { ...confirm, pan: 'ZZZZZ9999Z' })).statusCode).toBe(403);
    expect((await api('GET', `/coaches/${mine.id}/sensitive`, coachHeaders)).statusCode).toBe(200);
    expect((await api('GET', `/coaches/${mine.id}/sensitive?reveal=true`, coachHeaders)).statusCode).toBe(403);
  });

  it('list and detail responses never carry KYC', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    await api('PUT', `/coaches/${coach.id}/sensitive`, admin, { ...confirm, ...kyc });
    for (const url of ['/coaches', `/coaches/${coach.id}`]) {
      const body = (await api('GET', url, admin)).body;
      for (const secret of ['234567890123', 'ABCDE1234F', '1234567890', 'HDFC0001234', 'aadhaar', 'bankAccount']) expect(body).not.toContain(secret);
    }
  });
});

describe('coach profile photo', () => {
  const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6]).toString('base64')}`;

  it('the Admin saves it, it is served back and audited; a non-image is refused', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    expect(coach.photoRef).toBeNull();
    const saved = await api('PUT', `/coaches/${coach.id}/photo`, admin, { photo: jpeg });
    expect(saved.statusCode, saved.body).toBe(200);
    expect((await api('GET', `/coaches/${coach.id}`, admin)).json().photoRef).toEqual(expect.any(String));
    const served = await api('GET', `/coaches/${coach.id}/photo`, admin);
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toContain('image/jpeg');
    expect(await audits('coach.photo_update')).toBe(1);
    const bad = await api('PUT', `/coaches/${coach.id}/photo`, admin, { photo: `data:image/jpeg;base64,${Buffer.from('not an image').toString('base64')}` });
    expect(bad.json().code).toBe('BAD_PHOTO');
  });

  it('a coach cannot upload, or see another coach\'s photo', async () => {
    const admin = await as('ADMIN');
    const coach = await createCoach(admin);
    await api('PUT', `/coaches/${coach.id}/photo`, admin, { photo: jpeg });
    const other = await as('COACH');
    expect((await api('PUT', `/coaches/${coach.id}/photo`, other, { photo: jpeg })).statusCode).toBe(403);
    expect((await api('GET', `/coaches/${coach.id}/photo`, other)).statusCode).toBe(404);
  });
});
