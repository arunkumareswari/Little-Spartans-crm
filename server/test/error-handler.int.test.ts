// F-06: database errors that mean "conflict" or "gone" are not reported as a server fault.
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { registerErrorHandler } from '../src/plugins/error-handler.js';

async function responseFor(code: string) {
  const app = Fastify();
  registerErrorHandler(app);
  app.get('/boom', async () => {
    throw Object.assign(new Error('Foreign key constraint failed on the field: secret_column'), { code });
  });
  const res = await app.inject({ method: 'GET', url: '/boom' });
  await app.close();
  return res;
}

describe('error handler: Prisma errors', () => {
  it.each([
    ['P2003', 409, 'REFERENCE_CONFLICT'],
    ['P2025', 404, 'NOT_FOUND'],
    ['P2999', 500, 'INTERNAL_ERROR'],
  ])('%s -> %i %s, without internal details', async (code, status, problem) => {
    const res = await responseFor(code);
    expect(res.statusCode).toBe(status);
    expect(res.json().code).toBe(problem);
    expect(res.body).not.toContain('secret_column');
  });
});
