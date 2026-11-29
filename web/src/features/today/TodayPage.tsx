import { CalendarDays, CalendarOff, CloudRain } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { Spinner } from '../../components/ui/Spinner';
import { EmptyState, ErrorState } from '../../components/ui/States';
import { addDays, formatDateLong, formatDateShort, formatTimeRange, todayIst } from '../../lib/dates';
import { useCurrentUser } from '../auth/api';
import { REASON_LABEL, useHolidays } from '../holidays/api';
import { useSessions } from '../sessions/api';
import { statusInfo } from '../sessions/sessionStatus';

const UPCOMING_DAYS = 30;
const MAX_HOLIDAYS_SHOWN = 5;

/** Time-of-day greeting in IST, from an instant. */
export function greetingFor(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }).format(now));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

/**
 * Admin → Today. Only real data that exists today: this day's classes and the next holidays.
 * Enquiry, demo and enrolment cards are added by the modules that produce that data.
 */
export default function TodayPage() {
  const today = todayIst();
  const { data: user } = useCurrentUser();
  const sessions = useSessions({ from: today, to: today });
  const holidays = useHolidays({ from: today, to: addDays(today, UPCOMING_DAYS) });
  const firstName = user?.fullName.split(' ')[0] ?? '';
  const upcoming = (holidays.data?.items ?? []).slice(0, MAX_HOLIDAYS_SHOWN);

  return (
    <>
      <PageHeader title={`${greetingFor(new Date())}${firstName ? `, ${firstName}` : ''}`} description={formatDateLong(today)} />

      <div className="grid gap-6 xl:grid-cols-3">
        <section aria-labelledby="today-classes" className="xl:col-span-2">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="today-classes" className="text-xl font-bold">Today’s classes</h2>
            <Link to="/admin/classes/calendar" className="font-medium text-brand-600 underline-offset-2 hover:underline">Open calendar</Link>
          </div>
          {sessions.isLoading && <Spinner />}
          {sessions.isError && <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} />}
          {sessions.data && sessions.data.items.length === 0 && <EmptyState title="No classes today">Sessions appear here once a batch is created.</EmptyState>}
          {sessions.data && sessions.data.items.length > 0 && (
            <ul className="space-y-3">
              {sessions.data.items.map((s) => {
                const info = statusInfo(s);
                const Icon = info.icon;
                return (
                  <li key={s.id}>
                    <Card className={`flex flex-wrap items-center justify-between gap-3 ${info.strike ? 'bg-slate-50' : ''}`}>
                      <div className="min-w-0">
                        <p className={`flex items-center gap-2 text-lg font-bold text-navy-900 ${info.strike ? 'line-through' : ''}`}>
                          <CalendarDays className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
                          {formatTimeRange(s.startAt, s.endAt)}
                        </p>
                        <p className="text-slate-800">{s.program.name}</p>
                        <p className="text-sm text-slate-600">{s.center.name} · {s.batch.name}</p>
                      </div>
                      {Icon && (
                        <span className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-semibold ${info.surface}`}>
                          <Icon className="h-4 w-4" aria-hidden="true" /> {info.label}
                        </span>
                      )}
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="today-holidays">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="today-holidays" className="text-xl font-bold">Upcoming holidays</h2>
            <Link to="/admin/classes/holidays" className="font-medium text-brand-600 underline-offset-2 hover:underline">Manage</Link>
          </div>
          {holidays.isLoading && <Spinner />}
          {holidays.isError && <ErrorState error={holidays.error} onRetry={() => void holidays.refetch()} />}
          {holidays.data && upcoming.length === 0 && <EmptyState title={`None in the next ${UPCOMING_DAYS} days`} />}
          {upcoming.length > 0 && (
            <ul className="space-y-3">
              {upcoming.map((h) => {
                const Icon = h.reason === 'RAIN' ? CloudRain : CalendarOff;
                return (
                  <li key={h.id}>
                    <Card>
                      <p className="flex items-center gap-2 font-bold text-navy-900">
                        <Icon className="h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                        {h.dateFrom === h.dateTo ? formatDateShort(h.dateFrom) : `${formatDateShort(h.dateFrom)} to ${formatDateShort(h.dateTo)}`}
                      </p>
                      <p className="text-sm text-slate-700">
                        {REASON_LABEL[h.reason]} · {h.scope === 'GLOBAL' ? 'All centres' : (h.center?.name ?? h.batch?.name ?? '')}
                        {h.note ? ` · ${h.note}` : ''}
                      </p>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
