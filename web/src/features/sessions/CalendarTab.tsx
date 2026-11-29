import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { SelectField } from '../../components/ui/SelectField';
import { Spinner } from '../../components/ui/Spinner';
import { ErrorState } from '../../components/ui/States';
import { addDays, formatDateShort, formatWeekRange, groupByDate, mondayOf, todayIst, weekDates } from '../../lib/dates';
import { hasPermission, useCurrentUser } from '../auth/api';
import { useCenters } from '../centers/api';
import { useSessions } from './api';
import { SessionChip } from './SessionChip';
import { SessionDialog } from './SessionDialog';

/** Admin → Classes → Calendar: one week at a time. The week and centre live in the URL (?week=…&centre=…). */
export function CalendarTab() {
  const [params, setParams] = useSearchParams();
  const today = todayIst();
  const week = mondayOf(params.get('week') ?? today);
  const centerId = params.get('centre') ?? '';
  const [openId, setOpenId] = useState<string | null>(null);
  const { data: user } = useCurrentUser();
  const centers = useCenters({});
  const sessions = useSessions({ from: week, to: addDays(week, 6) }, centerId ? { centerId } : {});

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  const go = (monday: string) => update({ week: monday === mondayOf(today) ? null : monday });

  const byDate = groupByDate(sessions.data?.items ?? []);
  // Seven columns need ~170px each, so they appear only from 2xl. Below that the days stack (two columns from sm)
  // and times and names stay on one line.

  return (
    <section aria-labelledby="calendar-heading">
      <h2 id="calendar-heading" className="sr-only">Calendar</h2>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-2">
          <Button variant="secondary" aria-label="Previous week" onClick={() => go(addDays(week, -7))}><ChevronLeft className="h-5 w-5" aria-hidden="true" /></Button>
          <Button variant="secondary" onClick={() => go(mondayOf(today))} disabled={week === mondayOf(today)}>Today</Button>
          <Button variant="secondary" aria-label="Next week" onClick={() => go(addDays(week, 7))}><ChevronRight className="h-5 w-5" aria-hidden="true" /></Button>
          <p aria-live="polite" className="ml-2 text-lg font-bold text-navy-900">{formatWeekRange(week)}</p>
        </div>
        <div className="sm:w-56">
          <SelectField label="Centre" name="centre" value={centerId} onChange={(e) => update({ centre: e.target.value || null })}>
            <option value="">All centres</option>
            {centers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
        </div>
      </div>

      {sessions.isError && <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} />}
      {sessions.isLoading && <Spinner />}

      {sessions.data && (
        <ol className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-7">
          {weekDates(week).map((date) => {
            const items = byDate.get(date) ?? [];
            const isToday = date === today;
            return (
              <li key={date} className={`rounded-2xl border p-3 ${isToday ? 'border-brand-600 bg-brand-50' : 'border-slate-200 bg-white'}`}>
                <h3 className="mb-2 flex items-center justify-between gap-2 text-sm font-bold text-navy-900">
                  <span>{formatDateShort(date)}</span>
                  {isToday && <span className="rounded-full bg-brand-600 px-2 py-0.5 text-xs font-semibold text-white">Today</span>}
                </h3>
                {items.length === 0 ? (
                  <p className="text-sm text-slate-600">No sessions</p>
                ) : (
                  <ul className="space-y-2">
                    {items.map((s) => <li key={s.id}><SessionChip session={s} onOpen={() => setOpenId(s.id)} /></li>)}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <SessionDialog sessionId={openId} canChange={hasPermission(user, 'session:event')} onClose={() => setOpenId(null)} />
    </section>
  );
}
