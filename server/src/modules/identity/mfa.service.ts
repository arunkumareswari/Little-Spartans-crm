import type { AuthContext, Clock } from '../../core/context.js';
import { ConflictError, InvalidCodeError, NotFoundError } from '../../core/errors.js';
import type { FieldCipher } from '../../lib/field-crypto.js';
import { generateTotpSecret, otpauthUri, verifyTotp } from '../../lib/totp.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { UserRepository } from './identity.repository.js';

/** Authenticator-app (TOTP) enrolment for the signed-in user. */
export class MfaService {
  constructor(
    private readonly deps: { users: UserRepository; audit: AuditRepository; cipher: FieldCipher; clock: Clock },
  ) {}

  /** Creates a new secret (stored encrypted, not yet active) and returns what the QR code needs. */
  async beginSetup(auth: AuthContext): Promise<{ secret: string; otpauthUri: string }> {
    const user = await this.deps.users.findById(auth.userId);
    if (!user) throw new NotFoundError('User');
    if (user.mfaEnabled) throw new ConflictError('Two-step verification is already on for this account');
    const secret = generateTotpSecret();
    await this.deps.users.setMfa(user.id, { totpSecretEnc: this.deps.cipher.encrypt(secret), mfaEnabled: false, mfaLastStep: null });
    return { secret, otpauthUri: otpauthUri(secret, user.email ?? user.fullName) };
  }

  /** Confirms the app works by checking one code, then switches MFA on. */
  async enable(auth: AuthContext, code: string): Promise<void> {
    const user = await this.deps.users.findById(auth.userId);
    if (!user) throw new NotFoundError('User');
    if (user.mfaEnabled) throw new ConflictError('Two-step verification is already on for this account');
    if (!user.totpSecretEnc) throw new ConflictError('Start the setup first');

    const step = verifyTotp(this.deps.cipher.decrypt(user.totpSecretEnc), code.trim(), this.deps.clock.now(), null);
    if (step === null) throw new InvalidCodeError('That code is not right. Enter the 6-digit code currently shown in the app.');
    await this.deps.users.setMfa(user.id, { mfaEnabled: true, mfaLastStep: step });
    await this.deps.audit.append(auditFrom(auth, { action: 'auth.mfa_enabled', entityType: 'user', entityId: user.id }));
  }
}
