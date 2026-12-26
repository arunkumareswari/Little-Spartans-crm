// The app's own date and time pickers (the New Admission style), used in place of the browser's date and time inputs.
// DateInput / TimeInput take the same props as <input type="date|time"> (value, onChange(event), min, max, required,
// disabled, className, id, name...) so they drop in where an input was. A hidden native input keeps the form's
// "required" check and lets labels and tests reach the value.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from 'lucide-react';

const pad = (n) => String(n).padStart(2, '0');
const ymdOf = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const dateLabel = (ymd) =>
  new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export const clockLabel = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
};

const todayYmd = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10); // IST

/** A popup under (or above) a field, closed by a click outside, Escape or a resize. */
export function Popup({ anchorRef, label, width, height, onClose, children, padding = 'p-3' }) {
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
      style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, zIndex: 80, width }}
      className={`bg-white rounded-2xl border border-[#172B501A] shadow-2xl ${padding}`}
    >
      {children}
    </div>,
    document.body,
  );
}

/** A month calendar; days from `firstDay` to `lastDay` (either may be empty) can be picked. `openDays`: only these days, marked. */
export function DayCalendar({ anchorRef, value, firstDay = '', lastDay = '', openDays = null, onPick, onClose, label = 'Pick a date' }) {
  const start = value || (firstDay && firstDay > todayYmd() ? firstDay : lastDay && lastDay < todayYmd() ? lastDay : todayYmd());
  const [view, setView] = useState(() => ({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 }));
  const key = `${view.y}-${pad(view.m + 1)}`;
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const lead = (new Date(view.y, view.m, 1).getDay() + 6) % 7; // Monday first
  const move = (step) => setView(({ y, m }) => ({ y: m + step < 0 ? y - 1 : m + step > 11 ? y + 1 : y, m: (m + step + 12) % 12 }));
  const minYear = firstDay ? Number(firstDay.slice(0, 4)) : Number(todayYmd().slice(0, 4)) - 80;
  const maxYear = lastDay ? Number(lastDay.slice(0, 4)) : Number(todayYmd().slice(0, 4)) + 10;
  // 'days' (the month), 'months' (pick a month) or 'years' (pick a year from a page of 12)
  const [mode, setMode] = useState('days');
  const [yearPage, setYearPage] = useState(() => view.y - (view.y % 12));
  const cellCls = (on, open = true) =>
    `h-7 rounded-md text-[11px] font-bold transition-colors ${
      on ? 'bg-[#F4510B] text-white' : open ? 'text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] cursor-pointer' : 'text-[#172B50]/55 cursor-not-allowed'
    }`;
  const titleCls = 'text-[11px] font-extrabold text-[#172B50] rounded-md px-1.5 py-0.5 hover:bg-[#FFF4E8] hover:text-[#F4510B] cursor-pointer';

  return (
    <Popup anchorRef={anchorRef} label={label} width={232} height={250} padding="p-2.5" onClose={onClose}>
      <div className="flex items-center justify-between mb-1.5">
        <button
          type="button"
          aria-label={mode === 'years' ? 'Earlier years' : 'Previous month'}
          disabled={mode === 'years' ? yearPage <= minYear : mode === 'days' && Boolean(firstDay) && key <= firstDay.slice(0, 7)}
          onClick={() => (mode === 'years' ? setYearPage((p) => p - 12) : mode === 'months' ? setView((v) => ({ ...v, y: v.y - 1 })) : move(-1))}
          className="p-1 rounded-md hover:bg-[#FFF4E8] disabled:opacity-30 cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5 text-[#172B50]" />
        </button>
        <div className="flex items-center gap-0.5">
          {mode === 'days' && (
            <button type="button" aria-label="Pick a month" onClick={() => setMode('months')} className={titleCls}>{MONTHS[view.m]}</button>
          )}
          {mode === 'years' ? (
            <span className="text-[11px] font-extrabold text-[#172B50]">{yearPage} – {yearPage + 11}</span>
          ) : (
            <button type="button" aria-label="Pick a year" onClick={() => { setYearPage(view.y - (view.y % 12)); setMode('years'); }} className={titleCls}>{view.y}</button>
          )}
        </div>
        <button
          type="button"
          aria-label={mode === 'years' ? 'Later years' : 'Next month'}
          disabled={mode === 'years' ? yearPage + 11 >= maxYear : mode === 'days' && Boolean(lastDay) && key >= lastDay.slice(0, 7)}
          onClick={() => (mode === 'years' ? setYearPage((p) => p + 12) : mode === 'months' ? setView((v) => ({ ...v, y: v.y + 1 })) : move(1))}
          className="p-1 rounded-md hover:bg-[#FFF4E8] disabled:opacity-30 cursor-pointer"
        >
          <ChevronRight className="w-3.5 h-3.5 text-[#172B50]" />
        </button>
      </div>
      {mode === 'years' && (
        <div className="grid grid-cols-3 gap-1 text-center">
          {Array.from({ length: 12 }, (_, i) => yearPage + i).map((y) => {
            const open = y >= minYear && y <= maxYear;
            return (
              <button key={y} type="button" disabled={!open} onClick={() => { setView((v) => ({ ...v, y })); setMode('months'); }} className={cellCls(y === view.y, open)}>
                {y}
              </button>
            );
          })}
        </div>
      )}
      {mode === 'months' && (
        <div className="grid grid-cols-3 gap-1 text-center">
          {MONTHS.map((name, i) => {
            const ym = `${view.y}-${pad(i + 1)}`;
            const open = (!firstDay || ym >= firstDay.slice(0, 7)) && (!lastDay || ym <= lastDay.slice(0, 7));
            return (
              <button key={name} type="button" disabled={!open} onClick={() => { setView((v) => ({ ...v, m: i })); setMode('days'); }} className={cellCls(i === view.m, open)}>
                {name}
              </button>
            );
          })}
        </div>
      )}
      {mode === 'days' && (
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {WEEK.map((w) => (
          <span key={w} className="text-[9px] font-bold uppercase text-[#172B5080] py-0.5">{w}</span>
        ))}
        {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const ymd = ymdOf(view.y, view.m, i + 1);
          const open = (!firstDay || ymd >= firstDay) && (!lastDay || ymd <= lastDay) && (!openDays || openDays.includes(ymd));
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
                  : open && openDays
                  ? 'bg-[#FFE2CC] text-[#B93A05] hover:bg-[#F4510B] hover:text-white cursor-pointer'
                  : open
                  ? 'text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] cursor-pointer'
                  : 'text-[#172B50]/55 cursor-not-allowed'
              }`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      )}
      <div className="flex justify-between mt-1.5 pt-1.5 border-t border-[#172B5010]">
        <button type="button" onClick={() => onPick('')} className="text-[10px] font-bold text-[#172B50] hover:text-[#F4510B] cursor-pointer">
          Clear
        </button>
        <button
          type="button"
          disabled={(Boolean(firstDay) && todayYmd() < firstDay) || (Boolean(lastDay) && todayYmd() > lastDay) || Boolean(openDays && !openDays.includes(todayYmd()))}
          onClick={() => onPick(todayYmd())}
          className="text-[10px] font-bold text-[#F4510B] hover:underline disabled:opacity-30 cursor-pointer"
        >
          Today
        </button>
      </div>
    </Popup>
  );
}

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
export function TimeColumns({ value, onPick, onDone }) {
  const parts = partsOf(value) || { hour: 5, minute: '00', pm: true };
  const set = (change) => onPick(hhmmOf({ ...parts, ...change }));
  const minutes = value && !MINUTES.includes(parts.minute) ? [...MINUTES, parts.minute].sort() : MINUTES;
  const cell = (on) =>
    `w-full py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${on ? 'bg-[#F4510B] text-white' : 'text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B]'}`;
  const column = (title, items, isOn, pick) => (
    <div className="flex-1 min-w-0">
      <p className="text-[9px] font-bold uppercase text-[#172B5080] text-center mb-0.5 h-3">{title}</p>
      <div className="max-h-28 overflow-y-auto space-y-0.5 pr-0.5 [scrollbar-width:thin]">
        {items.map((item) => (
          <button key={item} type="button" aria-pressed={Boolean(isOn(item))} onClick={() => pick(item)} className={cell(isOn(item))}>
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
        {column('Min', minutes, (m) => value && parts.minute === m, (m) => set({ minute: m }))}
        {column('', ['AM', 'PM'], (x) => value && parts.pm === (x === 'PM'), (x) => set({ pm: x === 'PM' }))}
      </div>
      <button type="button" onClick={onDone} className="mt-2 w-full py-1 rounded-lg bg-[#F4510B] text-white text-[11px] font-extrabold cursor-pointer hover:bg-orange-600">
        Done
      </button>
    </div>
  );
}

const fieldClass =
  'w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none';

/** The shared field: a button showing the value that opens a popup, plus the hidden native input. */
function PickerField({ kind, value, onChange, min, max, required, disabled, className, id, name, placeholder, title, 'aria-label': ariaLabel, onBlur }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const v = value || '';
  const emit = (next) => {
    const target = { value: next, name, id, type: kind };
    onChange?.({ target, currentTarget: target, preventDefault() {}, stopPropagation() {} });
  };
  const close = () => {
    setOpen(false);
    onBlur?.({ target: { value: v, name, id } });
  };
  const Icon = kind === 'date' ? CalendarDays : Clock;
  const shown = v ? (kind === 'date' ? dateLabel(v) : clockLabel(v)) : placeholder || (kind === 'date' ? 'Select date' : 'Select time');

  return (
    <>
      <input
        id={id}
        name={name}
        type={kind}
        tabIndex={-1}
        onFocus={() => !disabled && setOpen(true)}
        min={min}
        max={max}
        aria-label={ariaLabel}
        required={required}
        disabled={disabled}
        value={v}
        onChange={(e) => onChange?.(e)}
        className="sr-only"
      />
      <button
        ref={buttonRef}
        type="button"
        title={title}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel ? `${ariaLabel}: ${shown}` : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`${className || fieldClass} flex items-center justify-between gap-2 text-left cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${v ? '' : 'text-[#172B5080]'}`}
      >
        <span className="truncate">{shown}</span>
        <Icon className="w-4 h-4 text-[#F4510B] shrink-0" />
      </button>
      {open && kind === 'date' && (
        <DayCalendar
          anchorRef={buttonRef}
          value={v}
          firstDay={min || ''}
          lastDay={max || ''}
          onPick={(d) => {
            emit(d);
            close();
          }}
          onClose={close}
        />
      )}
      {open && kind === 'time' && (
        <Popup anchorRef={buttonRef} label="Pick a time" width={176} height={190} padding="p-2" onClose={close}>
          <TimeColumns value={v} onPick={emit} onDone={close} />
        </Popup>
      )}
    </>
  );
}

export function DateInput(props) {
  return <PickerField kind="date" {...props} />;
}

export function TimeInput(props) {
  return <PickerField kind="time" {...props} />;
}

/** "2026-12" -> "Dec 2026". */
export const monthLabel = (ym) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** A year with its twelve months to click; months outside min..max (yyyy-mm) are off. */
function MonthGrid({ anchorRef, value, min = '', max = '', onPick, onClose }) {
  const thisMonth = todayYmd().slice(0, 7);
  const [year, setYear] = useState(() => Number((value || thisMonth).slice(0, 4)));
  const cell = (on, open) =>
    `h-7 rounded-md text-[11px] font-bold transition-colors ${
      on ? 'bg-[#F4510B] text-white' : open ? 'text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] cursor-pointer' : 'text-[#172B50]/55 cursor-not-allowed'
    }`;
  return (
    <Popup anchorRef={anchorRef} label="Pick a month" width={216} height={190} padding="p-2.5" onClose={onClose}>
      <div className="flex items-center justify-between mb-1.5">
        <button type="button" aria-label="Previous year" disabled={Boolean(min) && `${year - 1}-12` < min} onClick={() => setYear((y) => y - 1)} className="p-1 rounded-md hover:bg-[#FFF4E8] disabled:opacity-30 cursor-pointer">
          <ChevronLeft className="w-3.5 h-3.5 text-[#172B50]" />
        </button>
        <span className="text-[11px] font-extrabold text-[#172B50]">{year}</span>
        <button type="button" aria-label="Next year" disabled={Boolean(max) && `${year + 1}-01` > max} onClick={() => setYear((y) => y + 1)} className="p-1 rounded-md hover:bg-[#FFF4E8] disabled:opacity-30 cursor-pointer">
          <ChevronRight className="w-3.5 h-3.5 text-[#172B50]" />
        </button>
      </div>
      <div className="grid grid-cols-3 gap-1 text-center">
        {MONTHS.map((name, i) => {
          const ym = `${year}-${pad(i + 1)}`;
          const open = (!min || ym >= min) && (!max || ym <= max);
          return (
            <button key={name} type="button" disabled={!open} aria-pressed={ym === value} onClick={() => onPick(ym)} className={cell(ym === value, open)}>
              {name}
            </button>
          );
        })}
      </div>
      <div className="flex justify-between mt-1.5 pt-1.5 border-t border-[#172B5010]">
        <button type="button" onClick={() => onPick('')} className="text-[10px] font-bold text-[#172B50] hover:text-[#F4510B] cursor-pointer">Clear</button>
        <button type="button" disabled={(Boolean(min) && thisMonth < min) || (Boolean(max) && thisMonth > max)} onClick={() => onPick(thisMonth)} className="text-[10px] font-bold text-[#F4510B] hover:underline disabled:opacity-30 cursor-pointer">
          This month
        </button>
      </div>
    </Popup>
  );
}

/** In place of <input type="month">: value "yyyy-mm", onChange(event). */
export function MonthInput({ value, onChange, min, max, required, disabled, className, id, name, title, 'aria-label': ariaLabel }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const v = value || '';
  const emit = (next) => {
    const target = { value: next, name, id, type: 'month' };
    onChange?.({ target, currentTarget: target, preventDefault() {}, stopPropagation() {} });
    setOpen(false);
  };
  return (
    <>
      <input id={id} name={name} type="text" tabIndex={-1} aria-label={ariaLabel} required={required} disabled={disabled} value={v} onChange={(e) => onChange?.(e)} onFocus={() => !disabled && setOpen(true)} className="sr-only" />
      <button
        ref={buttonRef}
        type="button"
        title={title}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`${className || fieldClass} flex items-center justify-between gap-2 text-left cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${v ? '' : 'text-[#172B5080]'}`}
      >
        <span className="truncate">{v ? monthLabel(v) : 'Select month'}</span>
        <CalendarDays className="w-4 h-4 text-[#F4510B] shrink-0" />
      </button>
      {open && <MonthGrid anchorRef={buttonRef} value={v} min={min || ''} max={max || ''} onPick={emit} onClose={() => setOpen(false)} />}
    </>
  );
}
