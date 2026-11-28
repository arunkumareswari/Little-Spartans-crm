import type { LegalDocumentType } from '@prisma/client';
import type { ActorContext, AuthContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ConflictError, NotFoundError } from '../../core/errors.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { AccessGatePolicy } from '../identity/access-gate.policy.js';
import { LEGAL_AUDIENCE, type LegalDocument, type LegalRepository } from './legal.repository.js';

export interface PublishInput {
  type: LegalDocumentType;
  version: string;
  contentMd: string;
  requiresAcceptance: boolean;
}

/**
 * Terms & Conditions, Do's & Don'ts, privacy notice and coach code (CUST-06, BR-10).
 * Publishing a new version makes everyone in its audience accept it again.
 */
export class LegalService {
  constructor(
    private readonly deps: { legal: LegalRepository; audit: AuditRepository; gates: AccessGatePolicy; clock: Clock },
  ) {}

  list(): Promise<LegalDocument[]> {
    return this.deps.legal.list();
  }

  async publish(actor: ActorContext, input: PublishInput): Promise<LegalDocument> {
    const { legal, audit, clock } = this.deps;
    if (await legal.findVersion(input.type, input.version)) {
      throw new ConflictError(`Version ${input.version} of this document already exists. Use a new version number.`);
    }
    const doc = await legal.publish(input, clock.now());
    await audit.append(
      auditFrom(actor, { action: 'legal.publish', entityType: 'legal_document', entityId: doc.id, after: { type: doc.type, version: doc.version } }),
    );
    return doc;
  }

  /** Documents this user still has to accept, in display order. */
  async pending(auth: AuthContext): Promise<LegalDocument[]> {
    const ids = new Set(await this.deps.gates.pendingDocumentIds(auth.userId, auth.role));
    const docs = await Promise.all([...ids].map((id) => this.deps.legal.findById(id)));
    const order: LegalDocumentType[] = ['TERMS', 'PRIVACY_NOTICE', 'PARENT_DOS_DONTS', 'COACH_CODE'];
    return docs.filter((d): d is LegalDocument => !!d).sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  }

  async get(auth: AuthContext, id: string): Promise<LegalDocument> {
    const doc = await this.deps.legal.findById(id);
    if (!doc || !LEGAL_AUDIENCE[doc.type].includes(auth.role)) throw new NotFoundError('Document', id);
    return doc;
  }

  async accept(auth: AuthContext, id: string, meta: { userAgent?: string | undefined }): Promise<void> {
    const doc = await this.get(auth, id);
    const [latest] = await this.deps.legal.latestOf([doc.type]);
    if (latest?.id !== doc.id) {
      throw new BusinessRuleError('OUTDATED_VERSION', 'A newer version of this document exists. Please reload and accept the latest one.');
    }
    await this.deps.legal.accept({ userId: auth.userId, legalDocumentId: id, ip: auth.ip, userAgent: meta.userAgent }, this.deps.clock.now());
    await this.deps.audit.append(
      auditFrom(auth, { action: 'legal.accept', entityType: 'legal_document', entityId: id, after: { type: doc.type, version: doc.version } }),
    );
  }
}
