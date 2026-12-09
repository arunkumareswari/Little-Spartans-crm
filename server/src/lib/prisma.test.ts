import { describe, expect, it } from 'vitest';
import { DEFAULT_STATEMENT_TIMEOUT_MS, withStatementTimeout } from './prisma.js';

const BASE = 'postgresql://app:pw@db.internal:5432/ls?schema=public';

describe('withStatementTimeout (F-07)', () => {
  it('adds a 15 s statement_timeout by default and keeps the other parameters', () => {
    const url = new URL(withStatementTimeout(BASE));
    expect(url.searchParams.get('options')).toBe(`-c statement_timeout=${DEFAULT_STATEMENT_TIMEOUT_MS}`);
    expect(DEFAULT_STATEMENT_TIMEOUT_MS).toBe(15_000);
    expect(url.searchParams.get('schema')).toBe('public');
    expect(url.pathname).toBe('/ls');
  });

  it('leaves an options parameter that DATABASE_URL already sets untouched', () => {
    const own = `${BASE}&options=-c%20statement_timeout%3D5000`;
    expect(withStatementTimeout(own)).toBe(own);
  });
});
