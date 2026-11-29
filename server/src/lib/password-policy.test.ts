import { describe, expect, it } from 'vitest';
import { assertPasswordPolicy } from './password-hasher.js';

const parent = { minLength: 8 };
const staff = { minLength: 12 };
const problem = (fn: () => void) => { try { fn(); return null; } catch (e) { return (e as { details?: { message: string }[] }).details?.[0]?.message ?? 'thrown'; } };

describe('password policy', () => {
  it('parents may use 8 characters, staff need 12', () => {
    expect(problem(() => assertPasswordPolicy('Kv7mQ2xw', 'p@x.com', parent))).toBeNull();
    expect(problem(() => assertPasswordPolicy('Kv7mQ2x', 'p@x.com', parent))).toBe('Use at least 8 characters');
    expect(problem(() => assertPasswordPolicy('Kv7mQ2xw', 'a@x.com', staff))).toBe('Use at least 12 characters');
  });

  it('refuses the easy passwords people pick first, even when long enough', () => {
    for (const weak of ['12345678', '87654321', 'password', 'Password123', 'aaaaaaaa', 'abababab', 'qwertyuiop', 'spartans', '11111111']) {
      expect(problem(() => assertPasswordPolicy(weak, 'zz@x.com', parent)), weak).toMatch(/too easy/);
    }
  });

  it('refuses a password that contains the email name', () => {
    expect(problem(() => assertPasswordPolicy('priya-2026-ok', 'priya@x.com', parent))).toBe('Do not use your email name in the password');
  });

  it('accepts random words and mixed characters', () => {
    expect(problem(() => assertPasswordPolicy('blue-mango-train', 'p@x.com', staff))).toBeNull();
    expect(problem(() => assertPasswordPolicy('Tr4in#Blue', 'p@x.com', parent))).toBeNull();
  });
});
