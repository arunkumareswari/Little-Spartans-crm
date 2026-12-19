// Demo date and time. Classes run every day, so the parent may pick any day ahead and any time: the date on a
// calendar, the time from half-hour slots. If the academy cannot take that slot, staff reschedule the demo.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from 'lucide-react';

const fieldClass =
  'w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none';

const dateLabel = (ymd) =>
  new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const pad = (n) => String(n).padStart(2, '0');
const ymdOf = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** A popup under (or above) a field, closed by a click outside, Escape or a resize. */
function Popup({ anchorRef, label, width, height, onClose, children, padding = 'p-3' }) {
  const [pos, setPos] = useState(null);
  const boxRef = useRef(null);

  useLayoutEffect(() => {
    const r = anchorRef.current?.getBoundingClientRect();
    if (!r) return;
    const top = r.bottom + 6 + height > window.innerHeight ? Math.max(8, r.top - 6 - height) : r.bottom + 6;
    setPos({ top, left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)) });
  }, [anchorRef, width, height]);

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

  return createPortal(
    <div
      ref={boxRef}
      role="dialog"
      aria-label={label}
      style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, zIndex: 70, width }}
      className={`bg-white rounded-2xl border border-[#172B501A] shadow-2xl ${padding}`}
    >
      {children}
    </div>,
    document.body,
  );
}

/** A month calendar in a popup under the date field; days from `firstDay` to `lastDay` can be picked. */
function DayCalendar({ anchorRef, value, firstDay, lastDay, onPick, onClose }) {
  const first = value || firstDay;
  const [view, setView] = useState(() => ({ y: Number(first.slice(0, 4)), m: Number(first.slice(5, 7)) - 1 }));
  const key = `${view.y}-${pad(view.m + 1)}`;

  const days = new Date(view.y, view.m + 1, 0).getDate();
  const lead = (new Date(view.y, view.m, 1).getDay() + 6) % 7; // Monday first
  const move = (step) => setView(({ y, m }) => ({ y: m + step < 0 ? y - 1 : m + step > 11 ? y + 1 : y, m: (m + step + 12) % 12 }));
  const title = new Date(view.y, view.m, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  return (
    <Popup anchorRef={anchorRef} label="Pick a demo date" width={224} height={240} padding="p-2.5" onClose={onClose}>
      <div className="flex items-center justify-between mb-1.5">
        <button type="button" aria-label="Previous month" disabled={key <= firstDay.slice(0, 7)} onClick={() => move(-1)} className="p-1 rounded-md hover:bg-[#FFF4E8] disabled:opacity-30 cursor-pointer">
          <ChevronLeft className="w-3.5 h-3.5 text-[#172B50]" />
        </button>
        <span className="text-[11px] font-extrabold text-[#172B50]">{title}</span>
        <button type="button" aria-label="Next month" disabled={key >= lastDay.slice(0, 7)} onClick={() => move(1)} className="p-1 rounded-md hover:bg-[#FFF4E8] disabled:opacity-30 cursor-pointer">
          <ChevronRight className="w-3.5 h-3.5 text-[#172B50]" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {WEEK.map((w) => (
          <span key={w} className="text-[9px] font-bold uppercase text-[#172B5080] py-0.5">{w}</span>
        ))}
        {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const ymd = ymdOf(view.y, view.m, i + 1);
          const open = ymd >= firstDay && ymd <= lastDay;
          const picked = ymd === value;
          return (
            <button
              key={ymd}
              type="button"
              disabled={!open}
              aria-label={dateLabel(ymd)}
              aria-pressed={picked}
              onClick={() => onPick(ymd)}
              className={`h-6 rounded-md text-[11px] font-bold transition-colors ${
                picked
                  ? 'bg-[#F4510B] text-white'
                  : open
                  ? 'text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] cursor-pointer'
                  : 'text-[#172B5040] cursor-not-allowed'
              }`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </Popup>
  );
}

export const clockLabel = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

const BOOK_AHEAD_DAYS = 90;
const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];
/** "17:30" -> { hour: 5, minute: '30', pm: true } */
const partsOf = (hhmm) => {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return { hour: h % 12 || 12, minute: pad(m), pm: h >= 12 };
};
const hhmmOf = ({ hour, minute, pm }) => `${pad((hour % 12) + (pm ? 12 : 0))}:${minute}`;

/** Hours, minutes and AM/PM as three columns to click. */
function TimeColumns({ value, onPick, onDone }) {
  const parts = partsOf(value) || { hour: 5, minute: '00', pm: true };
  const set = (change) => onPick(hhmmOf({ ...parts, ...change }));
  const cell = (on) =>
    `w-full py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${on ? 'bg-[#F4510B] text-white' : 'text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B]'}`;
  const column = (title, items, isOn, pick) => (
    <div className="flex-1 min-w-0">
      <p className="text-[9px] font-bold uppercase text-[#172B5080] text-center mb-0.5 h-3">{title}</p>
      <div className="max-h-28 overflow-y-auto space-y-0.5 pr-0.5 [scrollbar-width:thin]">
        {items.map((item) => (
          <button key={item} type="button" aria-pressed={isOn(item)} onClick={() => pick(item)} className={cell(isOn(item))}>
            {item}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div>
      <div className="flex gap-1.5">
        {column('Hour', HOURS, (h) => value && parts.hour === h, (h) => set({ hour: h }))}
        {column('Min', MINUTES, (m) => value && parts.minute === m, (m) => set({ minute: m }))}
        {column('', ['AM', 'PM'], (x) => value && parts.pm === (x === 'PM'), (x) => set({ pm: x === 'PM' }))}
      </div>
      <button type="button" onClick={onDone} className="mt-2 w-full py-1 rounded-lg bg-[#F4510B] text-white text-[11px] font-extrabold cursor-pointer hover:bg-orange-600">
        Done
      </button>
    </div>
  );
}
const istNow = () => new Date(Date.now() + 330 * 60_000).toISOString(); // "yyyy-mm-ddThh:mm..." in IST
const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * `date` / `time` are the chosen values ('' when none); `onChange({ demoDate, demoTime })` reports a change.
 * Any day from today and any half-hour slot can be chosen; on today only the slots still ahead.
 */
export default function DemoSlotPicker({ date, time, onChange, required = false }) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const dateButtonRef = useRef(null);
  const timeButtonRef = useRef(null);
  const now = istNow();
  const today = now.slice(0, 10);
  const lastDay = addDays(today, BOOK_AHEAD_DAYS);
  const timePassed = Boolean(date === today && time && time <= now.slice(11, 16));

  const pickDate = (next) => {
    // A time already chosen stays if it is still possible on the new day.
    const keep = time && (next !== today || time > now.slice(11, 16));
    onChange({ demoDate: next, demoTime: keep ? time : '' });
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
          className={`${fieldClass} flex items-center justify-between gap-2 text-left cursor-pointer ${date ? 'font-semibold' : 'text-[#172B5080]'}`}
        >
          <span>{date ? dateLabel(date) : 'Select date'}</span>
          <CalendarDays className="w-4 h-4 text-[#F4510B] shrink-0" />
        </button>
        {/* Keeps the browser's "required" check on the date. */}
        <input tabIndex={-1} aria-hidden="true" required={required} value={date || ''} onChange={() => {}} className="sr-only" />
        {calendarOpen && (
          <DayCalendar anchorRef={dateButtonRef} value={date} firstDay={today} lastDay={lastDay} onPick={pickDate} onClose={() => setCalendarOpen(false)} />
        )}
      </div>
      <div>
        <label className="text-xs font-bold text-[#172B50] block mb-1">Demo Time{required ? ' *' : ''}</label>
        <button
          ref={timeButtonRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={timeOpen}
          onClick={() => setTimeOpen((o) => !o)}
          className={`${fieldClass} flex items-center justify-between gap-2 text-left cursor-pointer ${time ? 'font-semibold' : 'text-[#172B5080]'}`}
        >
          <span>{time ? clockLabel(time) : 'Select time'}</span>
          <Clock className="w-4 h-4 text-[#F4510B] shrink-0" />
        </button>
        {timeOpen && (
          <Popup anchorRef={timeButtonRef} label="Pick a demo time" width={176} height={190} padding="p-2" onClose={() => setTimeOpen(false)}>
            <TimeColumns value={time} onPick={(t) => onChange({ demoDate: date || '', demoTime: t })} onDone={() => setTimeOpen(false)} />
          </Popup>
        )}
        <input tabIndex={-1} aria-hidden="true" required={required} value={time || ''} onChange={() => {}} className="sr-only" />
        {timePassed && <p className="mt-1 text-[11px] font-semibold text-red-600">This time has passed today. Pick a later time.</p>}
      </div>
    </div>
  );
}
