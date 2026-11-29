import { formatTimeRange } from '../../lib/dates';
import type { ClassSession } from './api';
import { statusInfo } from './sessionStatus';

/** One session in the calendar. A button: opens the details dialog. */
export function SessionChip({ session, onOpen }: { session: ClassSession; onOpen: () => void }) {
  const info = statusInfo(session);
  const Icon = info.icon;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`block min-h-tap w-full rounded-xl border p-3 text-left transition-shadow duration-150 hover:shadow-md ${info.surface}`}
    >
      <span className={`block whitespace-nowrap font-semibold ${info.strike ? 'line-through' : ''}`}>{formatTimeRange(session.startAt, session.endAt)}</span>
      <span className="block break-words text-sm">{session.program.name}</span>
      <span className="block text-xs opacity-80">{session.center.name}</span>
      {Icon && (
        <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold">
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          {info.label}
        </span>
      )}
    </button>
  );
}
