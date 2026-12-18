// Demo date and time. The choices are the real upcoming classes of the centre's batches for the program: the date
// is picked on a calendar where only class days can be clicked, the time from that day's classes.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { listDemoOpenings } from '../../services/demos';

const selectClass =
  'w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none';
const inputClass = 'w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]';

const dateLabel = (ymd) =>
  new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const pad = (n) => String(n).padStart(2, '0');
const ymdOf = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** A month calendar in a popup under the date field; only `enabled` days can be picked. */
function ClassDayCalendar({ anchorRef, value, enabled, onPick, onClose }) {
  const first = value || [...enabled][0];
  const [view, setView] = useState(() => ({ y: Number(first.slice(0, 4)), m: Number(first.slice(5, 7)) - 1 }));
  const [pos, setPos] = useState(null);
  const boxRef = useRef(null);
  const months = [...enabled].map((d) => d.slice(0, 7)).sort();
  const key = `${view.y}-${pad(view.m + 1)}`;

  useLayoutEffect(() => {
    const r = anchorRef.current?.getBoundingClientRect();
    if (!r) return;
    const height = 330;
    const top = r.bottom + 6 + height > window.innerHeight ? Math.max(8, r.top - 6 - height) : r.bottom + 6;
    setPos({ top, left: Math.min(r.left, window.innerWidth - 296) });
  }, [anchorRef]);

  useEffect(() => {
    const away = (e) => {
      if (!boxRef.current?.contains(e.target) && !anchorRef.current?.contains(e.target)) onClose();
    };
    const esc = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('resize', onClose);
    };
  }, [anchorRef, onClose]);

  const days = new Date(view.y, view.m + 1, 0).getDate();
  const lead = (new Date(view.y, view.m, 1).getDay() + 6) % 7; // Monday first
  const move = (step) => setView(({ y, m }) => ({ y: m + step < 0 ? y - 1 : m + step > 11 ? y + 1 : y, m: (m + step + 12) % 12 }));
  const title = new Date(view.y, view.m, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  return createPortal(
    <div
      ref={boxRef}
      role="dialog"
      aria-label="Pick a demo date"
      style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, zIndex: 70 }}
      className="w-[288px] bg-white rounded-2xl border border-[#172B501A] shadow-2xl p-3"
    >
      <div className="flex items-center justify-between mb-2">
        <button type="button" aria-label="Previous month" disabled={key <= months[0]} onClick={() => move(-1)} className="p-1.5 rounded-lg hover:bg-[#FFF4E8] disabled:opacity-30 cursor-pointer">
          <ChevronLeft className="w-4 h-4 text-[#172B50]" />
        </button>
        <span className="text-xs font-extrabold text-[#172B50]">{title}</span>
        <button type="button" aria-label="Next month" disabled={key >= months[months.length - 1]} onClick={() => move(1)} className="p-1.5 rounded-lg hover:bg-[#FFF4E8] disabled:opacity-30 cursor-pointer">
          <ChevronRight className="w-4 h-4 text-[#172B50]" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEK.map((w) => (
          <span key={w} className="text-[10px] font-bold uppercase text-[#172B5080] py-1">{w}</span>
        ))}
        {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const ymd = ymdOf(view.y, view.m, i + 1);
          const open = enabled.has(ymd);
          const picked = ymd === value;
          return (
            <button
              key={ymd}
              type="button"
              disabled={!open}
              aria-label={dateLabel(ymd)}
              aria-pressed={picked}
              onClick={() => onPick(ymd)}
              className={`h-8 rounded-lg text-xs font-bold transition-colors ${
                picked
                  ? 'bg-[#F4510B] text-white'
                  : open
                  ? 'bg-[#FFF4E8] text-[#F4510B] hover:bg-orange-100 cursor-pointer'
                  : 'text-[#172B5040] cursor-not-allowed'
              }`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-[#172B5099]">
        <span className="inline-block w-2.5 h-2.5 rounded bg-[#FFF4E8] border border-[#F5D5B8]" /> Days with a class
      </p>
    </div>,
    document.body,
  );
}

export const clockLabel = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

/**
 * `date` / `time` are the chosen values ('' when none); `onChange({ demoDate, demoTime })` reports a change.
 * With `allowManual`, a centre-program with no upcoming class falls back to free date and time inputs.
 */
export default function DemoSlotPicker({ centerId, programId, date, time, onChange, allowManual = false, required = false }) {
  const ready = Boolean(centerId && programId);
  const { data: openings = [], isLoading, isError } = useQuery({
    queryKey: ['demo-openings', centerId, programId],
    queryFn: () => listDemoOpenings(centerId, programId),
    enabled: ready,
    staleTime: 30_000,
  });

  const dates = useMemo(() => new Set(openings.map((o) => o.date)), [openings]);
  const times = useMemo(() => openings.filter((o) => o.date === date), [openings, date]);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const dateButtonRef = useRef(null);

  if (!ready) {
    return <p className="text-[11px] text-[#172B5099]">Pick an academy location and a sports program to see the available demo classes.</p>;
  }
  if (isLoading) return <p className="text-[11px] text-[#172B5099]">Loading demo classes...</p>;
  if (isError) return <p className="text-[11px] text-red-600">Could not load the demo classes. Please try again.</p>;

  if (openings.length === 0) {
    if (allowManual) {
      return (
        <div className="space-y-1.5">
          <p className="text-[11px] text-[#172B5099]">No upcoming class for this program here, so enter a date and time yourself.</p>
          <div className="grid grid-cols-2 gap-3">
            <input type="date" required={required} value={date || ''} onChange={(e) => onChange({ demoDate: e.target.value, demoTime: time })} className={inputClass} />
            <input type="time" required={required} value={time || ''} onChange={(e) => onChange({ demoDate: date, demoTime: e.target.value })} className={inputClass} />
          </div>
        </div>
      );
    }
    return (
      <p className="text-[11px] text-[#172B5099]">
        No upcoming class for this program at this location yet. Create a batch under Programs &amp; Classes, then pick a demo time here.
      </p>
    );
  }

  const pickDate = (next) => {
    const slots = openings.filter((o) => o.date === next);
    // One class that day: pick its time for them. More than one: they choose.
    onChange({ demoDate: next, demoTime: slots.length === 1 ? slots[0].startTime : '' });
    setCalendarOpen(false);
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
      <div>
        <label className="text-xs font-bold text-[#172B50] block mb-1">Demo Date{required ? ' *' : ''}</label>
        <button
          ref={dateButtonRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={calendarOpen}
          onClick={() => setCalendarOpen((o) => !o)}
          className={`${selectClass} flex items-center justify-between gap-2 text-left cursor-pointer ${date ? 'font-semibold' : 'text-[#172B5080]'}`}
        >
          <span>{date ? dateLabel(date) : 'Select date'}</span>
          <CalendarDays className="w-4 h-4 text-[#F4510B] shrink-0" />
        </button>
        {/* Keeps the browser's "required" check on the date. */}
        <input tabIndex={-1} aria-hidden="true" required={required} value={date || ''} onChange={() => {}} className="sr-only" />
        {calendarOpen && (
          <ClassDayCalendar anchorRef={dateButtonRef} value={date} enabled={dates} onPick={pickDate} onClose={() => setCalendarOpen(false)} />
        )}
      </div>
      <div>
        <label className="text-xs font-bold text-[#172B50] block mb-1">Demo Time{required ? ' *' : ''}</label>
        {!date ? (
          <p className={`${selectClass} text-[#172B5080] opacity-60`}>Pick a date first</p>
        ) : (
          <div role="radiogroup" aria-label="Demo time" className="flex flex-wrap gap-2">
            {times.map((o) => {
              const picked = time === o.startTime;
              return (
                <button
                  key={`${o.batchId}-${o.startTime}`}
                  type="button"
                  role="radio"
                  aria-checked={picked}
                  onClick={() => onChange({ demoDate: date, demoTime: o.startTime })}
                  title={o.batchName}
                  className={`px-3 py-1.5 rounded-xl border text-left cursor-pointer transition-colors ${
                    picked ? 'bg-[#F4510B] border-[#F4510B] text-white' : 'bg-white border-[#172B5025] text-[#172B50] hover:border-[#F4510B]'
                  }`}
                >
                  <span className="block text-xs font-bold">{clockLabel(o.startTime)} - {clockLabel(o.endTime)}</span>
                  <span className={`block text-[10.5px] ${picked ? 'text-white/85' : 'text-[#172B5099]'}`}>
                    {o.seatsLeft} {o.seatsLeft === 1 ? 'seat' : 'seats'} left · {o.batchName}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <input tabIndex={-1} aria-hidden="true" required={required} value={time || ''} onChange={() => {}} className="sr-only" />
      </div>
    </div>
  );
}
