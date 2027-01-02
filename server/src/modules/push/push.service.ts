// Web Push: a notification on the Admin's laptop or phone when a parent writes on WhatsApp, also with the portal
// closed. Only someone who is still signed in as Admin gets it.
import type { PrismaClient } from '@prisma/client';
import type { FastifyBaseLogger } from 'fastify';
import webpush from 'web-push';
import type { Clock } from '../../core/context.js';
import type { FieldCipher } from '../../lib/field-crypto.js';

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}
export type SendPush = (target: PushTarget, payload: string, keys: { publicKey: string; privateKey: string; subject: string }) => Promise<unknown>;

const webPushSend: SendPush = (t, payload, keys) =>
  webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, payload, { vapidDetails: keys, TTL: 24 * 3600, urgency: 'high', timeout: 10_000 });

export class PushService {
  constructor(
    private readonly deps: { prisma: PrismaClient; cipher: FieldCipher; clock: Clock; appBaseUrl: string; send?: SendPush | undefined; logger?: Pick<FastifyBaseLogger, 'warn'> },
  ) {}

  private async keys(): Promise<{ publicKey: string; privateKey: string }> {
    const { prisma, cipher } = this.deps;
    let row = await prisma.pushKey.findUnique({ where: { id: 1 } });
    if (!row) {
      const made = webpush.generateVAPIDKeys();
      // Two requests at once: the first one's keys stay.
      await prisma.pushKey.createMany({ data: [{ id: 1, publicKey: made.publicKey, privateKeyEnc: new Uint8Array(cipher.encrypt(made.privateKey)) }], skipDuplicates: true });
      row = (await prisma.pushKey.findUnique({ where: { id: 1 } }))!;
    }
    return { publicKey: row.publicKey, privateKey: cipher.decrypt(Buffer.from(row.privateKeyEnc)) };
  }

  async publicKey(): Promise<string> {
    return (await this.keys()).publicKey;
  }

  async subscribe(userId: string, t: PushTarget): Promise<void> {
    const data = { userId, p256dh: t.p256dh, auth: t.auth };
    await this.deps.prisma.pushSubscription.upsert({ where: { endpoint: t.endpoint }, create: { endpoint: t.endpoint, ...data }, update: data });
  }

  /** "Ram parent: Is Saturday ok?" to every signed-in Admin device. Never throws. */
  async newMessage(phoneE164: string, body: string): Promise<void> {
    try {
      const { prisma, clock } = this.deps;
      const targets = await prisma.pushSubscription.findMany({
        where: { user: { status: 'ACTIVE', roles: { some: { role: 'ADMIN' } }, sessions: { some: { revokedAt: null, expiresAt: { gt: clock.now() } } } } },
      });
      if (targets.length === 0) return;
      const parent = await prisma.parent.findUnique({ where: { phoneE164 }, select: { fullName: true } });
      const named = parent?.fullName ?? (await prisma.whatsappContact.findUnique({ where: { phoneE164 } }))?.name
        ?? (await prisma.lead.findFirst({ where: { phoneE164 }, orderBy: { createdAt: 'desc' }, select: { parentName: true } }))?.parentName;
      const payload = JSON.stringify({ title: named ?? phoneE164, body: body.slice(0, 140), tag: phoneE164, url: `/#inbox=${encodeURIComponent(phoneE164)}` });
      const keys = { ...(await this.keys()), subject: this.deps.appBaseUrl.startsWith('https://') ? this.deps.appBaseUrl : 'mailto:admin@localhost.invalid' };
      await Promise.all(
        targets.map(async (t) => {
          try {
            await (this.deps.send ?? webPushSend)(t, payload, keys);
          } catch (error) {
            const status = (error as { statusCode?: number }).statusCode;
            // The browser dropped this subscription: forget it.
            if (status === 404 || status === 410) await prisma.pushSubscription.deleteMany({ where: { id: t.id } });
            else this.deps.logger?.warn({ status }, 'push notification could not be sent');
          }
        }),
      );
    } catch (error) {
      this.deps.logger?.warn({ err: error }, 'push notification failed');
    }
  }
}
