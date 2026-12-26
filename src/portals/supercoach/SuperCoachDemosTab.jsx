// Demos of every centre, view only: which kid comes, when, and which coaches take that class. The coaches mark them.
import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listAllDemos } from '../../services/demos';
import { demoCoaches } from '../../features/enquiries/enquiryAdapter';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import { clockLabel, dateLabel } from '../../components/common/DateTimeInputs';
import AppSelect from '../../components/common/AppSelect';

const STATUS = {
  BOOKED: ['Booked', 'bg-blue-50 text-blue-700 border-blue-200'],
  ATTENDED: ['Present', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
  NO_SHOW: ['Absent', 'bg-rose-50 text-rose-700 border-rose-200'],
  CANCELLED: ['Cancelled', 'bg-slate-100 text-slate-600 border-slate-200'],
};
const NOT_MARKED = ['Not marked', 'bg-amber-50 text-amber-800 border-amber-200'];
const fieldClass = 'px-3 py-2 text-xs font-bold bg-white text-[#172B50] border border-[#172B5025] rounded-xl outline-none';
const ageText = (months) => (months < 24 ? `${months} months` : `${Math.floor(months / 12)} yrs`);

export default function SuperCoachDemosTab() {
  const query = useQuery({ queryKey: ['demos', 'super-coach'], queryFn: listAllDemos });
  const today = todayLocalIso();
  const [when, setWhen] = useState('upcoming');
  const [centre, setCentre] = useState('');
  const demos = useMemo(() => query.data || [], [query.data]);
  const centres = [...new Set(demos.map((d) => d.centerName))].sort();

  const shown = useMemo(() => {
    const inRange = { today: (d) => d.demoDate === today, upcoming: (d) => d.demoDate >= today, past: (d) => d.demoDate < today }[when];
    const list = demos.filter((d) => inRange(d) && (!centre || d.centerName === centre));
    list.sort((a, b) => `${a.demoDate} ${a.startTime}`.localeCompare(`${b.demoDate} ${b.startTime}`));
    return when === 'past' ? list.reverse() : list; // the nearest day first
  }, [demos, when, centre, today]);

  return (
    <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <AppSelect aria-label="Demo days" value={when} onChange={(e) => setWhen(e.target.value)} className={fieldClass}>
          <option value="upcoming">Today and upcoming</option>
          <option value="today">Today</option>
          <option value="past">Past demos</option>
        </AppSelect>
        <AppSelect aria-label="Location" value={centre} onChange={(e) => setCentre(e.target.value)} className={fieldClass}>
          <option value="">All locations</option>
          {centres.map((c) => <option key={c} value={c}>{c}</option>)}
        </AppSelect>
      </div>

      {query.isLoading && <p className="py-8 text-center text-xs text-[#172B50]/60">Loading demos...</p>}
      {query.error && <p role="alert" className="py-8 text-center text-xs font-bold text-red-600">Could not load the demos. {query.error.message}</p>}
      {query.data && shown.length === 0 && <p className="py-8 text-center text-xs text-[#172B50]/60">No demos to show here.</p>}
      {shown.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-[#172B50]">
            <thead>
              <tr className="border-b border-[#172B5012] text-[10.5px] uppercase text-[#172B50]/60">
                {['Date & Time', 'Kid', 'Age', 'Program', 'Location', 'Coach', 'Status'].map((h) => <th key={h} className="py-2 pr-4 whitespace-nowrap">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#172B500A]">
              {shown.map((d) => {
                const [label, style] = d.status === 'BOOKED' && d.demoDate < today ? NOT_MARKED : STATUS[d.status] || [d.status, STATUS.CANCELLED[1]];
                return (
                  <tr key={d.id}>
                    <td className="py-3 pr-4 whitespace-nowrap font-bold">{dateLabel(d.demoDate)}<span className="block text-[11px] font-medium text-[#172B50]/70">{clockLabel(d.startTime)}</span></td>
                    <td className="py-3 pr-4 whitespace-nowrap font-black">{d.childName}<span className="block text-[11px] font-medium text-[#172B50]/70">{d.parentName}</span></td>
                    <td className="py-3 pr-4 whitespace-nowrap">{ageText(d.childAgeMonths)}</td>
                    <td className="py-3 pr-4 whitespace-nowrap">{d.programName}</td>
                    <td className="py-3 pr-4 whitespace-nowrap">{d.centerName}</td>
                    <td className="py-3 pr-4">{demoCoaches(d).join(', ') || <span className="font-bold text-amber-700">Coach not assigned</span>}</td>
                    <td className="py-3 pr-4"><span className={`inline-block px-2 py-0.5 rounded-full border text-[10.5px] font-extrabold whitespace-nowrap ${style}`}>{label}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
