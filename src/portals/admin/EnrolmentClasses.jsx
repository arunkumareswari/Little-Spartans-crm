// All classes of one plan on the kid profile: the next few on the left, every class marked on a calendar on the right.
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
  NOT_MARKED: { label: 'Not marked', cell: 'bg-slate-200 text-slate-700', dot: 'bg-slate-400' },
  HOLIDAY: { label: 'Holiday', cell: 'bg-white text-rose-600 ring-1 ring-inset ring-rose-300', dot: 'bg-white ring-1 ring-inset ring-rose-400' },
  CANCELLED: { label: 'Cancelled', cell: 'bg-white text-slate-500 line-through ring-1 ring-inset ring-slate-300', dot: 'bg-white ring-1 ring-inset ring-slate-400' },
  COMPENSATION: { label: 'Compensation', cell: 'bg-sky-600 text-white', dot: 'bg-sky-600' },
};
const NEXT_CLASSES = 3;
const STILL_TO_COME = ['SCHEDULED', 'COMPENSATION'];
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

/** `past`: a plan that is over. It loads when opened and lists all its classes, as none is coming. */
export default function EnrolmentClasses({ enrolmentId, past = false }) {
  const [open, setOpen] = useState(!past);
  const [picked, setPicked] = useState(''); // the month chosen with the arrows
  const query = useQuery({ queryKey: ['kids', 'classes', enrolmentId], queryFn: () => listEnrolmentClasses(enrolmentId), enabled: open });
  const classes = query.data || [];
  const today = todayLocalIso();
  const coming = classes.filter((c) => c.date >= today && STILL_TO_COME.includes(c.status));
  const list = past ? classes : coming.slice(0, NEXT_CLASSES);
  const month = picked || (coming[0] || classes[classes.length - 1])?.date.slice(0, 7);
  const total = classes.filter((c) => c.number !== null).length;
  const count = (status) => classes.filter((c) => c.status === status).length;
  const link = 'text-[13px] font-extrabold text-[#F4510B] hover:underline cursor-pointer';

  return (
    <div className="pt-5 border-t border-[#172B5012]">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h3 className="text-sm font-extrabold text-[#172B50]">{past ? 'Classes' : 'Next Classes'}</h3>
          {classes.length > 0 && (
            <p className="text-[13px] text-[#172B50]/65">
              {[`${total} classes`, `${count('PRESENT')} present`, `${count('ABSENT')} absent`, count('HOLIDAY') > 0 && `${count('HOLIDAY')} holiday${count('HOLIDAY') > 1 ? 's' : ''}`].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        {past && <button type="button" onClick={() => setOpen(!open)} className={link}>{open ? 'Hide classes' : 'View classes'}</button>}
      </div>
      {open && query.isLoading && <p className="py-3 text-xs text-[#172B50]/60">Loading classes...</p>}
      {open && query.error && <p className="py-3 text-xs font-bold text-rose-700">{query.error.message}</p>}
      {open && query.data && classes.length === 0 && <p className="py-3 text-xs text-[#172B50]/60">No classes in this plan.</p>}
      {open && classes.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-5 items-start">
          <ul className={`space-y-2.5 ${past ? 'max-h-[340px] overflow-y-auto pr-1' : ''}`}>
            {list.length === 0 && <li className="text-[13px] text-[#172B50]/65">No more classes in this plan.</li>}
            {list.map((c) => (
              <li key={`${c.date}-${c.startTime}-${c.status}`} className="flex items-center gap-4 rounded-xl border border-[#172B5010] px-3 py-2.5">
                <span className="w-12 shrink-0 rounded-lg bg-[#FFF4E8] text-center py-1.5">
                  <span className="block text-base leading-none font-extrabold text-[#F4510B]">{show(c.date, { day: 'numeric' })}</span>
                  <span className="block text-[11px] font-bold text-[#172B50]/70 mt-1">{show(c.date, { month: 'short' })}</span>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-bold text-[#172B50]">{show(c.date, { weekday: 'long' })}<span className="font-medium text-[#172B50]/75"> · {to12h(c.startTime)} - {to12h(c.endTime)}</span></p>
                  <p className="text-xs text-[#172B50]/65 mt-0.5">{[c.place, c.coaches.length ? c.coaches.join(', ') : c.sessionId ? 'Coach not assigned' : ''].filter(Boolean).join(' · ')}</p>
                </div>
                {c.status !== 'SCHEDULED' ? (
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${STATUS[c.status].cell}`}>{STATUS[c.status].label}</span>
                ) : (
                  c.number !== null && <span className="text-xs font-semibold text-[#172B50]/60 whitespace-nowrap">Class {c.number}</span>
                )}
              </li>
            ))}
          </ul>
          <MonthCalendar classes={classes} month={month} onMonth={setPicked} today={today} />
        </div>
      )}
    </div>
  );
}
