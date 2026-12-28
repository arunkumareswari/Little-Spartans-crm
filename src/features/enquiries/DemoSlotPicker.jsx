// Demo date and time. With `classes` (the program's upcoming classes at the centre) only their days and times can be
// picked; without them any day ahead and any time.
import React, { useRef, useState } from 'react';
import { CalendarDays, Clock } from 'lucide-react';
import { DayCalendar, Popup, TimeColumns, clockLabel, dateLabel } from '../../components/common/DateTimeInputs';

export { clockLabel };

const defaultField =
  'w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none';

const BOOK_AHEAD_DAYS = 90;
const istNow = () => new Date(Date.now() + 330 * 60_000).toISOString(); // "yyyy-mm-ddThh:mm..." in IST
const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * `date` / `time` are the chosen values ('' when none); `onChange({ demoDate, demoTime })` reports a change.
 * `saved`: the values are the demo already booked, so its time may have passed.
 * `classes`: [{ date, startTime, endTime, batchName? }], earliest first.
 */
export default function DemoSlotPicker({ date, time, onChange, classes = null, required = false, disabled = false, saved = false, fieldClass = defaultField, labelClass = 'text-xs font-bold text-[#172B50] block mb-1' }) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const dateButtonRef = useRef(null);
  const timeButtonRef = useRef(null);
  const now = istNow();
  const today = now.slice(0, 10);
  const lastDay = addDays(today, BOOK_AHEAD_DAYS);
  const timePassed = !saved && Boolean(date === today && time && time <= now.slice(11, 16));

  const timesOn = (day) => (classes || []).filter((c) => c.date === day);
  const pickDate = (next) => {
    if (classes) {
      // One class that day: its time is the only choice.
      const times = [...new Set(timesOn(next).map((c) => c.startTime))];
      onChange({ demoDate: next, demoTime: times.length === 1 ? times[0] : times.includes(time) ? time : '' });
      setCalendarOpen(false);
      return;
    }
    // A time already chosen stays if it is still possible on the new day.
    const keep = time && (next !== today || time > now.slice(11, 16));
    onChange({ demoDate: next, demoTime: keep ? time : '' });
    setCalendarOpen(false);
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
      <div>
        <label className={labelClass}>Demo Date{required ? ' *' : ''}</label>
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
          <DayCalendar anchorRef={dateButtonRef} label="Pick a demo date" value={date} firstDay={classes ? classes[0].date : today} lastDay={classes ? classes[classes.length - 1].date : lastDay} openDays={classes ? classes.map((c) => c.date) : null} onPick={pickDate} onClose={() => setCalendarOpen(false)} />
        )}
      </div>
      <div>
        <label className={labelClass}>Demo Time{required ? ' *' : ''}</label>
        <button
          ref={timeButtonRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={timeOpen}
          disabled={disabled || Boolean(classes && !date)}
          onClick={() => setTimeOpen((o) => !o)}
          className={`${fieldClass} flex items-center justify-between gap-2 text-left cursor-pointer disabled:cursor-not-allowed disabled:bg-[#172B5008] ${time ? 'font-semibold' : 'text-[#172B5080]'}`}
        >
          <span>{time ? clockLabel(time) : 'Select time'}</span>
          <Clock className="w-4 h-4 text-[#F4510B] shrink-0" />
        </button>
        {timeOpen && !disabled && classes && (
          <Popup anchorRef={timeButtonRef} label="Pick a demo time" width={230} height={150} padding="p-2" onClose={() => setTimeOpen(false)}>
            {timesOn(date).length === 0 && <p className="p-2 text-[11px] text-[#172B50]/70">No class on this day. Pick another date.</p>}
            {timesOn(date).map((c) => (
              <button
                key={`${c.startTime}-${c.batchName || ''}`}
                type="button"
                aria-pressed={c.startTime === time}
                onClick={() => {
                  onChange({ demoDate: date, demoTime: c.startTime });
                  setTimeOpen(false);
                }}
                className={`block w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${c.startTime === time ? 'bg-[#F4510B] text-white' : 'text-[#172B50] hover:bg-[#FFF4E8]'}`}
              >
                {clockLabel(c.startTime)} - {clockLabel(c.endTime)}
                {c.batchName && <span className="block text-[10px] font-semibold opacity-75">{c.batchName}</span>}
              </button>
            ))}
          </Popup>
        )}
        {timeOpen && !disabled && !classes && (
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
