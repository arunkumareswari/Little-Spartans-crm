import type { LegalDocumentType } from '@prisma/client';
import type { ActorContext, AuthContext, Clock } from '../../core/context.js';
import { BusinessRuleError, ConflictError, NotFoundError } from '../../core/errors.js';
import { auditFrom, type AuditRepository } from '../audit/audit.repository.js';
import type { AccessGatePolicy } from '../identity/access-gate.policy.js';
import type { SettingsRepository } from '../settings/settings.repository.js';
import { LEGAL_AUDIENCE, type LegalDocument, type LegalRepository } from './legal.repository.js';

const DRAFT_KEY = 'terms_draft';

export interface TermsContent {
  version: string;
  conductVersion: string;
  sections: Array<{ number: number; title: string; points: string[] }>;
  dos: string[];
  donts: string[];
  acknowledgement: string;
}

const bullets = (items: string[]) => items.map((p) => `- ${p}`).join('\n');
const termsMarkdown = (c: TermsContent) => ['# Terms and Conditions', ...c.sections.map((s) => `## ${s.number}. ${s.title}\n${bullets(s.points)}`)].join('\n\n');
const conductMarkdown = (c: TermsContent) => ["# Parent Do's and Don'ts", `## Do's\n${bullets(c.dos)}`, `## Don'ts\n${bullets(c.donts)}`, c.acknowledgement].join('\n\n');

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
    private readonly deps: { legal: LegalRepository; audit: AuditRepository; gates: AccessGatePolicy; clock: Clock; settings: SettingsRepository },
  ) {}

  async draft(): Promise<TermsContent | null> {
    const saved = await this.deps.settings.get(DRAFT_KEY);
    return saved ? (JSON.parse(saved) as TermsContent) : null;
  }

  /** The Admin's working copy of the parent terms. Nothing is shown to parents until it is published. */
  async saveDraft(actor: ActorContext, content: TermsContent): Promise<void> {
    await this.deps.settings.set(DRAFT_KEY, JSON.stringify(content), actor.userId);
    await this.deps.audit.append(auditFrom(actor, { action: 'legal.draft_saved', entityType: 'legal_document', entityId: null, after: { sections: content.sections.length } }));
  }

  /**
   * Publishes the draft as a new TERMS and PARENT_DOS_DONTS version.
   * Acceptance is not enforced yet: no screen can collect it, so requiring it would lock everyone out.
   */
  async publishTerms(actor: ActorContext, input: { termsVersion: string; conductVersion: string }): Promise<void> {
    const content = await this.draft();
    if (!content) throw new BusinessRuleError('NO_DRAFT', 'Save the terms before publishing them.');
    const documents = [
      { type: 'TERMS' as const, version: input.termsVersion, contentMd: termsMarkdown(content) },
      { type: 'PARENT_DOS_DONTS' as const, version: input.conductVersion, contentMd: conductMarkdown(content) },
    ];
    for (const d of documents) {
      if (await this.deps.legal.findVersion(d.type, d.version)) {
        throw new ConflictError(`Version ${d.version} of this document already exists. Use a new version number.`);
      }
    }
    for (const d of documents) await this.publish(actor, { ...d, requiresAcceptance: false });
    await this.saveDraft(actor, { ...content, version: input.termsVersion, conductVersion: input.conductVersion });
  }

  acceptances() {
    return this.deps.legal.listAcceptances();
  }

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
