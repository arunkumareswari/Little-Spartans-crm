// All classes of one plan on the kid profile: a short list on the left, every class marked on a calendar on the right.
import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { listEnrolmentClasses } from '../../services/kids';
import { to12h } from '../../features/programs/batchPageAdapter';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';

const STATUS = {
  SCHEDULED: { label: 'Class', cell: 'bg-[#FFE2CC] text-[#B93A05]', dot: 'bg-[#F4510B]' },
  PRESENT: { label: 'Present', cell: 'bg-emerald-600 text-white', dot: 'bg-emerald-600' },
  ABSENT: { label: 'Absent', cell: 'bg-rose-600 text-white', dot: 'bg-rose-600' },
  WAITING_APPROVAL: { label: 'Waiting approval', cell: 'bg-amber-200 text-amber-900', dot: 'bg-amber-400' },
  NOT_MARKED: { label: 'Not marked', cell: 'bg-slate-200 text-slate-700', dot: 'bg-slate-400' },
  HOLIDAY: { label: 'Holiday', cell: 'bg-white text-rose-600 ring-1 ring-inset ring-rose-300', dot: 'bg-white ring-1 ring-inset ring-rose-400' },
  CANCELLED: { label: 'Cancelled', cell: 'bg-white text-slate-500 line-through ring-1 ring-inset ring-slate-300', dot: 'bg-white ring-1 ring-inset ring-slate-400' },
  COMPENSATION: { label: 'Compensation', cell: 'bg-sky-600 text-white', dot: 'bg-sky-600' },
};
const SHORT_LIST = 3;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (n) => String(n).padStart(2, '0');
const utc = (ymd) => new Date(`${ymd}T00:00:00Z`);
const show = (ymd, options) => utc(ymd).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
const dayDate = (ymd) => show(ymd, { weekday: 'short', day: 'numeric', month: 'short' });
const shiftMonth = (ym, n) => {
  const d = utc(`${ym}-01`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};
const lineOf = (c) => [STATUS[c.status].label, `${to12h(c.startTime)} - ${to12h(c.endTime)}`, c.place, c.coaches.join(', ')].filter(Boolean).join(' · ');

function MonthCalendar({ classes, month, onMonth, today }) {
  const byDate = useMemo(() => {
    const map = new Map();
    classes.forEach((c) => map.set(c.date, [...(map.get(c.date) || []), c]));
    return map;
  }, [classes]);
  const first = classes[0].date.slice(0, 7);
  const last = classes[classes.length - 1].date.slice(0, 7);
  const blanks = (utc(`${month}-01`).getUTCDay() + 6) % 7;
  const days = utc(`${shiftMonth(month, 1)}-01`).getTime() - utc(`${month}-01`).getTime();
  const used = Object.keys(STATUS).filter((s) => classes.some((c) => c.status === s));
  const arrow = 'p-1 rounded-lg text-[#172B50] hover:bg-[#FFF4E8] cursor-pointer disabled:opacity-25 disabled:cursor-default';
  return (
    <div className="rounded-xl border border-[#172B5014] p-3">
      <div className="flex items-center justify-between mb-2">
        <button type="button" aria-label="Previous month" disabled={month <= first} onClick={() => onMonth(shiftMonth(month, -1))} className={arrow}><ChevronLeft className="w-4 h-4" /></button>
        <span className="text-xs font-extrabold text-[#172B50]">{show(`${month}-01`, { month: 'long', year: 'numeric' })}</span>
        <button type="button" aria-label="Next month" disabled={month >= last} onClick={() => onMonth(shiftMonth(month, 1))} className={arrow}><ChevronRight className="w-4 h-4" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((d) => <span key={d} className="text-[10px] font-bold text-[#172B50]/60">{d}</span>)}
        {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: Math.round(days / 86_400_000) }, (_, i) => {
          const date = `${month}-${pad(i + 1)}`;
          const here = byDate.get(date) || [];
          // A compensation class on the day of another class: the compensation shows, the tooltip has both.
          const main = here.find((c) => c.status === 'COMPENSATION') || here[0];
          const text = here.map(lineOf).join('; ');
          return (
            <span
              key={date}
              title={text || undefined}
              aria-label={main ? `${dayDate(date)}: ${text}` : undefined}
              className={`h-8 flex items-center justify-center rounded-lg text-[11px] ${main ? `font-extrabold ${STATUS[main.status].cell}` : 'text-[#172B50]/60'} ${date === today ? 'outline outline-2 outline-[#172B50]' : ''}`}
            >
              {i + 1}
            </span>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 mt-3">
        {used.map((s) => (
          <span key={s} className="flex items-center gap-1 text-[10px] font-semibold text-[#172B50]/75">
            <span className={`w-2.5 h-2.5 rounded-full ${STATUS[s].dot}`} />{STATUS[s].label}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function EnrolmentClasses({ enrolmentId, title, startOpen = true }) {
  const [open, setOpen] = useState(startOpen);
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState(''); // the month chosen with the arrows
  const query = useQuery({ queryKey: ['kids', 'classes', enrolmentId], queryFn: () => listEnrolmentClasses(enrolmentId), enabled: open });
  const classes = query.data || [];
  const today = todayLocalIso();
  const coming = classes.filter((c) => c.date >= today);
  const list = all || coming.length === 0 ? classes : coming.slice(0, SHORT_LIST);
  const month = picked || (coming[0] || classes[classes.length - 1])?.date.slice(0, 7);
  const total = classes.filter((c) => c.number !== null).length;
  const count = (status) => classes.filter((c) => c.status === status).length;
  const link = 'text-xs font-extrabold text-[#F4510B] hover:underline cursor-pointer';

  return (
    <div className="pt-3 border-t border-[#172B5012]">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-[#172B50]/70">Classes · {title}</h4>
        {!startOpen && <button type="button" onClick={() => setOpen(!open)} className={link}>{open ? 'Hide classes' : 'View classes'}</button>}
      </div>
      {open && query.isLoading && <p className="py-3 text-xs text-[#172B50]/60">Loading classes...</p>}
      {open && query.error && <p className="py-3 text-xs font-bold text-rose-700">{query.error.message}</p>}
      {open && query.data && classes.length === 0 && <p className="py-3 text-xs text-[#172B50]/60">No classes in this plan.</p>}
      {open && classes.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-5 items-start">
          <div>
            <p className="text-xs font-semibold text-[#172B50]/75 mb-1">
              {[`${total} classes`, `${count('PRESENT')} present`, `${count('ABSENT')} absent`, count('HOLIDAY') > 0 && `${count('HOLIDAY')} holiday${count('HOLIDAY') > 1 ? 's' : ''}`].filter(Boolean).join(' · ')}
            </p>
            <div className={all ? 'max-h-72 overflow-y-auto pr-1' : ''}>
              <table className="w-full text-left text-xs">
                <tbody className="divide-y divide-[#172B500C]">
                  {list.map((c) => (
                    <tr key={`${c.date}-${c.startTime}-${c.status}`}>
                      <td className="py-2 pr-2 w-7 text-[#172B50]/55">{c.number ?? ''}</td>
                      <td className="py-2 pr-3 font-bold text-[#172B50] whitespace-nowrap">{dayDate(c.date)}</td>
                      <td className="py-2 pr-3 text-[#172B50]/80 whitespace-nowrap">{to12h(c.startTime)} - {to12h(c.endTime)}</td>
                      <td className="py-2 pr-3 text-[#172B50]/80">{c.place && <span className="block">{c.place}</span>}{c.coaches.length ? c.coaches.join(', ') : c.sessionId ? 'Coach not assigned' : ''}</td>
                      <td className="py-2 text-right whitespace-nowrap">
                        {c.status !== 'SCHEDULED' && <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${STATUS[c.status].cell}`}>{STATUS[c.status].label}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {coming.length > 0 && classes.length > SHORT_LIST && (
              <button type="button" onClick={() => setAll(!all)} className={`${link} mt-2`}>{all ? 'Show fewer' : 'View all classes'}</button>
            )}
          </div>
          <MonthCalendar classes={classes} month={month} onMonth={setPicked} today={today} />
        </div>
      )}
    </div>
  );
}
