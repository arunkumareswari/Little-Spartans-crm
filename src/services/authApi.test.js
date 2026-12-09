import { describe, expect, it } from 'vitest';
import { toUiAccount } from './authApi';

const apiUser = (activeRole) => ({
  id: 'u1', fullName: 'Priya Test', email: 'priya@example.test', phoneE164: '+919800000000',
  activeRole, roles: [activeRole], permissions: ['X'], mfaEnabled: false, gates: {},
});

describe('toUiAccount', () => {
  it.each([
    ['ADMIN', 'admin'],
    ['SUPER_COACH', 'super_coach'],
    ['COACH', 'coach'],
    ['PARENT', 'parent'],
  ])('maps %s to the %s portal', (role, portal) => {
    expect(toUiAccount(apiUser(role)).role).toBe(portal);
  });

  it('copies the identity fields the screens read', () => {
    expect(toUiAccount(apiUser('COACH'))).toMatchObject({ id: 'u1', name: 'Priya Test', email: 'priya@example.test', phone: '+919800000000', status: 'Active' });
  });
});
