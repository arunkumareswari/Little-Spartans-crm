import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CalendarOff, CheckCircle2, Plus, Undo2, XCircle } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import Modal from '../../components/common/Modal';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import { formatDay } from '../../features/scheduling/sessionAdapter';
import { cancelCoachLeave, decideCoachLeave, listCoachLeaves, requestCoachLeave, resubmitCoachLeave, reviewCoachLeave } from '../../services/coachLeaves';

const STATUS = {
  PENDING_SUPER_COACH: { label: 'Pending Super Coach', style: 'bg-amber-50 text-amber-700 border-amber-200' },
  RETURNED: { label: 'Returned for Correction', style: 'bg-orange-50 text-orange-700 border-orange-200' },
  REJECTED_BY_SUPER_COACH: { label: 'Rejected by Super Coach', style: 'bg-rose-50 text-rose-700 border-rose-200' },
  PENDING_ADMIN: { label: 'Pending Admin', style: 'bg-blue-50 text-blue-700 border-blue-200' },
  APPROVED: { label: 'Approved', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  REJECTED: { label: 'Rejected', style: 'bg-rose-50 text-rose-700 border-rose-200' },
  CANCELLED: { label: 'Cancelled', style: 'bg-slate-100 text-slate-600 border-slate-200' },
};
const field = 'w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]';
const range = (l) => (l.dateFrom === l.dateTo ? formatDay(l.dateFrom) : `${formatDay(l.dateFrom)} – ${formatDay(l.dateTo)}`);
const blank = () => ({ leaveType: 'FULL_DAY', half: 'MORNING', dateFrom: todayLocalIso(), dateTo: todayLocalIso(), reason: '' });

/**
 * Coach leave screen for all three portals. `mode`: 'coach' (own leave, request / edit / cancel), 'super_coach' (first review),
 * 'admin' (final decision). The server enforces who may do what; this screen only offers the actions that fit.
 */
export default function CoachLeaveRequestsManager({ mode = 'coach' }) {
  const { addToast } = useCrm();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['coach-leaves'], queryFn: () => listCoachLeaves() });
  const leaves = useMemo(() => query.data || [], [query.data]);

  const [tab, setTab] = useState(mode === 'super_coach' ? 'PENDING_SUPER_COACH' : mode === 'admin' ? 'PENDING_ADMIN' : 'ALL');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null); // request or edit form
  const [editing, setEditing] = useState(null);
  const [action, setAction] = useState(null); // { leave, decision }
  const [comment, setComment] = useState('');

  const visible = leaves.filter((l) => tab === 'ALL' || l.status === tab);
  const count = (s) => leaves.filter((l) => l.status === s).length;
  const tabs = [['ALL', 'All'], ...(mode === 'admin' ? [['PENDING_ADMIN', 'To Decide']] : mode === 'super_coach' ? [['PENDING_SUPER_COACH', 'To Review']] : [['PENDING_SUPER_COACH', 'Pending'], ['RETURNED', 'Returned']]), ['APPROVED', 'Approved'], ['REJECTED', 'Rejected']];

  const run = async (call, message) => {
    setBusy(true);
    try {
      const result = await call();
      await qc.invalidateQueries({ queryKey: ['coach-leaves'] });
      addToast(message(result), 'success');
      return true;
    } catch (error) {
      addToast(error.message || 'Something went wrong. Please try again.', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openRequest = (leave = null) => {
    setEditing(leave);
    setForm(leave ? { leaveType: leave.leaveType, half: leave.half || 'MORNING', dateFrom: leave.dateFrom, dateTo: leave.dateTo, reason: leave.reason } : blank());
  };
  const submitForm = async (e) => {
    e.preventDefault();
    const body = { dateFrom: form.dateFrom, dateTo: form.leaveType === 'HALF_DAY' ? form.dateFrom : form.dateTo, leaveType: form.leaveType, ...(form.leaveType === 'HALF_DAY' ? { half: form.half } : {}), reason: form.reason.trim() };
    const ok = await run(() => (editing ? resubmitCoachLeave(editing.id, body) : requestCoachLeave(body)), () => (editing ? 'Leave request updated and sent again.' : 'Leave request sent to the Super Coach.'));
    if (ok) setForm(null);
  };
  const submitAction = async () => {
    const { leave, decision } = action;
    const ok = await run(
      () => (mode === 'admin' ? decideCoachLeave(leave.id, { decision, comment: comment.trim() || undefined }) : reviewCoachLeave(leave.id, { decision, comment: comment.trim() || undefined })),
      (r) => (r?.conflicts ? `Approved. ${r.conflicts} class assignment${r.conflicts === 1 ? '' : 's'} already fall in this leave: reassign them.` : 'Done.'),
    );
    if (ok) setAction(null);
  };
  const needsComment = action && action.decision !== 'RECOMMEND' && action.decision !== 'APPROVE';
  const cancelLeave = (l) => run(() => cancelCoachLeave(l.id), () => 'Leave request cancelled.');

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="bg-white p-5 rounded-2xl border border-[#172B5012] shadow-card flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F4510B]"><CalendarOff className="w-3.5 h-3.5" /> Coach Leave</div>
          <h2 className="text-xl font-extrabold text-[#172B50] tracking-tight mt-0.5">{mode === 'coach' ? 'My Leave Requests' : 'Coach Leave Requests'}</h2>
          <p className="text-xs text-[#172B50] opacity-70 mt-0.5">
            {mode === 'coach' ? 'The Super Coach reviews your request first, then the Admin approves it.' : mode === 'super_coach' ? 'Recommend a request to the Admin, send it back for correction, or reject it.' : 'Approve or reject the requests the Super Coach recommended. Approved leave keeps the coach off the class assignment list.'}
          </p>
        </div>
        {mode === 'coach' && (
          <button type="button" onClick={() => openRequest()} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F4510B] text-white text-xs font-extrabold hover:bg-[#d84306] cursor-pointer"><Plus className="w-4 h-4" /> Request Leave</button>
        )}
      </div>

      {query.error && <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /><span>Could not load leave requests. {query.error.message}</span></div>}

      <div className="flex flex-wrap gap-1 bg-[#FFF4E8] p-1 rounded-xl border border-[#172B5014] w-fit">
        {tabs.map(([id, label]) => {
          const n = id === 'ALL' ? leaves.length : count(id);
          return <button key={id} type="button" onClick={() => setTab(id)} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${tab === id ? 'bg-[#172B50] text-white' : 'text-[#172B50] opacity-75 hover:opacity-100'}`}>{label} ({n})</button>;
        })}
      </div>

      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-[#172B50]">
            <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider">
              <tr>{mode !== 'coach' && <th className="py-3 px-4">Coach</th>}<th className="py-3 px-4">Dates</th><th className="py-3 px-3">Type</th><th className="py-3 px-3">Reason</th><th className="py-3 px-3 text-center">Status</th><th className="py-3 px-4 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-[#172B5010]">
              {query.isLoading ? <tr><td colSpan={6} className="py-12 text-center opacity-60">Loading…</td></tr> : visible.length === 0 ? <tr><td colSpan={6} className="py-12 text-center opacity-60">No leave requests here.</td></tr> : visible.map((l) => (
                <tr key={l.id} className="hover:bg-[#FFF4E8]/40 align-top">
                  {mode !== 'coach' && <td className="py-3.5 px-4 font-black">{l.coach.name}<span className="block text-[11px] font-normal opacity-60">{l.coach.code}</span></td>}
                  <td className="py-3.5 px-4 font-bold">{range(l)}</td>
                  <td className="py-3.5 px-3">{l.leaveType === 'HALF_DAY' ? `Half day (${l.half === 'MORNING' ? 'morning' : 'evening'})` : 'Full day'}</td>
                  <td className="py-3.5 px-3 max-w-[260px]">{l.reason}{l.scComment && <span className="block text-[11px] opacity-60 italic mt-0.5">Super Coach: {l.scComment}</span>}{l.adminComment && <span className="block text-[11px] opacity-60 italic mt-0.5">Admin: {l.adminComment}</span>}</td>
                  <td className="py-3.5 px-3 text-center"><span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border whitespace-nowrap ${STATUS[l.status].style}`}>{STATUS[l.status].label}</span></td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {mode === 'super_coach' && l.status === 'PENDING_SUPER_COACH' && <button type="button" onClick={() => { setComment(''); setAction({ leave: l, decision: 'RECOMMEND' }); }} className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#172B50] hover:bg-[#F4510B] text-white cursor-pointer">Review</button>}
                      {mode === 'admin' && l.status === 'PENDING_ADMIN' && <button type="button" onClick={() => { setComment(''); setAction({ leave: l, decision: 'APPROVE' }); }} className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#172B50] hover:bg-[#F4510B] text-white cursor-pointer">Decide</button>}
                      {mode === 'coach' && l.status === 'RETURNED' && <button type="button" onClick={() => openRequest(l)} className="px-2.5 py-1 rounded-lg text-xs font-bold bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100 cursor-pointer">Edit &amp; Resubmit</button>}
                      {mode === 'coach' && ['PENDING_SUPER_COACH', 'RETURNED', 'PENDING_ADMIN', 'APPROVED'].includes(l.status) && (l.status !== 'APPROVED' || l.dateFrom > todayLocalIso()) && (
                        <button type="button" disabled={busy} onClick={() => cancelLeave(l)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 cursor-pointer"><Undo2 className="w-3 h-3" /> Cancel</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal isOpen={Boolean(form)} onClose={() => setForm(null)} title={editing ? 'Edit Leave Request' : 'Request Leave'} subtitle="Leave can start today or later." maxWidth="max-w-lg">
        {form && (
          <form onSubmit={submitForm} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-bold text-[#172B50]">Type<select value={form.leaveType} onChange={(e) => setForm({ ...form, leaveType: e.target.value })} className={`${field} mt-1`}><option value="FULL_DAY">Full day(s)</option><option value="HALF_DAY">Half day</option></select></label>
              {form.leaveType === 'HALF_DAY' && <label className="text-xs font-bold text-[#172B50]">Which half<select value={form.half} onChange={(e) => setForm({ ...form, half: e.target.value })} className={`${field} mt-1`}><option value="MORNING">Morning</option><option value="EVENING">Evening</option></select></label>}
              <label className="text-xs font-bold text-[#172B50]">{form.leaveType === 'HALF_DAY' ? 'Date' : 'From'}<input type="date" required min={todayLocalIso()} value={form.dateFrom} onChange={(e) => setForm({ ...form, dateFrom: e.target.value, dateTo: form.dateTo < e.target.value ? e.target.value : form.dateTo })} className={`${field} mt-1`} /></label>
              {form.leaveType === 'FULL_DAY' && <label className="text-xs font-bold text-[#172B50]">To<input type="date" required min={form.dateFrom} value={form.dateTo} onChange={(e) => setForm({ ...form, dateTo: e.target.value })} className={`${field} mt-1`} /></label>}
            </div>
            <textarea rows={3} required minLength={3} maxLength={500} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Reason for leave..." className={field} />
            <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
              <button type="button" onClick={() => setForm(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50">{editing ? 'Resubmit' : 'Send Request'}</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal isOpen={Boolean(action)} onClose={() => setAction(null)} title={mode === 'admin' ? 'Decide Leave Request' : 'Review Leave Request'} subtitle={action ? `${action.leave.coach.name} • ${range(action.leave)}` : ''} maxWidth="max-w-lg">
        {action && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-[#FFF4E8]/60 border border-[#172B5012] text-xs text-[#172B50]">{action.leave.reason}{action.leave.scComment && <span className="block italic opacity-70 mt-1">Super Coach: {action.leave.scComment}</span>}</div>
            <div className="flex flex-wrap gap-2">
              {(mode === 'admin' ? [['APPROVE', 'Approve'], ['REJECT', 'Reject']] : [['RECOMMEND', 'Recommend to Admin'], ['RETURN', 'Return for correction'], ['REJECT', 'Reject']]).map(([d, label]) => (
                <button key={d} type="button" onClick={() => setAction({ ...action, decision: d })} className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${action.decision === d ? 'bg-[#172B50] text-white border-[#172B50]' : 'bg-white text-[#172B50] border-[#172B5022] hover:border-[#F4510B]'}`}>{label}</button>
              ))}
            </div>
            <textarea rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={needsComment ? 'Comment (required)...' : 'Comment (optional)...'} className={field} />
            <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
              <button type="button" onClick={() => setAction(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Close</button>
              <button type="button" disabled={busy || (needsComment && !comment.trim())} onClick={submitAction} className={`inline-flex items-center gap-1 px-5 py-2 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50 ${['REJECT'].includes(action.decision) ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}>
                {action.decision === 'REJECT' ? <XCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />} Confirm
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
