import { AlertTriangle, CalendarClock, HeartPulse, RefreshCcw, type LucideIcon } from 'lucide-react';
import type { KidFlag } from './api';
import { FLAG_LABEL } from './format';

/** Colour is never the only signal: every flag has an icon and a word (BR-11, BR-12). */
const STYLE: Record<KidFlag, { icon: LucideIcon; surface: string }> = {
  specialNeeds: { icon: HeartPulse, surface: 'border-violet-300 bg-violet-50 text-violet-950' },
  outsideAgeBand: { icon: AlertTriangle, surface: 'border-amber-300 bg-amber-50 text-amber-950' },
  reEnrolled: { icon: RefreshCcw, surface: 'border-emerald-300 bg-emerald-50 text-emerald-950' },
  endingSoon: { icon: CalendarClock, surface: 'border-red-300 bg-red-50 text-red-950' },
};

export function KidFlags({ flags, termNo }: { flags: KidFlag[]; termNo?: number | undefined }) {
  if (flags.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Flags">
      {flags.map((flag) => {
        const { icon: Icon, surface } = STYLE[flag];
        const label = flag === 'reEnrolled' && termNo ? `Term ${termNo}` : FLAG_LABEL[flag];
        return (
          <li key={flag} className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${surface}`}>
            <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
          </li>
        );
      })}
    </ul>
  );
}
