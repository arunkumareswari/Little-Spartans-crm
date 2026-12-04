import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  Calendar as CalendarIcon,
  CalendarDays,
  Clock,
  MapPin,
  XCircle,
  AlertCircle,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  List,
  Columns,
  MoreVertical,
  Eye,
  Layers,
  RotateCw,
  Lock,
} from 'lucide-react';
import Modal from '../../../components/common/Modal';
import { useClassSchedulesApi } from '../../../features/scheduling/useClassSchedulesApi';
import { addDaysIso, formatDay, mondayOf, monthCells, weekdayName } from '../../../features/scheduling/sessionAdapter';
import { todayLocalIso } from '../../../features/scheduling/batchAdapter';

const MON_FIRST_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const badgeClass = (status) => {
  switch (status) {
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Cancelled':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'Holiday':
    case 'Rescheduled':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    default:
      return 'bg-sky-50 text-sky-700 border-sky-200';
  }
};

const inputCls = 'w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]';
const menuItemCls =
  'w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] transition-colors text-left cursor-pointer';

function CoachLine({ sch }) {
  if (sch.coaches.length === 0) return <span className="font-semibold text-[#172B50]/60">No coach assigned yet</span>;
  return (
    <span className="font-semibold">
      {sch.coaches.map((c) => `${c.name} (${c.roleLabel})`).join(' • ')}
    </span>
  );
}

export default function ClassSchedulesPage() {
  const todayYmd = todayLocalIso();
  const [viewMode, setViewMode] = useState('all_schedules');
  const [focusDate, setFocusDate] = useState(todayYmd);
  const { sessions, loading, loadError, cancel, reschedule, loadDetail } = useClassSchedulesApi(focusDate);

  const [locationFilter, setLocationFilter] = useState('All');
  const [programFilter, setProgramFilter] = useState('All');
  const [coachFilter, setCoachFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const [menuId, setMenuId] = useState(null);
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menuId) return undefined;
    const outside = (e) => menuRef.current && !menuRef.current.contains(e.target) && setMenuId(null);
    const esc = (e) => e.key === 'Escape' && setMenuId(null);
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', esc);
    };
  }, [menuId]);

  // Cancel / reschedule / view dialogs
  const [cancelling, setCancelling] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [grantCredit, setGrantCredit] = useState(false);
  const [moving, setMoving] = useState(null);
  const [moveForm, setMoveForm] = useState({ date: '', startTime: '', endTime: '', reason: '' });
  const [viewing, setViewing] = useState(null);
  const [detail, setDetail] = useState(null);
  const [busy, setBusy] = useState(false);

  const locations = useMemo(() => [...new Set(sessions.map((s) => s.location))].sort(), [sessions]);
  const programs = useMemo(() => [...new Set(sessions.map((s) => s.program))].sort(), [sessions]);
  const coachOptions = useMemo(() => {
    const byId = new Map();
    sessions.forEach((s) => s.coaches.forEach((c) => byId.set(c.id, c.name)));
    return [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [sessions]);

  const filtered = useMemo(
    () =>
      sessions
        .filter(
          (s) =>
            (locationFilter === 'All' || s.location === locationFilter) &&
            (programFilter === 'All' || s.program === programFilter) &&
            (coachFilter === 'All' || s.coaches.some((c) => c.id === coachFilter)) &&
            (statusFilter === 'All' || s.status === statusFilter),
        )
        .sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`)),
    [sessions, locationFilter, programFilter, coachFilter, statusFilter],
  );

  const weekDates = useMemo(() => {
    const monday = mondayOf(focusDate);
    return MON_FIRST_DAYS.map((dayName, i) => {
      const ymd = addDaysIso(monday, i);
      return { dayName, ymd, label: `${ymd.slice(8)} ${formatDay(ymd).split(' ')[2]}` };
    });
  }, [focusDate]);
  const calendar = useMemo(() => monthCells(focusDate), [focusDate]);
  const dailySchedules = filtered.filter((s) => s.date === focusDate);
  const shift = (days) => setFocusDate(addDaysIso(focusDate, days));

  const openCancel = (s) => {
    setMenuId(null);
    setCancelling(s);
    setCancelReason('');
    setGrantCredit(false);
  };
  const openMove = (s) => {
    setMenuId(null);
    setMoving(s);
    setMoveForm({ date: s.date, startTime: s.startTime, endTime: s.endTime, reason: '' });
  };
  const openView = async (s) => {
    setMenuId(null);
    setViewing(s);
    setDetail(null);
    setDetail(await loadDetail(s));
  };

  const confirmCancel = async () => {
    if (!cancelReason.trim()) return;
    setBusy(true);
    const ok = await cancel(cancelling, { reason: cancelReason.trim(), grantCompCredit: grantCredit });
    setBusy(false);
    if (ok) setCancelling(null);
  };
  const confirmMove = async () => {
    if (!moveForm.date || !moveForm.startTime || !moveForm.reason.trim()) return;
    setBusy(true);
    const ok = await reschedule(moving, { ...moveForm, reason: moveForm.reason.trim() });
    setBusy(false);
    if (ok) setMoving(null);
  };

  /** The three-dot menu of one session. */
  const renderMenu = (sch, topClass) =>
    menuId === sch.id && (
      <div
        ref={menuRef}
        className={`absolute right-0 ${topClass} z-50 w-52 bg-white rounded-2xl shadow-xl border border-[#172B501A] py-1.5 animate-in fade-in zoom-in-95 duration-150`}
      >
        <button type="button" onClick={() => openView(sch)} className={menuItemCls}>
          <Eye className="w-3.5 h-3.5 shrink-0 text-[#172B50]/70" />
          <span>View Class</span>
        </button>
        {sch.canChange && (
          <>
            <button type="button" onClick={() => openMove(sch)} className={menuItemCls}>
              <RotateCw className="w-3.5 h-3.5 shrink-0 text-[#F4510B]" />
              <span>Reschedule Session</span>
            </button>
            <button
              type="button"
              onClick={() => openCancel(sch)}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 transition-colors text-left cursor-pointer border-t border-[#172B500C] mt-1 pt-2"
            >
              <XCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
              <span>Cancel Class</span>
            </button>
          </>
        )}
      </div>
    );

  const menuButton = (sch, small) => (
    <div className="relative">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setMenuId(menuId === sch.id ? null : sch.id);
        }}
        title="Class session actions"
        className={`${small ? 'p-1 rounded-lg' : 'p-1.5 rounded-xl'} border transition-colors cursor-pointer ${
          menuId === sch.id ? 'bg-[#172B50] text-white border-[#172B50]' : 'bg-white text-[#172B50] border-[#172B5015] hover:border-[#F4510B]'
        }`}
      >
        <MoreVertical className={small ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
      </button>
      {renderMenu(sch, small ? 'top-7' : 'top-9')}
    </div>
  );

  const note = (sch) =>
    (sch.holidayLabel || sch.cancelReason) && (
      <div className="col-span-2 text-[11px] text-[#172B50]/75 bg-[#FFF4E8]/40 p-1.5 rounded-lg italic">
        {sch.holidayLabel || sch.cancelReason}
      </div>
    );

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-[#172B5012] shadow-card">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F4510B]">
          <Clock className="w-3.5 h-3.5" /> Module 3 • Timetable
        </div>
        <h2 className="text-xl font-extrabold text-[#172B50] tracking-tight mt-0.5">Class Schedules (Daily, Weekly & Calendar)</h2>
        <p className="text-xs text-[#172B50] opacity-70 mt-0.5">
          Sessions are generated from each Training Batch. Here you can cancel or reschedule a single session; its coaches and parents follow.
        </p>
        <div className="mt-3 flex items-start gap-2 p-3 rounded-xl bg-[#FFF4E8] border border-[#F4510B25] text-xs text-[#172B50]">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#F4510B]" />
          <span>To add or change recurring sessions, edit the batch under Training Batches. Coaches are assigned by the Super Coach.</span>
        </div>
      </div>

      {loadError && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Could not load the timetable. {loadError.message}</span>
        </div>
      )}

      {/* Filters + View Switcher */}
      <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-[#FFF4E8] p-1 rounded-xl border border-[#172B5014] overflow-x-auto">
            {[
              { id: 'all_schedules', label: 'All Schedules', icon: Layers },
              { id: 'daily', label: 'Daily View', icon: List },
              { id: 'weekly', label: 'Weekly View', icon: Columns },
              { id: 'calendar', label: 'Calendar View', icon: CalendarDays },
            ].map((mode) => {
              const Icon = mode.icon;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setViewMode(mode.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    viewMode === mode.id ? 'bg-[#172B50] text-white shadow-xs' : 'text-[#172B50] opacity-75 hover:opacity-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {mode.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => shift(viewMode === 'daily' ? -1 : viewMode === 'weekly' ? -7 : -30)}
              className="p-2 rounded-xl border border-[#172B5018] bg-[#FFF4E8] text-[#172B50] hover:border-[#F4510B] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="date"
              value={focusDate}
              onChange={(e) => setFocusDate(e.target.value || todayYmd)}
              className="px-3 py-1.5 text-xs font-bold rounded-xl border border-[#172B501A] bg-white text-[#172B50]"
            />
            <button
              type="button"
              onClick={() => shift(viewMode === 'daily' ? 1 : viewMode === 'weekly' ? 7 : 30)}
              className="p-2 rounded-xl border border-[#172B5018] bg-[#FFF4E8] text-[#172B50] hover:border-[#F4510B] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setFocusDate(todayYmd)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold text-[#F4510B] bg-[#FFF4E8] border border-[#F4510B25] cursor-pointer"
            >
              Today
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-[#172B5010]">
          <select value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)} className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]">
            <option value="All">All Locations</option>
            {locations.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          <select value={programFilter} onChange={(e) => setProgramFilter(e.target.value)} className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]">
            <option value="All">All Programs</option>
            {programs.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          <select value={coachFilter} onChange={(e) => setCoachFilter(e.target.value)} className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]">
            <option value="All">All Coaches</option>
            {coachOptions.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]">
            <option value="All">All Statuses</option>
            <option value="Scheduled">Scheduled</option>
            <option value="Holiday">Holiday</option>
            <option value="Rescheduled">Rescheduled</option>
            <option value="Cancelled">Cancelled</option>
            <option value="Completed">Completed</option>
          </select>
        </div>
      </div>

      {/* ALL SCHEDULES (this month and week around the focus date) */}
      {viewMode === 'all_schedules' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] shadow-card overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#172B5012] flex items-center gap-2.5 bg-[#FFF4E8]/50">
            <span className="w-2.5 h-5 rounded-full bg-[#F4510B]" />
            <div>
              <h3 className="text-sm sm:text-base font-black text-[#172B50]">Master Class Timetable across All Centers</h3>
              <p className="text-[11px] text-[#172B50]/65">{calendar.label} ({filtered.length} Sessions). Use the arrows to see other months.</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[#172B50]">
              <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider text-[#172B50]">
                <tr>
                  <th className="py-3 px-4">Class / Batch</th>
                  <th className="py-3 px-3">Location</th>
                  <th className="py-3 px-3">Assigned Coach</th>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Time</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172B5010]">
                {loading ? (
                  <tr><td colSpan={7} className="py-12 text-center text-xs opacity-60">Loading…</td></tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-xs opacity-60">
                      No sessions found. Sessions appear once a Training Batch is created.
                    </td>
                  </tr>
                ) : (
                  filtered.map((s) => (
                    <tr key={s.id} className="hover:bg-[#FFF4E8]/40 transition-colors">
                      <td className="py-3.5 px-4 font-bold">
                        <span className="text-sm font-black text-[#172B50] block">{s.className}</span>
                        <span className="text-[11px] opacity-60">{s.program}</span>
                      </td>
                      <td className="py-3.5 px-3 font-bold text-[#F4510B]">{s.location}</td>
                      <td className="py-3.5 px-3"><CoachLine sch={s} /></td>
                      <td className="py-3.5 px-3 text-xs">{s.date}</td>
                      <td className="py-3.5 px-3 font-mono font-bold text-xs">{s.startTime} - {s.endTime}</td>
                      <td className="py-3.5 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${badgeClass(s.status)}`}>{s.status}</span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => openView(s)}
                            className="px-2 py-1 rounded-lg text-xs font-bold bg-[#FFF4E8] text-[#172B50] hover:text-[#F4510B] border border-[#172B5015] hover:border-[#F4510B30] transition-colors cursor-pointer flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3 text-[#172B50]" />
                            <span>View</span>
                          </button>
                          {s.canChange && (
                            <>
                              <button
                                type="button"
                                onClick={() => openMove(s)}
                                className="px-2 py-1 rounded-lg text-xs font-bold bg-[#FFF4E8] text-[#F4510B] hover:bg-[#F4510B] hover:text-white border border-[#F4510B30] transition-colors cursor-pointer flex items-center gap-1"
                              >
                                <RotateCw className="w-3 h-3" />
                                <span>Reschedule</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openCancel(s)}
                                className="px-2 py-1 rounded-lg text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition-colors cursor-pointer flex items-center gap-1"
                              >
                                <XCircle className="w-3 h-3" />
                                <span>Cancel</span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DAILY */}
      {viewMode === 'daily' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-card space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-[#172B50]">
              Daily Timetable — {weekdayName(focusDate)} ({formatDay(focusDate)})
            </h3>
            <span className="text-xs font-bold text-[#F4510B]">{dailySchedules.length} sessions</span>
          </div>

          {dailySchedules.length === 0 ? (
            <div className="p-8 rounded-2xl border border-dashed border-[#172B5020] text-center">
              <p className="text-xs font-bold text-[#172B50] opacity-70">No class sessions on {focusDate}.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {dailySchedules.map((sch) => (
                <div key={sch.id} className="relative p-4 rounded-2xl border bg-[#FFF4E8]/40 border-[#172B5015] space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-[#172B50] text-white">{sch.location}</span>
                        <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-white text-[#F4510B] border border-[#F4510B25]">{sch.program}</span>
                      </div>
                      <h4 className="text-sm font-extrabold text-[#172B50] mt-1.5">{sch.className}</h4>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${badgeClass(sch.status)}`}>{sch.status}</span>
                      {menuButton(sch, false)}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs text-[#172B50]">
                    <span className="flex items-center gap-1.5 font-semibold">
                      <Clock className="w-3.5 h-3.5 text-[#F4510B]" />
                      {sch.startTime} - {sch.endTime}
                    </span>
                    <span className="flex items-center gap-1.5 font-semibold">
                      <MapPin className="w-3.5 h-3.5 text-[#F4510B]" />
                      {sch.location}
                    </span>
                    <span className="flex items-center gap-1.5 col-span-2">
                      <UserCheck className="w-3.5 h-3.5 text-[#172B50]" />
                      <CoachLine sch={sch} />
                    </span>
                    {note(sch)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* WEEKLY */}
      {viewMode === 'weekly' && (
        <div className="overflow-x-auto pb-4 no-scrollbar">
          <div className="grid grid-cols-7 gap-3 min-w-[1180px]">
            {weekDates.map((col) => {
              const items = filtered.filter((s) => s.date === col.ymd);
              const active = col.ymd === focusDate;
              return (
                <div
                  key={col.ymd}
                  className={`bg-white rounded-2xl border p-3 shadow-card flex flex-col min-h-[520px] max-h-[760px] transition-all ${
                    active ? 'border-2 border-[#F4510B] ring-2 ring-[#F4510B]/15' : 'border-[#172B5014] hover:border-[#172B5025]'
                  }`}
                >
                  <div className="sticky top-0 bg-white z-10 pb-2.5 mb-2.5 border-b border-[#172B5010]">
                    <p className={`text-xs font-black tracking-tight ${active ? 'text-[#F4510B]' : 'text-[#172B50]'}`}>{col.dayName}</p>
                    <p className="text-[10.5px] font-semibold text-[#172B50]/60 mt-0.5">{col.label}</p>
                  </div>
                  {items.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center text-xs font-medium text-[#172B50]/40 text-center px-2 py-12 select-none">No sessions</div>
                  ) : (
                    <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 no-scrollbar">
                      {items.map((sch) => (
                        <div key={sch.id} className="relative p-3 rounded-xl border text-[11px] bg-[#FFF9F5] border-[#F4510B22] hover:border-[#F4510B45] space-y-2">
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex items-center gap-1.5 text-xs font-black text-[#F4510B] tracking-tight whitespace-nowrap">
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                              <span>{sch.startTime} – {sch.endTime}</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-black border ${badgeClass(sch.status)}`}>{sch.status}</span>
                              {menuButton(sch, true)}
                            </div>
                          </div>
                          <p className="font-extrabold text-[#172B50] text-xs">{sch.className}</p>
                          <p className="text-[#172B50]/70 font-semibold">{sch.location} • {sch.program}</p>
                          <p className="text-[#172B50]"><CoachLine sch={sch} /></p>
                          {(sch.holidayLabel || sch.cancelReason) && <p className="italic text-[#172B50]/70">{sch.holidayLabel || sch.cancelReason}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* CALENDAR */}
      {viewMode === 'calendar' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-card space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-[#172B50] flex items-center gap-2">
              <CalendarIcon className="w-4 h-4 text-[#F4510B]" />
              {calendar.label}
            </h3>
            <span className="text-[11px] font-semibold text-[#172B50] opacity-65">Click any date to open it in Daily View</span>
          </div>
          <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-extrabold text-[#172B50] opacity-70">
            {MON_FIRST_DAYS.map((d) => (
              <div key={d} className="py-1">{d.slice(0, 3)}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {calendar.cells.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} className="min-h-[86px] rounded-xl bg-slate-50/60" />;
              const items = filtered.filter((s) => s.date === cell.iso);
              return (
                <div
                  key={cell.iso}
                  onClick={() => {
                    setFocusDate(cell.iso);
                    setViewMode('daily');
                  }}
                  className={`min-h-[86px] p-2 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                    cell.iso === focusDate ? 'border-[#F4510B] bg-[#FFF4E8]' : 'border-[#172B5012] bg-white hover:border-[#F4510B55]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[#172B50]">{cell.day}</span>
                    {items.length > 0 && <span className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold bg-[#F4510B] text-white">{items.length}</span>}
                  </div>
                  <div className="space-y-1 mt-1">
                    {items.slice(0, 2).map((s) => (
                      <div key={s.id} className="truncate px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#172B50] text-white" title={`${s.startTime} ${s.className} (${s.location})`}>
                        {s.startTime} {s.className}
                      </div>
                    ))}
                    {items.length > 2 && <div className="text-[9px] font-bold text-[#F4510B]">+{items.length - 2} more</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Cancel */}
      <Modal
        isOpen={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        title="Cancel Class Session"
        subtitle={cancelling ? `${cancelling.className} • ${cancelling.date} • ${cancelling.startTime}` : ''}
      >
        <div className="space-y-4">
          <textarea
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Reason for cancellation (required, parents and coaches are notified)..."
            className={inputCls}
          />
          <label className="flex items-center gap-2 text-xs font-semibold text-[#172B50] cursor-pointer">
            <input type="checkbox" checked={grantCredit} onChange={(e) => setGrantCredit(e.target.checked)} />
            Give enrolled children a make-up credit
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCancelling(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">
              Keep Session
            </button>
            <button
              type="button"
              disabled={busy || !cancelReason.trim()}
              onClick={confirmCancel}
              className="px-4 py-2 rounded-xl text-xs font-extrabold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Confirm Cancellation
            </button>
          </div>
        </div>
      </Modal>

      {/* Reschedule */}
      <Modal
        isOpen={Boolean(moving)}
        onClose={() => setMoving(null)}
        title="Reschedule Class Session"
        subtitle={moving ? `${moving.className} • ${moving.date} • ${moving.startTime}` : ''}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            <label className="text-[11px] font-bold text-[#172B50] col-span-3 sm:col-span-1">
              New date
              <input type="date" value={moveForm.date} onChange={(e) => setMoveForm({ ...moveForm, date: e.target.value })} className={`${inputCls} mt-1`} />
            </label>
            <label className="text-[11px] font-bold text-[#172B50]">
              Start
              <input type="time" value={moveForm.startTime} onChange={(e) => setMoveForm({ ...moveForm, startTime: e.target.value })} className={`${inputCls} mt-1`} />
            </label>
            <label className="text-[11px] font-bold text-[#172B50]">
              End
              <input type="time" value={moveForm.endTime} onChange={(e) => setMoveForm({ ...moveForm, endTime: e.target.value })} className={`${inputCls} mt-1`} />
            </label>
          </div>
          <textarea
            rows={2}
            value={moveForm.reason}
            onChange={(e) => setMoveForm({ ...moveForm, reason: e.target.value })}
            placeholder="Reason for rescheduling (required)..."
            className={inputCls}
          />
          <p className="text-[11px] text-[#172B50]/70">Its coaches move with it. A coach who is busy at the new time is dropped and the Super Coach must pick someone else.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMoving(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">
              Close
            </button>
            <button
              type="button"
              disabled={busy || !moveForm.date || !moveForm.startTime || !moveForm.reason.trim()}
              onClick={confirmMove}
              className="px-4 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Confirm Reschedule
            </button>
          </div>
        </div>
      </Modal>

      {/* View */}
      <Modal
        isOpen={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing ? `Class Details: ${viewing.className}` : 'Class Details'}
        subtitle={viewing ? `${viewing.location} • ${formatDay(viewing.date)} • ${viewing.startTime} - ${viewing.endTime}` : ''}
        maxWidth="max-w-2xl"
      >
        {viewing && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 rounded-2xl bg-[#FFF4E8]/60 border border-[#172B5012] text-xs">
              <div><span className="text-[10px] text-[#172B50]/60 font-semibold block">Program</span><span className="font-extrabold text-[#F4510B]">{viewing.program}</span></div>
              <div><span className="text-[10px] text-[#172B50]/60 font-semibold block">Location</span><span className="font-extrabold text-[#172B50]">{viewing.location}</span></div>
              <div><span className="text-[10px] text-[#172B50]/60 font-semibold block">Batch</span><span className="font-extrabold text-[#172B50]">{viewing.className}</span></div>
              <div><span className="text-[10px] text-[#172B50]/60 font-semibold block">Status</span><span className="font-extrabold text-[#172B50]">{viewing.status}</span></div>
            </div>

            <div className="space-y-2 p-3.5 rounded-2xl bg-white border border-[#172B5014]">
              <h4 className="text-xs font-black text-[#172B50] flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-[#F4510B]" />
                Coach Faculty Assignment
              </h4>
              {viewing.coaches.length === 0 ? (
                <p className="text-xs text-[#172B50]/65">No coach has been assigned to this session yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {viewing.coaches.map((c) => (
                    <div key={`${c.id}-${c.role}`} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] text-slate-500 font-semibold block">{c.roleLabel}</span>
                      <span className="font-extrabold text-[#172B50]">{c.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {(viewing.holidayLabel || viewing.cancelReason) && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                {viewing.holidayLabel || `Cancelled: ${viewing.cancelReason}`}
                {viewing.compCreditGranted && ' • make-up credit given'}
              </div>
            )}

            {detail?.rescheduledTo && (
              <p className="text-xs text-[#172B50]">Moved to {formatDay(detail.rescheduledTo.sessionDate)}.</p>
            )}
            {detail?.rescheduledFrom && (
              <p className="text-xs text-[#172B50]">Moved from {formatDay(detail.rescheduledFrom.sessionDate)}.</p>
            )}

            <div className="flex justify-end">
              <button type="button" onClick={() => setViewing(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
