import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AesGcmFieldCipher } from './field-crypto.js';
import { maskPhone, normaliseIndianMobile } from './phone.js';
import { generateTotpSecret, otpauthUri, totpCode, totpStep, verifyTotp } from './totp.js';

// RFC 6238 Appendix B, SHA-1 seed "12345678901234567890" (base32 below), truncated to 6 digits.
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

describe('TOTP (RFC 6238)', () => {
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1234567890, '005924'],
    [2000000000, '279037'],
  ])('t=%i → %s', (seconds, expected) => {
    expect(totpCode(RFC_SECRET, totpStep(new Date(seconds * 1000)))).toBe(expected);
  });

  it('accepts ±1 step of drift and rejects older/replayed steps', () => {
    const at = new Date(1234567890 * 1000);
    const step = totpStep(at);
    const previous = totpCode(RFC_SECRET, step - 1);
    expect(verifyTotp(RFC_SECRET, previous, at, null)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, previous, at, step - 1)).toBeNull(); // replay
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 2), at, null)).toBeNull(); // too old
    expect(verifyTotp(RFC_SECRET, 'abc123', at, null)).toBeNull();
  });

  it('generates 32-char base32 secrets and a valid otpauth URI', () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(otpauthUri(secret, 'admin@example.com')).toBe(
      `otpauth://totp/Little%20Spartans%3Aadmin%40example.com?secret=${secret}&issuer=Little+Spartans&algorithm=SHA1&digits=6&period=30`,
    );
  });
});

describe('AesGcmFieldCipher', () => {
  const key = randomBytes(32).toString('base64');

  it('round-trips and uses a fresh IV each time', () => {
    const cipher = new AesGcmFieldCipher(key);
    const a = cipher.encrypt('JBSWY3DPEHPK3PXP');
    const b = cipher.encrypt('JBSWY3DPEHPK3PXP');
    expect(a.equals(b)).toBe(false);
    expect(cipher.decrypt(a)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('detects tampering and wrong keys', () => {
    const cipher = new AesGcmFieldCipher(key);
    const blob = cipher.encrypt('secret');
    blob[blob.length - 1]! ^= 0xff;
    expect(() => cipher.decrypt(blob)).toThrow();
    const other = new AesGcmFieldCipher(randomBytes(32).toString('base64'));
    expect(() => other.decrypt(cipher.encrypt('secret'))).toThrow();
  });

  it('rejects keys that are not 32 bytes', () => {
    expect(() => new AesGcmFieldCipher(randomBytes(16).toString('base64'))).toThrow(/32 bytes/);
  });
});

describe('normaliseIndianMobile', () => {
  it.each([
    ['98765 43210', '+919876543210'],
    ['098765-43210', '+919876543210'],
    ['+91 98765 43210', '+919876543210'],
    ['919876543210', '+919876543210'],
  ])('%s → %s', (input, expected) => {
    expect(normaliseIndianMobile(input)).toBe(expected);
  });

  it.each(['12345', '5876543210', '+1 415 555 0100', 'abc'])('rejects %s', (input) => {
    expect(normaliseIndianMobile(input)).toBeNull();
  });

  it('masks for display', () => {
    expect(maskPhone('+919876543210')).toBe('+91 ••••• •3210');
  });
});
