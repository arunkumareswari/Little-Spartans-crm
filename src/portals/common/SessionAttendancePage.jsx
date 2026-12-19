import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CalendarCheck, CheckCircle2, ChevronLeft, ChevronRight, Lock, Users, XCircle } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { getSessionRoster, markAttendance } from '../../services/attendance';
import { listAssignments, listSessions } from '../../services/sessions';
import { addDaysIso, formatDay, istTime } from '../../features/scheduling/sessionAdapter';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import { DateInput } from '../../components/common/DateTimeInputs';
import AppSelect from '../../components/common/AppSelect';

const field = 'px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]';
const STATUS_STYLE = {
  PRESENT: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ABSENT: 'bg-rose-50 text-rose-700 border-rose-200',
  UNMARKED: 'bg-slate-100 text-slate-600 border-slate-200',
};
const STATUS_LABEL = { PRESENT: 'Present', ABSENT: 'Absent', UNMARKED: 'Not marked' };
const SESSION_STATE = { CANCELLED: 'Cancelled', HOLIDAY: 'Holiday', RESCHEDULED: 'Moved' };

/**
 * Student attendance for one day, shared by the Admin, Super Coach and Coach portals.
 * The server decides who may mark (assigned coach inside the window, or Admin); this screen shows what it says.
 */
export default function SessionAttendancePage({ portalRole = 'admin' }) {
  const { addToast } = useCrm();
  const qc = useQueryClient();
  const isCoach = portalRole === 'coach';

  const [date, setDate] = useState(todayLocalIso());
  const [centerFilter, setCenterFilter] = useState('All');
  const [sessionId, setSessionId] = useState(null);
  const [draft, setDraft] = useState({});
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  // A coach sees the sessions they are assigned to; staff see every session of the day.
  const sessionsQuery = useQuery({
    queryKey: ['attendance', 'sessions', portalRole, date],
    queryFn: async () => (isCoach ? (await listAssignments(date, date)).map((a) => a.session) : await listSessions(date, date)),
  });
  const sessions = useMemo(() => {
    const unique = new Map();
    (sessionsQuery.data || []).forEach((s) => unique.set(s.id, s));
    return [...unique.values()].sort((a, b) => new Date(a.startAt) - new Date(b.startAt));
  }, [sessionsQuery.data]);
  const centers = useMemo(() => [...new Set(sessions.map((s) => s.center.name))].sort(), [sessions]);
  const visible = sessions.filter((s) => centerFilter === 'All' || s.center.name === centerFilter);

  const rosterQuery = useQuery({ queryKey: ['attendance', 'roster', sessionId], queryFn: () => getSessionRoster(sessionId), enabled: Boolean(sessionId) });
  const roster = rosterQuery.data;

  useEffect(() => {
    setSessionId(null);
  }, [date, centerFilter]);
  useEffect(() => {
    setDraft({});
    setReason('');
  }, [sessionId]);

  const changed = useMemo(() => (roster?.rows || []).filter((r) => draft[r.childId] && draft[r.childId] !== r.status), [roster, draft]);
  // The Admin changing a mark that already exists must say why (BR-14).
  const needsReason = portalRole === 'admin' && changed.some((r) => r.status !== 'UNMARKED');

  const setStatus = (row, status) => setDraft((d) => ({ ...d, [row.childId]: d[row.childId] === status ? undefined : status }));
  const markAll = (status) => setDraft(Object.fromEntries((roster?.rows || []).filter((r) => r.status === 'UNMARKED').map((r) => [r.childId, status])));

  const save = async () => {
    setBusy(true);
    try {
      const result = await markAttendance({
        sessionId,
        entries: changed.map((r) => ({ childId: r.childId, status: draft[r.childId] })),
        ...(needsReason ? { reason: reason.trim() } : {}),
      });
      addToast(result.saved ? `Attendance saved for ${result.saved} ${result.saved === 1 ? 'kid' : 'kids'}.` : 'Nothing changed.', 'success');
      setDraft({});
      setReason('');
      await qc.invalidateQueries({ queryKey: ['attendance'] });
    } catch (error) {
      addToast(error.message || 'Could not save attendance. Please try again.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const summary = roster?.summary;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="bg-white p-5 rounded-2xl border border-[#172B5012] shadow-card">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F4510B]"><CalendarCheck className="w-3.5 h-3.5" /> Student Attendance</div>
        <h2 className="text-xl font-extrabold text-[#172B50] tracking-tight mt-0.5">Mark Attendance by Session</h2>
        <p className="text-xs text-[#172B50] opacity-70 mt-0.5">
          {isCoach ? 'Pick one of your sessions and mark who came. You can mark from the day before to the day after the session.' : 'Pick a session to see who is enrolled and who came.'}
        </p>
      </div>

      <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setDate(addDaysIso(date, -1))} className="p-2 rounded-xl hover:bg-[#FFF4E8] text-[#172B50] cursor-pointer" aria-label="Previous day"><ChevronLeft className="w-4 h-4" /></button>
          <DateInput value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={field} />
          <button type="button" onClick={() => setDate(addDaysIso(date, 1))} className="p-2 rounded-xl hover:bg-[#FFF4E8] text-[#172B50] cursor-pointer" aria-label="Next day"><ChevronRight className="w-4 h-4" /></button>
        </div>
        <button type="button" onClick={() => setDate(todayLocalIso())} className="px-3 py-2 rounded-xl text-xs font-bold bg-[#FFF4E8] text-[#172B50] hover:bg-[#F4510B] hover:text-white cursor-pointer">Today</button>
        <span className="text-xs font-bold text-[#172B50] opacity-70">{formatDay(date)}</span>
        {!isCoach && (
          <AppSelect value={centerFilter} onChange={(e) => setCenterFilter(e.target.value)} className={`${field} font-bold bg-[#FFF4E8] ml-auto`}>
            <option value="All">All Locations</option>
            {centers.map((c) => <option key={c} value={c}>{c}</option>)}
          </AppSelect>
        )}
      </div>

      {sessionsQuery.error && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /><span>Could not load sessions. {sessionsQuery.error.message}</span></div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6 items-start">
        <div className="space-y-2">
          {sessionsQuery.isLoading ? (
            <div className="p-6 text-center text-xs opacity-60 bg-white rounded-2xl border border-[#172B5012]">Loading…</div>
          ) : visible.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#172B50] opacity-70 bg-white rounded-2xl border border-[#172B5012]">{isCoach ? 'You have no sessions on this day.' : 'No sessions on this day.'}</div>
          ) : visible.map((s) => (
            <button key={s.id} type="button" onClick={() => setSessionId(s.id)} className={`w-full text-left p-3.5 rounded-2xl border transition-colors cursor-pointer ${sessionId === s.id ? 'bg-[#172B50] text-white border-[#172B50]' : 'bg-white text-[#172B50] border-[#172B5014] hover:border-[#F4510B]'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-black">{istTime(s.startAt)} – {istTime(s.endAt)}</span>
                {SESSION_STATE[s.status] && <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200">{SESSION_STATE[s.status]}</span>}
              </div>
              <div className="text-xs font-bold mt-0.5">{s.batch.name}</div>
              <div className={`text-[11px] ${sessionId === s.id ? 'opacity-80' : 'opacity-60'}`}>{s.center.name} • {s.program.name}</div>
            </button>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-[#172B5014] shadow-card overflow-hidden min-h-[200px]">
          {!sessionId ? (
            <div className="p-12 text-center text-xs text-[#172B50] opacity-60"><Users className="w-8 h-8 text-[#F4510B] opacity-60 mx-auto mb-2" />Select a session to see its kids.</div>
          ) : rosterQuery.isLoading ? (
            <div className="p-12 text-center text-xs opacity-60">Loading…</div>
          ) : rosterQuery.error ? (
            <div className="p-6 text-xs text-rose-700 flex gap-2"><AlertCircle className="w-4 h-4 shrink-0" />{rosterQuery.error.message}</div>
          ) : (
            <>
              <div className="p-4 border-b border-[#172B5010] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-black text-[#172B50]">{roster.session.batch.name}</div>
                  <div className="text-[11px] text-[#172B50] opacity-60">{roster.session.center.name} • {istTime(roster.session.startAt)} – {istTime(roster.session.endAt)}</div>
                </div>
                <div className="flex gap-2 text-[11px] font-bold">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">{summary.present} present</span>
                  <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200">{summary.absent} absent</span>
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200">{summary.unmarked} not marked</span>
                </div>
              </div>

              {!roster.canMark && roster.lockedReason && (
                <div className="mx-4 mt-4 flex items-start gap-2 p-3 rounded-xl bg-[#FFF4E8] border border-[#F4510B25] text-xs text-[#172B50]"><Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#F4510B]" /><span>{portalRole === 'super_coach' ? 'View only. Attendance is marked by the assigned coach or the Admin.' : roster.lockedReason}</span></div>
              )}

              {roster.rows.length === 0 ? (
                <div className="p-12 text-center text-xs text-[#172B50] opacity-60">No kids are enrolled for this session yet.</div>
              ) : (
                <>
                  {roster.canMark && summary.unmarked > 0 && (
                    <div className="px-4 pt-4 flex gap-2">
                      <button type="button" onClick={() => markAll('PRESENT')} className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer">Mark all unmarked Present</button>
                    </div>
                  )}
                  <ul className="divide-y divide-[#172B5010] mt-2">
                    {roster.rows.map((r) => {
                      const shown = draft[r.childId] || r.status;
                      return (
                        <li key={r.childId} className="px-4 py-3 flex items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-black text-[#172B50]">{r.name}</div>
                            <div className="text-[11px] text-[#172B50] opacity-60">{r.code}{r.overridden ? ' • changed by Admin' : ''}</div>
                          </div>
                          {roster.canMark ? (
                            <div className="flex gap-1.5">
                              <button type="button" onClick={() => setStatus(r, 'PRESENT')} className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${shown === 'PRESENT' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'}`}><CheckCircle2 className="w-3.5 h-3.5" /> Present</button>
                              <button type="button" onClick={() => setStatus(r, 'ABSENT')} className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${shown === 'ABSENT' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'}`}><XCircle className="w-3.5 h-3.5" /> Absent</button>
                            </div>
                          ) : (
                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold border ${STATUS_STYLE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {roster.canMark && (
                    <div className="p-4 border-t border-[#172B5010] space-y-3">
                      {needsReason && <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why are existing marks being changed? (required, kept in the audit trail)..." className={`${field} w-full`} />}
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[11px] text-[#172B50] opacity-60">{changed.length} {changed.length === 1 ? 'change' : 'changes'} to save</span>
                        <button type="button" disabled={busy || changed.length === 0 || (needsReason && reason.trim().length < 3)} onClick={save} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50">Save Attendance</button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
