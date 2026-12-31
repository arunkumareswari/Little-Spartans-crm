import type { ActorContext } from '../../core/context.js';
import { CodedConflictError } from '../../core/errors.js';
import type { Repositories } from '../../db/unit-of-work.js';
import type { NormalisedGuardian } from './enrolment-rules.js';
import type { ParentRecord } from './kid.types.js';

/**
 * K-04 link an existing parent by phone (never a second row, never overwrite their name),
 * K-05 refuse numbers that belong to staff, K-06 otherwise create a PARENT login (invited, OTP only).
 */
export async function resolveParent(
  repos: Pick<Repositories, 'kids' | 'users'>,
  actor: ActorContext,
  g: NormalisedGuardian,
  /** Every new parent gets fee and class messages; offers only when asked for. An existing parent's answer is never taken back here. */
  whatsapp: { utility: boolean; marketing: boolean },
): Promise<{ parent: ParentRecord; isNew: boolean }> {
  const existing = await repos.kids.findParentByPhone(g.phoneE164);
  if (existing) {
    const granted = {
      ...(whatsapp.utility && !existing.whatsappOptIn ? { whatsappOptIn: true } : {}),
      ...(whatsapp.marketing && !existing.whatsappMarketingOptIn ? { whatsappMarketingOptIn: true } : {}),
    };
    return { parent: Object.keys(granted).length > 0 ? await repos.kids.updateParent(existing.id, granted) : existing, isNew: false };
  }
  if (await repos.users.findByPhone(g.phoneE164)) {
    throw new CodedConflictError('PHONE_BELONGS_TO_STAFF', 'This mobile number already belongs to a staff account. Use a different parent number.');
  }
  const email = g.email?.trim().toLowerCase() || null; // an email lets the parent sign in with a password
  if (email && (await repos.users.findByEmail(email))) {
    throw new CodedConflictError('EMAIL_IN_USE', 'This email already belongs to another account. Use a different email, or leave it empty.');
  }
  const user = await repos.users.create({ email, phoneE164: g.phoneE164, fullName: g.fullName, roles: ['PARENT'], status: 'INVITED', grantedBy: actor.userId });
  const parent = await repos.kids.createParent(
    { userId: user.id, fullName: g.fullName, phoneE164: g.phoneE164, email: g.email ?? null, relationship: g.relationship, whatsappOptIn: true, whatsappMarketingOptIn: whatsapp.marketing },
    actor.userId,
  );
  return { parent, isNew: true };
}
