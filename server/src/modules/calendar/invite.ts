// A calendar invitation (iCalendar, RFC 5545) for one weekly class. Gmail and other mail apps add it to the calendar.
import { addDays, istDateTimeToUtc } from '../../lib/time-ist.js';

export interface InviteEvent {
  uid: string;
  sequence: number;
  method: 'REQUEST' | 'CANCEL';
  organizer: string;
  attendee: string;
  attendeeName: string;
  summary: string;
  location: string;
  /** "HH:mm" IST. */
  startTime: string;
  endTime: string;
  /** IST dates of the classes, all on the same weekday, oldest first. */
  dates: string[];
}

const utc = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const local = (date: string, time: string) => `${date.replace(/-/g, '')}T${time.replace(':', '')}00`;
const text = (value: string) => value.replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
/** Lines longer than 75 characters continue on the next one, after a space. */
const fold = (line: string) => line.match(/.{1,73}/gu)!.join('\r\n ');

/** The weeks between the first and the last class with no class in them (a holiday, or someone else covering). */
export function skippedDates(dates: string[]): string[] {
  const has = new Set(dates);
  const skipped: string[] = [];
  for (let day = dates[0]!; day < dates[dates.length - 1]!; day = addDays(day, 7)) if (!has.has(day)) skipped.push(day);
  return skipped;
}

export function buildInvite(e: InviteEvent, now: Date): string {
  const first = e.dates[0]!;
  const skipped = skippedDates(e.dates);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Little Spartans//Coach classes//EN',
    'CALSCALE:GREGORIAN',
    `METHOD:${e.method}`,
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Kolkata',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0530',
    'TZOFFSETTO:+0530',
    'TZNAME:IST',
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    `UID:${e.uid}`,
    `SEQUENCE:${e.sequence}`,
    `DTSTAMP:${utc(now)}`,
    `DTSTART;TZID=Asia/Kolkata:${local(first, e.startTime)}`,
    `DTEND;TZID=Asia/Kolkata:${local(first, e.endTime)}`,
    ...(e.dates.length > 1 ? [`RRULE:FREQ=WEEKLY;UNTIL=${utc(istDateTimeToUtc(e.dates[e.dates.length - 1]!, e.startTime))}`] : []),
    ...(skipped.length ? [`EXDATE;TZID=Asia/Kolkata:${skipped.map((d) => local(d, e.startTime)).join(',')}`] : []),
    `SUMMARY:${text(e.summary)}`,
    `LOCATION:${text(e.location)}`,
    `ORGANIZER;CN=Little Spartans:mailto:${e.organizer}`,
    `ATTENDEE;CN=${text(e.attendeeName)};ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=FALSE:mailto:${e.attendee}`,
    `STATUS:${e.method === 'CANCEL' ? 'CANCELLED' : 'CONFIRMED'}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Class soon',
    'TRIGGER:-PT1H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
