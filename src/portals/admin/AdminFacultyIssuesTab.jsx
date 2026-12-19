import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Search } from 'lucide-react';
import Modal from '../../components/common/Modal';
import { useCoachIssuesApi } from '../../features/people/useCoachIssuesApi';
import AppSelect from '../../components/common/AppSelect';

const PRIORITY_BADGE = {
  LOW: 'bg-slate-100 text-slate-700',
  MEDIUM: 'bg-amber-100 text-amber-800',
  HIGH: 'bg-orange-100 text-orange-800',
  CRITICAL: 'bg-rose-100 text-rose-800',
};
const STATUS_BADGE = { Open: 'bg-amber-100 text-amber-800', Resolved: 'bg-emerald-100 text-emerald-800' };
const when = (value) => (value ? new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

/** Admin > Attendance Management > Faculty Issues: issues the Super Coach reported about coaches (CI-03, CI-04). */
export default function AdminFacultyIssuesTab() {
  const api = useCoachIssuesApi();
  const [statusFilter, setStatusFilter] = useState('Open');
  const [search, setSearch] = useState('');
  const [resolving, setResolving] = useState(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return api.issues.filter(
      (i) =>
        (statusFilter === 'All' || i.status === statusFilter) &&
        (!q || [i.coachName, i.coachCode, i.center, i.type, i.description].some((v) => (v || '').toLowerCase().includes(q))),
    );
  }, [api.issues, statusFilter, search]);

  const submitResolve = async (e) => {
    e.preventDefault();
    if (!note.trim()) return;
    setSaving(true);
    const ok = await api.resolve(resolving, note);
    setSaving(false);
    if (ok) {
      setResolving(null);
      setNote('');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div>
          <h2 className="text-base font-extrabold text-[#172B50]">Faculty Issues</h2>
          <p className="text-xs text-[#172B50]/70 mt-0.5">Issues the Super Coach reported about coaches. Resolve each with a note; coaches do not see these.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#172B50]/50 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search coach, centre, issue"
              className="pl-8 pr-3 py-2 text-xs bg-white text-[#172B50] rounded-xl border border-[#172B5020] outline-none focus:border-[#F4510B]"
            />
          </div>
          <AppSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs font-bold bg-white text-[#172B50] rounded-xl border border-[#172B5020] cursor-pointer"
          >
            <option value="Open">Open ({api.openCount})</option>
            <option value="Resolved">Resolved</option>
            <option value="All">All</option>
          </AppSelect>
        </div>
      </div>

      {api.loadError && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Could not load faculty issues. {api.loadError.message}</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#172B501A] shadow-card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#FFF4E8] text-[#172B50] font-bold uppercase tracking-wider text-[11px] border-b border-[#172B501A]">
            <tr>
              <th className="px-5 py-3.5">Coach & Centre</th>
              <th className="px-4 py-3.5">Issue</th>
              <th className="px-4 py-3.5">Priority</th>
              <th className="px-4 py-3.5">Reported</th>
              <th className="px-4 py-3.5">Status</th>
              <th className="px-4 py-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#172B5010] text-[#172B50]">
            {api.loading ? (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-[#172B50]/60">Loading faculty issues…</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-[#172B50]/60">
                  {statusFilter === 'Open' ? 'No open faculty issues.' : 'No faculty issues match these filters.'}
                </td>
              </tr>
            ) : (
              rows.map((i) => (
                <tr key={i.id} className="hover:bg-[#FFF9F5] align-top">
                  <td className="px-5 py-3.5">
                    <p className="font-black">{i.coachName}</p>
                    <p className="text-[11px] text-[#172B50]/60">{i.coachCode}{i.center ? ` • ${i.center}` : ''}</p>
                  </td>
                  <td className="px-4 py-3.5 max-w-[320px]">
                    <p className="font-bold">{i.type}</p>
                    <p className="text-[11px] text-[#172B50]/75 mt-0.5 whitespace-pre-line">{i.description}</p>
                    {i.status === 'Resolved' && (
                      <p className="text-[11px] text-emerald-800 mt-1.5">
                        <CheckCircle2 className="w-3 h-3 inline mr-1 -mt-0.5" />
                        {i.resolutionNote} <span className="text-[#172B50]/55">({i.resolvedBy}, {when(i.resolvedAt)})</span>
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <span className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold ${PRIORITY_BADGE[i.priorityCode] || PRIORITY_BADGE.LOW}`}>{i.priority}</span>
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="font-semibold">{i.reportedBy}</p>
                    <p className="text-[11px] text-[#172B50]/60">{when(i.reportedAt)}</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold ${STATUS_BADGE[i.status]}`}>{i.status}</span>
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    {i.status === 'Open' && (
                      <button
                        type="button"
                        onClick={() => {
                          setResolving(i);
                          setNote('');
                        }}
                        className="px-3 py-1.5 text-[11px] font-bold bg-[#F4510B] text-white rounded-lg hover:brightness-110 active:scale-95 cursor-pointer"
                      >
                        Resolve
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        isOpen={Boolean(resolving)}
        onClose={() => setResolving(null)}
        title="Resolve Faculty Issue"
        subtitle={resolving ? `${resolving.coachName} • ${resolving.type}` : ''}
        maxWidth="max-w-md"
      >
        {resolving && (
          <form onSubmit={submitResolve} className="space-y-4">
            <div className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#172B5014] text-xs text-[#172B50] space-y-1">
              <p className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="w-3.5 h-3.5 text-[#F4510B]" />
                {resolving.priority} priority • reported by {resolving.reportedBy}
              </p>
              <p className="whitespace-pre-line text-[#172B50]/80">{resolving.description}</p>
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">How was it resolved? *</label>
              <textarea
                required
                rows={3}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Spoke to the coach; new reporting time agreed."
                className="w-full px-3 py-2 text-xs bg-[#FFF4E8] text-[#172B50] rounded-xl border border-[#172B5020]"
              />
            </div>
            <div className="pt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setResolving(null)} className="px-4 py-2 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] rounded-xl cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !note.trim()}
                className="px-5 py-2 text-xs font-black bg-[#172B50] text-white rounded-xl shadow-sm hover:brightness-110 active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? 'Saving…' : 'Mark Resolved'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
