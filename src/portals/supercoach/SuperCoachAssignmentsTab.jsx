import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, MapPin, UserCheck, UserPlus, X, AlertCircle } from 'lucide-react';
import Modal from '../../components/common/Modal';
import { useSuperCoachAssignApi } from '../../features/scheduling/useSuperCoachAssignApi';
import { ROLE_LABEL, addDaysIso, formatDay, mondayOf } from '../../features/scheduling/sessionAdapter';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import { DateInput } from '../../components/common/DateTimeInputs';
import AppSelect from '../../components/common/AppSelect';

const ROLES = Object.keys(ROLE_LABEL);
const DAYS = [
  { n: 1, label: 'Mon' }, { n: 2, label: 'Tue' }, { n: 3, label: 'Wed' }, { n: 4, label: 'Thu' }, { n: 5, label: 'Fri' }, { n: 6, label: 'Sat' }, { n: 7, label: 'Sun' },
];
const field = 'w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]';
const stamp = (iso) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });

export default function SuperCoachAssignmentsTab() {
  const today = todayLocalIso();
  const [focusDate, setFocusDate] = useState(today);
  const { sessions, loading, loadError, loadAvailability, assign, change, remove } = useSuperCoachAssignApi(focusDate);

  const [centerFilter, setCenterFilter] = useState('All');
  const [batchFilter, setBatchFilter] = useState('All');
  const [onlyOpen, setOnlyOpen] = useState(false);

  const monday = mondayOf(focusDate);
  const sunday = addDaysIso(monday, 6);

  const weekSessions = useMemo(
    () => sessions.filter((s) => s.date >= monday && s.date <= sunday),
    [sessions, monday, sunday],
  );
  const centers = useMemo(() => [...new Set(sessions.map((s) => s.location))].sort(), [sessions]);
  const batches = useMemo(() => {
    const byId = new Map();
    sessions.filter((s) => centerFilter === 'All' || s.location === centerFilter).forEach((s) => byId.set(s.batchId, s.className));
    return [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [sessions, centerFilter]);

  const visible = useMemo(
    () =>
      weekSessions
        .filter((s) => (centerFilter === 'All' || s.location === centerFilter) && (batchFilter === 'All' || s.batchId === batchFilter))
        .filter((s) => !onlyOpen || (s.canChange && s.coaches.length === 0))
        .sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`)),
    [weekSessions, centerFilter, batchFilter, onlyOpen],
  );
  const days = Array.from({ length: 7 }, (_, i) => addDaysIso(monday, i));
  const upcoming = weekSessions.filter((s) => s.canChange);
  const uncovered = upcoming.filter((s) => s.coaches.length === 0).length;

  // Assign dialog
  const [assigning, setAssigning] = useState(null);
  const [options, setOptions] = useState([]);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [form, setForm] = useState({ coachId: '', role: 'COACH_1', scope: 'one', from: '', to: '', weekdays: [] });
  // Change / remove dialog
  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState({ coachId: '', role: '', reason: '' });
  const [busy, setBusy] = useState(false);

  const openAssign = async (session) => {
    setAssigning(session);
    setOptions([]);
    setForm({ coachId: '', role: 'COACH_1', scope: 'one', from: session.date, to: addDaysIso(session.date, 28), weekdays: [] });
    setLoadingOptions(true);
    setOptions(await loadAvailability(session));
    setLoadingOptions(false);
  };
  const openEdit = async (session, coach) => {
    setEditing({ session, coach });
    setEditForm({ coachId: coach.id, role: coach.role, reason: '' });
    setOptions([]);
    setOptions(await loadAvailability(session));
  };

  const chosen = options.find((o) => o.coachId === form.coachId);
  const submitAssign = async (e) => {
    e.preventDefault();
    if (!form.coachId) return;
    setBusy(true);
    const ok = await assign({
      coachId: form.coachId,
      role: form.role,
      session: assigning,
      range: form.scope === 'range' ? { from: form.from, to: form.to, weekdays: form.weekdays } : null,
    });
    setBusy(false);
    if (ok) setAssigning(null);
  };
  const submitChange = async () => {
    if (!editForm.reason.trim()) return;
    const patch = {};
    if (editForm.coachId !== editing.coach.id) patch.coachId = editForm.coachId;
    if (editForm.role !== editing.coach.role) patch.role = editForm.role;
    if (Object.keys(patch).length === 0) return;
    setBusy(true);
    const ok = await change(editing.coach.assignmentId, patch, editForm.reason.trim());
    setBusy(false);
    if (ok) setEditing(null);
  };
  const submitRemove = async () => {
    if (!editForm.reason.trim()) return;
    setBusy(true);
    const ok = await remove(editing.coach.assignmentId, editForm.reason.trim());
    setBusy(false);
    if (ok) setEditing(null);
  };

  const availabilityNote = (o) => (o.onLeave ? 'On leave' : o.busyWith ? `Busy: ${o.busyWith.batchName} at ${stamp(o.busyWith.startAt)}` : o.role ? `Already ${ROLE_LABEL[o.role]}` : 'Free');

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="pb-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172B50] tracking-tight">Class Timetable &amp; Coach Assignment</h1>
        <p className="text-xs sm:text-sm text-[#172B50] opacity-75 mt-0.5">
          Pick the coaches for every session. A coach cannot be booked in two places at the same time. Changes are recorded in the audit trail.
        </p>
      </div>

      {loadError && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Could not load the timetable. {loadError.message}</span>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="bg-[#FFF4E8] border border-[#F4510B25] rounded-2xl px-4 py-2.5">
          <div className="text-[11px] font-bold text-[#172B50]/70">Sessions this week</div>
          <div className="text-2xl font-black text-[#172B50]">{weekSessions.length}</div>
        </div>
        <div className="bg-[#F0FDF4] border border-[#16A34A20] rounded-2xl px-4 py-2.5">
          <div className="text-[11px] font-bold text-[#172B50]/70">Upcoming with a coach</div>
          <div className="text-2xl font-black text-[#172B50]">{upcoming.length - uncovered}</div>
        </div>
        <div className="bg-[#FFF9F5] border border-[#F4510B20] rounded-2xl px-4 py-2.5">
          <div className="text-[11px] font-bold text-[#172B50]/70">Upcoming without a coach</div>
          <div className="text-2xl font-black text-[#F4510B]">{uncovered}</div>
        </div>
      </div>

      <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setFocusDate(addDaysIso(focusDate, -7))} className="p-2 rounded-xl border border-[#172B5018] bg-[#FFF4E8] text-[#172B50] hover:border-[#F4510B] cursor-pointer">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-extrabold text-[#172B50] min-w-[170px] text-center">
            {formatDay(monday).replace(/^\w+, /, '')} – {formatDay(sunday).replace(/^\w+, /, '')}
          </span>
          <button type="button" onClick={() => setFocusDate(addDaysIso(focusDate, 7))} className="p-2 rounded-xl border border-[#172B5018] bg-[#FFF4E8] text-[#172B50] hover:border-[#F4510B] cursor-pointer">
            <ChevronRight className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => setFocusDate(today)} className="px-3 py-1.5 rounded-xl text-xs font-bold text-[#F4510B] bg-[#FFF4E8] border border-[#F4510B25] cursor-pointer">
            This week
          </button>
        </div>
        <AppSelect value={centerFilter} onChange={(e) => { setCenterFilter(e.target.value); setBatchFilter('All'); }} className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]">
          <option value="All">All Locations</option>
          {centers.map((c) => <option key={c} value={c}>{c}</option>)}
        </AppSelect>
        <AppSelect value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)} className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]">
          <option value="All">All Batches</option>
          {batches.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </AppSelect>
        <label className="flex items-center gap-2 text-xs font-bold text-[#172B50] cursor-pointer">
          <input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} />
          Only sessions without a coach
        </label>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-10 text-center text-xs text-[#172B50] opacity-65">Loading…</div>
      ) : visible.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-[#172B5026] p-10 text-center">
          <CalendarDays className="w-9 h-9 text-[#F4510B] opacity-60 mx-auto mb-2" />
          <p className="text-xs font-bold text-[#172B50]">No sessions to show for this week</p>
        </div>
      ) : (
        <div className="space-y-4">
          {days.map((day) => {
            const items = visible.filter((s) => s.date === day);
            if (items.length === 0) return null;
            return (
              <div key={day} className="bg-white rounded-2xl border border-[#172B5014] shadow-card overflow-hidden">
                <div className="px-5 py-2.5 bg-[#FFF4E8] border-b border-[#172B5012] text-xs font-extrabold text-[#172B50] uppercase tracking-wider">{formatDay(day)}</div>
                <div className="divide-y divide-[#172B5010]">
                  {items.map((s) => (
                    <div key={s.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-[#FFF4E8] text-[#F4510B]">
                            <MapPin className="w-2.5 h-2.5" /> {s.location}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-[#172B500D] text-[#172B50]">{s.program}</span>
                          {s.status !== 'Scheduled' && <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200">{s.status}</span>}
                        </div>
                        <h4 className="text-sm font-extrabold text-[#172B50]">{s.className}</h4>
                        <p className="text-[11px] text-[#172B50] opacity-70 flex items-center gap-1"><Clock className="w-3 h-3" /> {s.startTime} - {s.endTime}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {s.coaches.map((c) => (
                          <button
                            key={c.assignmentId}
                            type="button"
                            disabled={!s.canChange}
                            onClick={() => openEdit(s, c)}
                            title={s.canChange ? 'Change or remove' : 'This session can no longer be changed'}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-50 text-sky-800 border border-sky-200 hover:border-[#F4510B] disabled:cursor-default cursor-pointer"
                          >
                            <UserCheck className="w-3 h-3" /> {c.name} <span className="opacity-60">({c.roleLabel})</span>
                          </button>
                        ))}
                        {s.coaches.length === 0 && <span className="text-[11px] font-semibold text-[#172B50]/60">No coach yet</span>}
                        {s.canChange && (
                          <button type="button" onClick={() => openAssign(s)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer">
                            <UserPlus className="w-3.5 h-3.5" /> Assign Coach
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Assign */}
      <Modal
        isOpen={Boolean(assigning)}
        onClose={() => setAssigning(null)}
        title="Assign Coach"
        subtitle={assigning ? `${assigning.className} • ${formatDay(assigning.date)} • ${assigning.startTime}` : ''}
        maxWidth="max-w-xl"
      >
        <form onSubmit={submitAssign} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#172B50] mb-1">Coach *</label>
            <AppSelect required value={form.coachId} onChange={(e) => setForm({ ...form, coachId: e.target.value })} className={field}>
              <option value="">{loadingOptions ? 'Loading coaches…' : 'Select a coach'}</option>
              {options.map((o) => (
                <option key={o.coachId} value={o.coachId} disabled={o.onLeave || Boolean(o.busyWith)}>
                  {o.name} ({o.code}) — {availabilityNote(o)}
                </option>
              ))}
            </AppSelect>
            {chosen?.role && <p className="text-[11px] text-amber-700 mt-1">This coach is already on this session, so nothing changes for it.</p>}
          </div>

          <div>
            <label className="block text-xs font-bold text-[#172B50] mb-1">Role</label>
            <AppSelect value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={field}>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </AppSelect>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-[#172B50]">Apply to</label>
            <div className="flex gap-2">
              {[['one', 'This session only'], ['range', 'Every session of this batch in a date range']].map(([v, label]) => (
                <button key={v} type="button" onClick={() => setForm({ ...form, scope: v })} className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${form.scope === v ? 'bg-[#172B50] text-white border-[#172B50]' : 'bg-[#FFF4E8] text-[#172B50] border-[#172B501F]'}`}>
                  {label}
                </button>
              ))}
            </div>
            {form.scope === 'range' && (
              <div className="space-y-2 p-3 rounded-xl bg-[#FFF4E8]/60 border border-[#172B500D]">
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] font-bold text-[#172B50]">From<DateInput required value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} className={`${field} mt-1`} /></label>
                  <label className="text-[11px] font-bold text-[#172B50]">To<DateInput required value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} className={`${field} mt-1`} /></label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {DAYS.map((d) => {
                    const on = form.weekdays.includes(d.n);
                    return (
                      <button key={d.n} type="button" onClick={() => setForm({ ...form, weekdays: on ? form.weekdays.filter((x) => x !== d.n) : [...form.weekdays, d.n] })} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${on ? 'bg-[#F4510B] text-white border-[#F4510B]' : 'bg-white text-[#172B50] border-[#172B501F]'}`}>
                        {d.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#172B50]/65">No day picked means every session day of the batch. If the coach is busy on any one of them, nothing is assigned.</p>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button type="button" onClick={() => setAssigning(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy || !form.coachId} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50">Assign</button>
          </div>
        </form>
      </Modal>

      {/* Change / remove */}
      <Modal
        isOpen={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Change or Remove Coach"
        subtitle={editing ? `${editing.session.className} • ${formatDay(editing.session.date)} • ${editing.session.startTime}` : ''}
        maxWidth="max-w-xl"
      >
        {editing && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Coach</label>
                <AppSelect value={editForm.coachId} onChange={(e) => setEditForm({ ...editForm, coachId: e.target.value })} className={field}>
                  {options.length === 0 && <option value={editing.coach.id}>{editing.coach.name}</option>}
                  {options.map((o) => (
                    <option key={o.coachId} value={o.coachId} disabled={o.coachId !== editing.coach.id && (o.onLeave || Boolean(o.busyWith) || Boolean(o.role))}>
                      {o.name} — {o.coachId === editing.coach.id ? 'Current' : availabilityNote(o)}
                    </option>
                  ))}
                </AppSelect>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Role</label>
                <AppSelect value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value })} className={field}>
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </AppSelect>
              </div>
            </div>
            <textarea rows={2} value={editForm.reason} onChange={(e) => setEditForm({ ...editForm, reason: e.target.value })} placeholder="Reason (required, recorded in the audit trail)..." className={field} />
            <div className="flex justify-between gap-2 pt-3 border-t border-[#172B5014]">
              <button type="button" disabled={busy || !editForm.reason.trim()} onClick={submitRemove} className="inline-flex items-center gap-1 px-4 py-2 rounded-xl text-xs font-extrabold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer disabled:opacity-50">
                <X className="w-3.5 h-3.5" /> Remove from session
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Close</button>
                <button
                  type="button"
                  disabled={busy || !editForm.reason.trim() || (editForm.coachId === editing.coach.id && editForm.role === editing.coach.role)}
                  onClick={submitChange}
                  className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50"
                >
                  Save Change
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
