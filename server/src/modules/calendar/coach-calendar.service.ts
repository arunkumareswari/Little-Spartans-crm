// Keeps each coach's calendar in step with their classes. It compares the classes assigned now with what was last
// emailed, and sends an invite only for a weekly class that is new, changed or gone. Every way of assigning,
// swapping or cancelling is covered, because only the result is looked at.
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { FastifyBaseLogger } from 'fastify';
import type { Clock } from '../../core/context.js';
import { maskRecipient } from '../../integrations/notifier.js';
import type { SendMail } from '../../integrations/smtp-notifier.js';
import { dateToIso, isoToDate, isoWeekday, todayIst, weekdayLabel } from '../../lib/time-ist.js';
import { buildInvite } from './invite.js';

/** Gmail limits how much an account sends; what is left over goes in the next run. */
const MAX_PER_RUN = 20;

interface Series {
  coachId: string;
  key: string;
  email: string;
  name: string;
  summary: string;
  location: string;
  startTime: string;
  endTime: string;
  dates: string[];
}

const istTime = (at: Date) => new Date(at.getTime() + 330 * 60_000).toISOString().slice(11, 16);

export class CoachCalendarService {
  constructor(
    private readonly deps: { prisma: PrismaClient; clock: Clock; from: string; sendMail: SendMail; logger: Pick<FastifyBaseLogger, 'info' | 'warn'> },
  ) {}

  private async wanted(today: string): Promise<Map<string, Series>> {
    const rows = await this.deps.prisma.coachAssignment.findMany({
      where: { status: 'ACTIVE', session: { status: 'SCHEDULED', sessionDate: { gte: isoToDate(today) } }, coach: { status: 'ACTIVE' } },
      select: {
        coachId: true,
        coach: { select: { user: { select: { email: true, fullName: true } } } },
        session: { select: { sessionDate: true, startAt: true, endAt: true, batchId: true, batch: { select: { name: true, program: { select: { name: true } }, center: { select: { name: true, address: true } } } } } },
      },
      orderBy: { session: { startAt: 'asc' } },
    });
    const series = new Map<string, Series>();
    for (const { coachId, coach, session } of rows) {
      if (!coach.user.email) continue;
      const date = dateToIso(session.sessionDate);
      const startTime = istTime(session.startAt);
      const endTime = istTime(session.endAt);
      const key = `${session.batchId}|${isoWeekday(date)}|${startTime}|${endTime}`;
      const id = `${coachId}|${key}`;
      const { program, center, name } = session.batch;
      const found = series.get(id) ?? {
        coachId, key, email: coach.user.email, name: coach.user.fullName,
        summary: [program.name, name].filter(Boolean).join(' - '), location: [center.name, center.address].filter(Boolean).join(', '),
        startTime, endTime, dates: [],
      };
      if (!found.dates.includes(date)) found.dates.push(date);
      series.set(id, found);
    }
    return series;
  }

  /** Sends what is out of date; returns how many emails went out. */
  async sync(): Promise<number> {
    const { prisma, clock } = this.deps;
    const today = todayIst(clock.now());
    const wanted = await this.wanted(today);
    const sent = await prisma.coachCalendarEvent.findMany({ include: { coach: { select: { user: { select: { fullName: true } } } } } });
    const byId = new Map(sent.map((s) => [`${s.coachId}|${s.seriesKey}`, s]));
    let count = 0;

    for (const id of new Set([...wanted.keys(), ...byId.keys()])) {
      if (count >= MAX_PER_RUN) break;
      const now = wanted.get(id);
      const before = byId.get(id);
      // Classes already held stay in the calendar: only today's and later ones are compared.
      const held = before && !before.cancelled ? before.dates.filter((d) => d < today) : [];
      const coming = before && !before.cancelled ? before.dates.filter((d) => d >= today) : [];
      const dates = [...held, ...(now?.dates ?? [])].sort();
      const same = now
        ? before && !before.cancelled && before.email === now.email && before.summary === now.summary && before.location === now.location && coming.join() === now.dates.join()
        : coming.length === 0;
      if (same) continue;

      const source = now ?? before!;
      const cancel = dates.length === 0;
      const event = {
        uid: before?.uid ?? `${randomUUID()}@littlespartans`,
        sequence: before ? before.sequence + 1 : 0,
        email: source.email,
        summary: source.summary,
        location: source.location,
        startTime: source.startTime,
        endTime: source.endTime,
        dates: cancel ? before!.dates : dates,
      };
      const name = now?.name ?? before!.coach.user.fullName;
      const day = `${weekdayLabel(isoWeekday(event.dates[0]!))} ${event.startTime}-${event.endTime}`;
      const what = cancel ? 'Removed from your classes' : before && !before.cancelled ? 'Class updated' : 'New class';
      try {
        await this.deps.sendMail({
          from: this.deps.from,
          to: event.email,
          subject: `${what}: ${event.summary} (${day})`,
          text: `Hi ${name},\n\n${what}: ${event.summary}\n${day}\n${event.location}\n\nThe calendar invite with this email keeps your calendar up to date.\n\nLittle Spartans`,
          icalEvent: {
            method: cancel ? 'CANCEL' : 'REQUEST',
            content: buildInvite({ ...event, method: cancel ? 'CANCEL' : 'REQUEST', organizer: this.organizer(), attendee: event.email, attendeeName: name }, clock.now()),
          },
        });
      } catch (error) {
        // Not saved, so it is tried again next time. The error code only: the message can repeat the address.
        this.deps.logger.warn({ to: maskRecipient('EMAIL', event.email), code: (error as { code?: string }).code }, 'calendar invite could not be sent');
        break;
      }
      const data = { ...event, cancelled: cancel, sentAt: clock.now() };
      if (before) await prisma.coachCalendarEvent.update({ where: { id: before.id }, data });
      else await prisma.coachCalendarEvent.create({ data: { ...data, coachId: now!.coachId, seriesKey: now!.key } });
      count += 1;
    }
    if (count) this.deps.logger.info({ count }, 'calendar invites sent');
    return count;
  }

  /** "Little Spartans <mail@x>" or a bare address. */
  private organizer(): string {
    return /<([^>]+)>/.exec(this.deps.from)?.[1] ?? this.deps.from;
  }
}
