import { Ban, CalendarClock, CalendarOff, CheckCircle2, MoveRight, type LucideIcon } from 'lucide-react';
import { REASON_LABEL } from '../holidays/api';
import type { ClassSession } from './api';

export interface StatusInfo {
  /** Always shown as text, so status never depends on colour alone. */
  label: string;
  icon: LucideIcon | null;
  /** Tailwind classes for the chip surface. */
  surface: string;
  strike: boolean;
}

/** How a session is presented in the calendar. Plain scheduled sessions need no tag. */
export function statusInfo(session: Pick<ClassSession, 'status' | 'origin' | 'holiday' | 'rescheduledTo'>): StatusInfo {
  switch (session.status) {
    case 'HOLIDAY':
      return { label: session.holiday ? `Holiday · ${REASON_LABEL[session.holiday.reason]}` : 'Holiday', icon: CalendarOff, surface: 'border-amber-300 bg-amber-50 text-amber-950', strike: false };
    case 'CANCELLED':
      return { label: 'Cancelled', icon: Ban, surface: 'border-slate-300 bg-slate-100 text-slate-700', strike: true };
    case 'RESCHEDULED':
      return { label: 'Moved', icon: MoveRight, surface: 'border-slate-300 bg-slate-100 text-slate-700', strike: true };
    case 'COMPLETED':
      return { label: 'Completed', icon: CheckCircle2, surface: 'border-emerald-300 bg-emerald-50 text-emerald-950', strike: false };
    case 'SCHEDULED':
      return session.origin === 'RESCHEDULE'
        ? { label: 'Moved session', icon: CalendarClock, surface: 'border-brand-600 bg-white text-navy-900', strike: false }
        : { label: '', icon: null, surface: 'border-slate-300 bg-white text-navy-900', strike: false };
  }
}
