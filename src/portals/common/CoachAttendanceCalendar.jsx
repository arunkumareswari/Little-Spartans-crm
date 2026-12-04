import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ChevronLeft, ChevronRight, Clock, LogIn, LogOut, UserCheck } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import { addDaysIso, formatDay, istTime, mondayOf } from '../../features/scheduling/sessionAdapter';
import { checkInToSession, checkOutOfSession, coachRegister } from '../../services/coachAttendance';

const STATUS = {
  PRESENT: { label: 'Present', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  LATE: { label: 'Late', style: 'bg-amber-50 text-amber-700 border-amber-200' },
  MISSED: { label: 'Missed', style: 'bg-rose-50 text-rose-700 border-rose-200' },
  UPCOMING: { label: 'Upcoming', style: 'bg-slate-100 text-slate-600 border-slate-200' },
};
const field = 'px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]';
const EARLY_MS = 60 * 60_000; // check-in opens an hour before the session

/**
 * Coach attendance register for all three portals. `portalRole`: 'coach' checks in and out of their own sessions,
 * 'admin' and 'super_coach' see every coach's check-ins for the week.
 */
export default function CoachAttendanceCalendar({ portalRole = 'admin' }) {
  const { addToast } = useCrm();
  const qc = useQueryClient();
  const isCoach = portalRole === 'coach';

  const [weekStart, setWeekStart] = useState(mondayOf(todayLocalIso()));
  const [coachFilter, setCoachFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [busy, setBusy] = useState('');
  const weekEnd = addDaysIso(weekStart, 6);

  const query = useQuery({ queryKey: ['coach-attendance', weekStart], queryFn: () => coachRegister(weekStart, weekEnd), refetchInterval: 60_000 });
  const rows = useMemo(() => query.data || [], [query.data]);
  const coaches = useMemo(() => [...new Map(rows.map((r) => [r.coach.id, r.coach])).values()].sort((a, b) => a.name.localeCompare(b.name)), [rows]);
  const visible = rows.filter((r) => (coachFilter === 'All' || r.coach.id === coachFilter) && (statusFilter === 'All' || r.status === statusFilter));
  const count = (s) => visible.filter((r) => r.status === s).length;

  const act = async (key, call, message) => {
    setBusy(key);
    try {
      const result = await call();
      await qc.invalidateQueries({ queryKey: ['coach-attendance'] });
      addToast(message(result), 'success');
    } catch (error) {
      addToast(error.message || 'Something went wrong. Please try again.', 'error');
    } finally {
      setBusy('');
    }
  };

  const canCheckIn = (r) => {
    const now = Date.now();
    return r.status === 'UPCOMING' && now >= new Date(r.session.startAt).getTime() - EARLY_MS && now <= new Date(r.session.endAt).getTime();
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="bg-white p-5 rounded-2xl border border-[#172B5012] shadow-card">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F4510B]"><UserCheck className="w-3.5 h-3.5" /> Coach Attendance</div>
        <h2 className="text-xl font-extrabold text-[#172B50] tracking-tight mt-0.5">{isCoach ? 'My Check-ins' : 'Coach Check-in Register'}</h2>
        <p className="text-xs text-[#172B50] opacity-70 mt-0.5">
          {isCoach ? 'Check in when you reach the centre (opens an hour before the session, late after 10 minutes) and check out when you finish.' : 'Every assigned session of the week and whether the coach checked in.'}
        </p>
      </div>

      <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setWeekStart(addDaysIso(weekStart, -7))} className="p-2 rounded-xl hover:bg-[#FFF4E8] text-[#172B50] cursor-pointer" aria-label="Previous week"><ChevronLeft className="w-4 h-4" /></button>
          <span className="text-xs font-bold text-[#172B50] min-w-[170px] text-center">{formatDay(weekStart)} – {formatDay(weekEnd)}</span>
          <button type="button" onClick={() => setWeekStart(addDaysIso(weekStart, 7))} className="p-2 rounded-xl hover:bg-[#FFF4E8] text-[#172B50] cursor-pointer" aria-label="Next week"><ChevronRight className="w-4 h-4" /></button>
        </div>
        <button type="button" onClick={() => setWeekStart(mondayOf(todayLocalIso()))} className="px-3 py-2 rounded-xl text-xs font-bold bg-[#FFF4E8] text-[#172B50] hover:bg-[#F4510B] hover:text-white cursor-pointer">This week</button>
        {!isCoach && (
          <select value={coachFilter} onChange={(e) => setCoachFilter(e.target.value)} className={`${field} font-bold bg-[#FFF4E8] ml-auto`}>
            <option value="All">All Coaches</option>
            {coaches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${field} font-bold bg-[#FFF4E8] ${isCoach ? 'ml-auto' : ''}`}>
          <option value="All">All Statuses</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {Object.entries(STATUS).map(([k, v]) => (
          <div key={k} className="bg-white border border-[#172B5012] rounded-2xl px-4 py-3 shadow-card">
            <div className="text-[11px] font-bold text-[#172B50]/70">{v.label}</div>
            <div className="text-2xl font-black text-[#172B50] leading-none mt-0.5">{count(k)}</div>
          </div>
        ))}
      </div>

      {query.error && <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /><span>Could not load the register. {query.error.message}</span></div>}

      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-[#172B50]">
            <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider">
              <tr><th className="py-3 px-4">Date</th><th className="py-3 px-3">Session</th>{!isCoach && <th className="py-3 px-3">Coach</th>}<th className="py-3 px-3">Check-in</th><th className="py-3 px-3">Check-out</th><th className="py-3 px-3 text-center">Status</th>{isCoach && <th className="py-3 px-4 text-right">Actions</th>}</tr>
            </thead>
            <tbody className="divide-y divide-[#172B5010]">
              {query.isLoading ? <tr><td colSpan={7} className="py-12 text-center opacity-60">Loading…</td></tr> : visible.length === 0 ? <tr><td colSpan={7} className="py-12 text-center opacity-60">{isCoach ? 'You have no assigned sessions this week.' : 'No assigned sessions this week.'}</td></tr> : visible.map((r) => (
                <tr key={`${r.session.id}:${r.coach.id}`} className="hover:bg-[#FFF4E8]/40">
                  <td className="py-3.5 px-4 font-bold">{formatDay(r.session.sessionDate)}</td>
                  <td className="py-3.5 px-3"><span className="font-black block">{r.session.batch.name}</span><span className="text-[11px] opacity-60">{r.session.center.name} • {istTime(r.session.startAt)} – {istTime(r.session.endAt)}</span></td>
                  {!isCoach && <td className="py-3.5 px-3">{r.coach.name}<span className="block text-[11px] opacity-60">{r.coach.code}</span></td>}
                  <td className="py-3.5 px-3">{r.checkInAt ? istTime(r.checkInAt) : <span className="opacity-40">—</span>}</td>
                  <td className="py-3.5 px-3">{r.checkOutAt ? istTime(r.checkOutAt) : <span className="opacity-40">—</span>}</td>
                  <td className="py-3.5 px-3 text-center"><span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${STATUS[r.status].style}`}>{STATUS[r.status].label}</span></td>
                  {isCoach && (
                    <td className="py-3.5 px-4 text-right">
                      {canCheckIn(r) && <button type="button" disabled={Boolean(busy)} onClick={() => act(`in:${r.session.id}`, () => checkInToSession({ sessionId: r.session.id }), (x) => (x.status === 'LATE' ? 'Checked in, marked late.' : 'Checked in on time.'))} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50"><LogIn className="w-3 h-3" /> Check In</button>}
                      {r.checkInAt && !r.checkOutAt && <button type="button" disabled={Boolean(busy)} onClick={() => act(`out:${r.session.id}`, () => checkOutOfSession(r.session.id), () => 'Checked out.')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#172B50] hover:bg-[#F4510B] text-white cursor-pointer disabled:opacity-50"><LogOut className="w-3 h-3" /> Check Out</button>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-[11px] text-[#172B50]/60 flex items-center gap-1"><Clock className="w-3 h-3" /> Photo and location proof for check-in are coming soon.</p>
    </div>
  );
}
