import type { AccessGate } from '../../core/context.js';
import type { RoleName } from '../../core/permissions.js';
import { typesFor, type LegalRepository } from '../legal/legal.repository.js';

/**
 * Decides which gates a session must clear before using the app:
 * mandatory MFA for privileged roles and acceptance of the latest legal documents.
 */
export class AccessGatePolicy {
  constructor(
    private readonly legal: LegalRepository,
    private readonly mfaRequiredRoles: readonly RoleName[],
  ) {}

  async gatesFor(user: { id: string; mfaEnabled: boolean }, role: RoleName): Promise<AccessGate[]> {
    const gates: AccessGate[] = [];
    if (this.mfaRequiredRoles.includes(role) && !user.mfaEnabled) gates.push('MFA_SETUP_REQUIRED');
    if ((await this.pendingDocumentIds(user.id, role)).length > 0) gates.push('TERMS_PENDING');
    return gates;
  }

  async pendingDocumentIds(userId: string, role: RoleName): Promise<string[]> {
    const latest = (await this.legal.latestOf(typesFor(role))).filter((d) => d.requiresAcceptance);
    const accepted = await this.legal.acceptedIds(userId, latest.map((d) => d.id));
    return latest.filter((d) => !accepted.has(d.id)).map((d) => d.id);
  }
}
