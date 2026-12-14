// Demo date and time dropdowns. The choices are the real upcoming classes of the centre's batches for the program,
// so a batch of 24, 30 or fewer classes simply offers that many dates. The times shown depend on the date picked.
import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listDemoOpenings } from '../../services/demos';

const selectClass =
  'w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none';
const inputClass = 'w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]';

const dateLabel = (ymd) =>
  new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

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

  const dates = useMemo(() => [...new Set(openings.map((o) => o.date))], [openings]);
  const times = useMemo(() => openings.filter((o) => o.date === date), [openings, date]);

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

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
      <div>
        <label className="text-xs font-bold text-[#172B50] block mb-1">Demo Date{required ? ' *' : ''}</label>
        <select
          required={required}
          value={date || ''}
          onChange={(e) => {
            const next = e.target.value;
            const slots = openings.filter((o) => o.date === next);
            // One class that day: pick its time for them. More than one: they choose.
            onChange({ demoDate: next, demoTime: slots.length === 1 ? slots[0].startTime : '' });
          }}
          className={selectClass}
        >
          <option value="">Select date</option>
          {dates.map((d) => (
            <option key={d} value={d}>{dateLabel(d)}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="text-xs font-bold text-[#172B50] block mb-1">Demo Time{required ? ' *' : ''}</label>
        <select
          required={required}
          disabled={!date}
          value={time || ''}
          onChange={(e) => onChange({ demoDate: date, demoTime: e.target.value })}
          className={`${selectClass} disabled:opacity-60`}
        >
          <option value="">{date ? 'Select time' : 'Pick a date first'}</option>
          {times.map((o) => (
            <option key={`${o.batchId}-${o.startTime}`} value={o.startTime}>
              {clockLabel(o.startTime)} - {clockLabel(o.endTime)} ({o.seatsLeft} {o.seatsLeft === 1 ? 'seat' : 'seats'} left) {o.batchName}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
