import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, ClipboardList, TrendingUp, Users, XCircle } from 'lucide-react';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import { addDaysIso, formatDay, monthBounds } from '../../features/scheduling/sessionAdapter';
import { attendanceSummary } from '../../services/attendance';
import { listAllCenters } from '../../services/masterData';

const field = 'px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]';
const pct = (v) => (v === null ? '—' : `${v}%`);
const tone = (v) => (v === null ? 'text-[#172B50]/50' : v >= 85 ? 'text-emerald-700' : v >= 70 ? 'text-amber-700' : 'text-rose-700');

/** Student attendance overview for the Admin and Super Coach: how many came, per centre, class and day. Sessions up to today only. */
export default function SuperCoachAttendanceOverview() {
  const today = todayLocalIso();
  const [range, setRange] = useState('30');
  const [custom, setCustom] = useState({ from: addDaysIso(today, -29), to: today });
  const [centerId, setCenterId] = useState('');

  const { from, to } = useMemo(() => {
    if (range === 'custom') return custom;
    if (range === 'month') {
      const b = monthBounds(today);
      return { from: b.first, to: today };
    }
    return { from: addDaysIso(today, -(Number(range) - 1)), to: today };
  }, [range, custom, today]);

  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters });
  const query = useQuery({ queryKey: ['attendance', 'summary', from, to, centerId], queryFn: () => attendanceSummary({ from, to, centerId }) });
  const s = query.data;
  const maxDay = Math.max(1, ...(s?.daily || []).map((d) => d.expected));

  const kpis = s ? [
    { label: 'Sessions held', value: s.totals.sessions, icon: ClipboardList },
    { label: 'Kids expected', value: s.totals.expected, icon: Users },
    { label: 'Present', value: s.totals.present, icon: CheckCircle2 },
    { label: 'Absent', value: s.totals.absent, icon: XCircle },
    { label: 'Not marked', value: s.totals.unmarked, icon: AlertCircle },
    { label: 'Attendance rate', value: pct(s.totals.ratePct), icon: TrendingUp },
  ] : [];
  const th = 'py-3 px-3 text-center';

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="bg-white p-5 rounded-2xl border border-[#172B5012] shadow-card">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F4510B]"><TrendingUp className="w-3.5 h-3.5" /> Attendance Overview</div>
        <h2 className="text-xl font-extrabold text-[#172B50] tracking-tight mt-0.5">How Many Kids Came</h2>
        <p className="text-xs text-[#172B50] opacity-70 mt-0.5">Counted from the attendance coaches and the Admin marked. The rate is present out of the kids marked; kids not yet marked are shown separately.</p>
      </div>

      <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card flex flex-wrap items-center gap-3">
        <select value={range} onChange={(e) => setRange(e.target.value)} className={field}>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="month">This month</option>
          <option value="custom">Custom range</option>
        </select>
        {range === 'custom' && (
          <>
            <input type="date" value={custom.from} max={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} className={field} />
            <input type="date" value={custom.to} min={custom.from} max={today} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} className={field} />
          </>
        )}
        <select value={centerId} onChange={(e) => setCenterId(e.target.value)} className={`${field} ml-auto`}>
          <option value="">All Locations</option>
          {(centersQuery.data || []).filter((c) => c.status === 'ACTIVE').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <span className="text-[11px] text-[#172B50]/60 w-full sm:w-auto">{formatDay(from)} – {formatDay(to)}</span>
      </div>

      {query.error && <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /><span>Could not load the overview. {query.error.message}</span></div>}

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {(query.isLoading ? Array.from({ length: 6 }, (_, i) => ({ label: '…', value: '', icon: Users, key: i })) : kpis).map(({ label, value, icon: Icon }, i) => (
          <div key={label + i} className="bg-white border border-[#172B5012] rounded-2xl px-4 py-3 flex items-center gap-3 shadow-card">
            <div className="w-9 h-9 rounded-xl bg-[#FFF4E8] text-[#F4510B] flex items-center justify-center shrink-0"><Icon className="w-4 h-4" /></div>
            <div><div className="text-[11px] font-bold text-[#172B50]/70">{label}</div><div className="text-2xl font-black text-[#172B50] leading-none mt-0.5">{value}</div></div>
          </div>
        ))}
      </div>

      {s && s.totals.sessions === 0 && <div className="p-6 text-center text-xs text-[#172B50] opacity-70 bg-white rounded-2xl border border-[#172B5012]">No sessions have been held in this range yet.</div>}

      {s && s.totals.sessions > 0 && (
        <>
          <div className="bg-white rounded-2xl border border-[#172B5014] shadow-card p-5">
            <h3 className="text-sm font-black text-[#172B50] mb-3">Day by day</h3>
            <div className="flex items-end gap-1.5 h-32 overflow-x-auto">
              {s.daily.map((d) => (
                <div key={d.date} className="flex flex-col items-center justify-end min-w-[26px] h-full" title={`${formatDay(d.date)}: ${d.present} present, ${d.absent} absent, ${d.unmarked} not marked`}>
                  <div className="w-5 flex flex-col-reverse rounded overflow-hidden" style={{ height: `${Math.max(6, (d.expected / maxDay) * 100)}%` }}>
                    <div className="bg-emerald-500" style={{ flex: d.present }} />
                    <div className="bg-rose-400" style={{ flex: d.absent }} />
                    <div className="bg-slate-200" style={{ flex: d.unmarked }} />
                  </div>
                  <span className="text-[9px] text-[#172B50]/60 mt-1">{d.date.slice(8)}</span>
                </div>
              ))}
            </div>
            <div className="flex gap-4 mt-3 text-[11px] text-[#172B50]/70"><span><span className="inline-block w-2 h-2 rounded-sm bg-emerald-500 mr-1" />Present</span><span><span className="inline-block w-2 h-2 rounded-sm bg-rose-400 mr-1" />Absent</span><span><span className="inline-block w-2 h-2 rounded-sm bg-slate-200 mr-1" />Not marked</span></div>
          </div>

          {[['By location', s.byCenter, (r) => r.centerName, null], ['By class', s.byBatch, (r) => r.batchName, (r) => r.centerName]].map(([title, rows, name, sub]) => (
            <div key={title} className="bg-white rounded-2xl border border-[#172B5014] shadow-card overflow-hidden">
              <h3 className="text-sm font-black text-[#172B50] p-5 pb-3">{title}</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-[#172B50]">
                  <thead className="bg-[#FFF4E8] border-y border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider"><tr><th className="py-3 px-5">{title === 'By class' ? 'Class' : 'Location'}</th><th className={th}>Sessions</th><th className={th}>Expected</th><th className={th}>Present</th><th className={th}>Absent</th><th className={th}>Not marked</th><th className={th}>Rate</th></tr></thead>
                  <tbody className="divide-y divide-[#172B5010]">
                    {rows.map((r) => (
                      <tr key={r.centerId + (r.batchId || '')} className="hover:bg-[#FFF4E8]/40">
                        <td className="py-3 px-5 font-black">{name(r)}{sub && <span className="block text-[11px] font-normal opacity-60">{sub(r)}</span>}</td>
                        <td className="py-3 px-3 text-center">{r.sessions}</td><td className="py-3 px-3 text-center">{r.expected}</td><td className="py-3 px-3 text-center text-emerald-700 font-bold">{r.present}</td><td className="py-3 px-3 text-center text-rose-700">{r.absent}</td><td className="py-3 px-3 text-center">{r.unmarked}</td>
                        <td className={`py-3 px-3 text-center font-black ${tone(r.ratePct)}`}>{pct(r.ratePct)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
