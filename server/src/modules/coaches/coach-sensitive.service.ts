import type { ActorContext } from '../../core/context.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../core/errors.js';
import type { ConfirmedChange } from '../../core/pagination.js';
import type { Repositories, UnitOfWork } from '../../db/unit-of-work.js';
import type { FieldCipher } from '../../lib/field-crypto.js';
import { auditFrom } from '../audit/audit.repository.js';
import { maskTail, normaliseKyc, type KycInput } from './coach-rules.js';
import type { Viewer } from './coach.service.js';
import type { SensitiveBlobs, SensitiveField } from './coach.types.js';

export type CoachSensitiveRepos = Pick<Repositories, 'coaches' | 'audit'>;

const FIELDS: readonly SensitiveField[] = ['aadhaar', 'pan', 'bankAccount', 'ifsc', 'bankName', 'branch', 'accountHolder'];
/** Fields hidden behind the last four characters unless revealed (the others are not secrets on their own). */
const MASKED: ReadonlySet<SensitiveField> = new Set(['aadhaar', 'pan', 'bankAccount']);

export type SensitiveView = Record<SensitiveField, string | null> & { revealed: boolean; hasAny: boolean };

/**
 * The only way to reach a coach's KYC and bank details (C-09, C-10, BR-26). Values are encrypted per field,
 * masked on read, and a full reveal is an audited event. Writes are confirmed changes and log field names only.
 */
export class CoachSensitiveService {
  constructor(private readonly deps: { uow: UnitOfWork<CoachSensitiveRepos>; cipher: FieldCipher }) {}

  /** `reveal` shows the full values: admin only, and written to the audit log as VIEW_SENSITIVE. */
  async read(actor: ActorContext, viewer: Viewer, coachId: string, reveal: boolean): Promise<SensitiveView> {
    const { coaches, audit } = this.deps.uow.repos;
    const coach = await coaches.findById(coachId);
    if (!coach || (viewer.level === 'SELF' && coach.userId !== viewer.userId)) throw new NotFoundError('Coach', coachId);
    if (viewer.level === 'PEER') throw new ForbiddenError(); // BR-26: a Super Coach never sees KYC or pay
    if (reveal && viewer.level !== 'ADMIN') throw new ForbiddenError(); // a coach sees their own details masked only

    const blobs = (await coaches.getSensitive(coachId)) ?? {};
    const view = {} as SensitiveView;
    let hasAny = false;
    for (const field of FIELDS) {
      const blob = blobs[field];
      const plain = blob ? this.deps.cipher.decrypt(blob) : null;
      if (plain !== null) hasAny = true;
      view[field] = plain !== null && MASKED.has(field) && !reveal ? maskTail(plain) : plain;
    }
    view.revealed = reveal;
    view.hasAny = hasAny;
    if (reveal) {
      await audit.append(auditFrom(actor, { action: 'VIEW_SENSITIVE', entityType: 'coach', entityId: coachId, after: { fields: FIELDS.filter((f) => blobs[f]) } }));
    }
    return view;
  }

  /** Sends only the fields to change: a missing field is untouched, null or blank clears it. */
  async write(actor: ActorContext, coachId: string, input: KycInput, change: ConfirmedChange): Promise<void> {
    const { values, problems } = normaliseKyc(input);
    if (problems.length > 0) throw new ValidationError('Please fix the highlighted fields', problems);
    const changed = Object.keys(values) as SensitiveField[];
    if (changed.length === 0) return;
    await this.deps.uow.run(async ({ coaches, audit }) => {
      if (!(await coaches.findById(coachId))) throw new NotFoundError('Coach', coachId);
      const blobs: SensitiveBlobs = {};
      for (const field of changed) {
        const value = values[field];
        blobs[field] = value === null || value === undefined ? null : this.deps.cipher.encrypt(value);
      }
      await coaches.saveSensitive(coachId, blobs, actor.userId);
      await audit.append(auditFrom(actor, { action: 'coach.sensitive_update', entityType: 'coach', entityId: coachId, after: { changedFields: changed }, reason: change.reason })); // names only, never values
    });
  }
}
