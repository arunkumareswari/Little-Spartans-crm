import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoleName } from '../src/core/permissions.js';
import { createTestContext, loginAs, resetDatabase, WEB_ORIGIN, type TestContext } from './helpers.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.app.close();
  await ctx.prisma.$disconnect();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
});

const as = async (role: RoleName) => ({ cookie: await loginAs(ctx, role), origin: WEB_ORIGIN });
const api = (method: 'GET' | 'PUT' | 'POST', url: string, headers: Record<string, string>, payload?: object) =>
  ctx.app.inject({ method, url: `/api/v1${url}`, headers, ...(payload ? { payload } : {}) });

const draft = {
  version: '1.0',
  conductVersion: '1.0',
  sections: [{ number: 1, title: 'Admission', points: ['Fees are paid before the first class.'] }],
  dos: ['Arrive ten minutes early.'],
  donts: ['Do not enter the training area.'],
  acknowledgement: 'I have read and I agree to the academy rules.',
};

describe('access and terms: who may use the admin endpoints', () => {
  it.each(['/settings/audit-log', '/settings/role-permissions', '/legal-documents/draft', '/legal-documents/acceptances'])('only the Admin reads %s', async (url) => {
    expect((await api('GET', url, await as('ADMIN'))).statusCode).toBe(200);
    for (const role of ['COACH', 'PARENT'] as const) expect((await api('GET', url, await as(role))).statusCode, role).toBe(403);
    expect((await api('GET', url, {})).statusCode).toBe(401);
  });

  it('lists the role permissions the server enforces', async () => {
    const items = (await api('GET', '/settings/role-permissions', await as('ADMIN'))).json().items;
    expect(items).toContainEqual({ role: 'ADMIN', permission: 'user:manage' });
    expect(items).not.toContainEqual({ role: 'COACH', permission: 'user:manage' });
  });
});

describe('parent terms: draft and publish', () => {
  it('saves a draft, publishes both documents without locking anyone out, and refuses a used version', async () => {
    const admin = await as('ADMIN');
    expect((await api('POST', '/legal-documents/draft/publish', admin, { termsVersion: '1.0', conductVersion: '1.0' })).json().code).toBe('NO_DRAFT');
    expect((await api('PUT', '/legal-documents/draft', admin, draft)).statusCode).toBe(204);
    expect((await api('GET', '/legal-documents/draft', admin)).json().draft).toEqual(draft);
    const published = await api('POST', '/legal-documents/draft/publish', admin, { termsVersion: '1.1', conductVersion: '1.1' });
    expect(published.statusCode, published.body).toBe(204);
    const docs = (await api('GET', '/legal-documents', admin)).json().items;
    expect(docs.map((d: { type: string; version: string; requiresAcceptance: boolean }) => [d.type, d.version, d.requiresAcceptance]).sort()).toEqual([
      ['PARENT_DOS_DONTS', '1.1', false],
      ['TERMS', '1.1', false],
    ]);
    expect((await api('GET', '/legal-documents/pending', admin)).json().items).toHaveLength(0);
    expect((await api('POST', '/legal-documents/draft/publish', admin, { termsVersion: '1.1', conductVersion: '1.2' })).statusCode).toBe(409);
    const trail = (await api('GET', '/settings/audit-log', admin)).json().items;
    expect(trail.map((t: { action: string }) => t.action)).toEqual(expect.arrayContaining(['legal.publish', 'legal.draft_saved']));
  });

  it('names the holiday in the activity history', async () => {
    const admin = await as('ADMIN');
    expect((await api('POST', '/holidays', admin, { scope: 'GLOBAL', dateFrom: '2099-01-15', dateTo: '2099-01-15', reason: 'OTHER', note: 'Pongal' })).statusCode).toBeLessThan(300);
    const trail = (await api('GET', '/settings/audit-log', admin)).json().items;
    expect(trail.find((t: { action: string }) => t.action === 'holiday.declare').subject).toBe('Pongal');
  });
});
