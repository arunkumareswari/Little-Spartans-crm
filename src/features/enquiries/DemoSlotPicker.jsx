// Demo date and time. Classes run every day, so the parent may pick any day ahead and any time: the date on a
// calendar, the time from half-hour slots. If the academy cannot take that slot, staff reschedule the demo.
import React, { useRef, useState } from 'react';
import { CalendarDays, Clock } from 'lucide-react';
import { DayCalendar, Popup, TimeColumns, clockLabel, dateLabel } from '../../components/common/DateTimeInputs';

export { clockLabel };

const fieldClass =
  'w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none';

const BOOK_AHEAD_DAYS = 90;
const istNow = () => new Date(Date.now() + 330 * 60_000).toISOString(); // "yyyy-mm-ddThh:mm..." in IST
const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * `date` / `time` are the chosen values ('' when none); `onChange({ demoDate, demoTime })` reports a change.
 * Any day from today and any half-hour slot can be chosen; on today only the slots still ahead.
 */
export default function DemoSlotPicker({ date, time, onChange, required = false, disabled = false }) {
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
          disabled={disabled}
          onClick={() => setCalendarOpen((o) => !o)}
          className={`${fieldClass} flex items-center justify-between gap-2 text-left cursor-pointer disabled:cursor-not-allowed disabled:bg-[#172B5008] ${date ? 'font-semibold' : 'text-[#172B5080]'}`}
        >
          <span>{date ? dateLabel(date) : 'Select date'}</span>
          <CalendarDays className="w-4 h-4 text-[#F4510B] shrink-0" />
        </button>
        {/* Keeps the browser's "required" check on the date. */}
        <input tabIndex={-1} aria-hidden="true" required={required} value={date || ''} onChange={() => {}} className="sr-only" />
        {calendarOpen && !disabled && (
          <DayCalendar anchorRef={dateButtonRef} label="Pick a demo date" value={date} firstDay={today} lastDay={lastDay} onPick={pickDate} onClose={() => setCalendarOpen(false)} />
        )}
      </div>
      <div>
        <label className="text-xs font-bold text-[#172B50] block mb-1">Demo Time{required ? ' *' : ''}</label>
        <button
          ref={timeButtonRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={timeOpen}
          disabled={disabled}
          onClick={() => setTimeOpen((o) => !o)}
          className={`${fieldClass} flex items-center justify-between gap-2 text-left cursor-pointer disabled:cursor-not-allowed disabled:bg-[#172B5008] ${time ? 'font-semibold' : 'text-[#172B5080]'}`}
        >
          <span>{time ? clockLabel(time) : 'Select time'}</span>
          <Clock className="w-4 h-4 text-[#F4510B] shrink-0" />
        </button>
        {timeOpen && !disabled && (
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
