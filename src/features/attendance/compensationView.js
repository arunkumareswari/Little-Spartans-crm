// How a compensation booking reads on the Admin and Super Coach screens.
import { to12h } from '../programs/batchPageAdapter';
import { formatDay, istTime } from '../scheduling/sessionAdapter';

const STATUS = {
  BOOKED: { label: 'Booked', style: 'bg-blue-50 text-blue-700 border-blue-200' },
  ATTENDED: { label: 'Attended', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  MISSED: { label: 'Missed', style: 'bg-rose-50 text-rose-700 border-rose-200' },
  NOT_MARKED: { label: 'Not marked', style: 'bg-slate-100 text-slate-600 border-slate-200' },
  CLASS_CANCELLED: { label: 'Class cancelled', style: 'bg-amber-50 text-amber-800 border-amber-200' },
};

/** { label, style, canChange }: a booking can change until its class starts, or when that class will not happen. */
export function bookingStatus(b, now = new Date()) {
  if (b.status !== 'CONFIRMED') return { ...STATUS[b.status], canChange: false };
  if (!['SCHEDULED', 'COMPLETED'].includes(b.session.status)) return { ...STATUS.CLASS_CANCELLED, canChange: true };
  return new Date(b.session.startAt) > now ? { ...STATUS.BOOKED, canChange: true } : { ...STATUS.NOT_MARKED, canChange: false };
}
export const timeText = (s) => `${to12h(istTime(s.startAt))} - ${to12h(istTime(s.endAt))}`;
export const classTime = (s) => `${formatDay(s.sessionDate)}, ${timeText(s)}`;
export const coachText = (coaches) => coaches.join(', ') || 'Coach not assigned';
