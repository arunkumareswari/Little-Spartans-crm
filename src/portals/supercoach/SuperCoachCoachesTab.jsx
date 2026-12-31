import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Clock, Eye, Lock, Mail, Phone, Search, Star, UserCheck, Users } from 'lucide-react';
import Modal from '../../components/common/Modal';
import { getAssignmentSummary } from '../../services/assignments';
import { listAllCoaches } from '../../services/coaches';
import { listCoachRatings, rateCoach } from '../../services/coachRatings';
import { useCrm } from '../../context/CrmContext';
import { formatRating, latestByCoach, quarterOf } from '../../features/people/coachRatings';
import { toUiCoach } from '../../features/people/coachAdapter';
import { addDaysIso } from '../../features/scheduling/sessionAdapter';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import AppSelect from '../../components/common/AppSelect';

const WINDOW_DAYS = 28;
const STATUS_TABS = ['All', 'Active', 'On Leave', 'Inactive'];
const stamp = (iso) =>
  new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

const statusClass = (status) =>
  status === 'Active'
    ? 'bg-[#DCFCE7] text-[#16A34A] border-[#BBF7D0]'
    : status === 'On Leave'
    ? 'bg-[#FEF3C7] text-[#D97706] border-[#FDE68A]'
    : 'bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1]';

export default function SuperCoachCoachesTab() {
  const from = todayLocalIso();
  const to = addDaysIso(from, WINDOW_DAYS);
  const coachesQuery = useQuery({ queryKey: ['coaches'], queryFn: listAllCoaches });
  const summaryQuery = useQuery({ queryKey: ['assignments', 'summary', from, to], queryFn: () => getAssignmentSummary(from, to) });

  const ratingsQuery = useQuery({ queryKey: ['coach-ratings'], queryFn: () => listCoachRatings() });
  const queryClient = useQueryClient();
  const { addToast } = useCrm();
  const coaches = useMemo(() => {
    const latest = latestByCoach(ratingsQuery.data);
    return (coachesQuery.data || []).map((c) => ({ ...toUiCoach(c), rating: formatRating(latest.get(c.id)) }));
  }, [coachesQuery.data, ratingsQuery.data]);

  // The Super Coach rates a coach once a quarter (COACH-03); saving again changes it.
  const period = quarterOf();
  const [score, setScore] = useState('');
  const [scoreNote, setScoreNote] = useState('');
  const [saving, setSaving] = useState(false);
  const saveRating = async () => {
    setSaving(true);
    try {
      await rateCoach({ coachId: viewing.uuid, period, overall: Number(score), ...(scoreNote.trim() ? { note: scoreNote.trim() } : {}) });
      await queryClient.invalidateQueries({ queryKey: ['coach-ratings'] });
      addToast(`Rating for ${viewing.name} saved.`, 'success');
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setSaving(false);
    }
  };
  const load = useMemo(() => new Map((summaryQuery.data?.coaches || []).map((c) => [c.coachId, c])), [summaryQuery.data]);

  const [tab, setTab] = useState('All');
  const [search, setSearch] = useState('');
  const [spec, setSpec] = useState('All');
  const [viewing, setViewing] = useState(null);
  useEffect(() => {
    setScore('');
    setScoreNote('');
  }, [viewing]);

  const specializations = useMemo(() => [...new Set(coaches.map((c) => c.specialization).filter(Boolean))].sort(), [coaches]);
  const count = (status) => (status === 'All' ? coaches.length : coaches.filter((c) => c.status === status).length);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return coaches.filter(
      (c) =>
        (tab === 'All' || c.status === tab) &&
        (spec === 'All' || c.specialization === spec) &&
        (!q || c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q) || c.specialization.toLowerCase().includes(q)),
    );
  }, [coaches, tab, spec, search]);

  const loadError = coachesQuery.error || summaryQuery.error;
  const viewingLoad = viewing ? load.get(viewing.uuid) : null;
  const thisQuarter = viewing ? (ratingsQuery.data || []).find((x) => x.coach.id === viewing.uuid && x.period === period) : null;

  return (
    <div className="space-y-6 animate-slide-up pb-12">
      <div className="pb-2 border-b border-[#172B5012]">
        <h1 className="text-xl sm:text-2xl font-black text-[#172B50] tracking-tight">Coach Management</h1>
        <p className="text-xs sm:text-sm font-medium text-[#172B50]/65 mt-0.5">See who is on the team and how busy each coach is. Coaches are added and changed by the Admin.</p>
        <div className="mt-3 flex items-start gap-2 p-3 rounded-xl bg-[#FFF4E8] border border-[#F4510B25] text-xs text-[#172B50]">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#F4510B]" />
          <span>Read only. Bank, KYC and pay details are never shown here. To give a coach sessions, use the Class Timetable tab.</span>
        </div>
      </div>

      {loadError && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Could not load the coaches. {loadError.message}</span>
        </div>
      )}

      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-[#172B500C]">
        {STATUS_TABS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-4 py-2.5 rounded-full text-xs font-black flex items-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
              tab === t ? 'bg-[#172B50] text-white shadow-sm' : 'bg-white text-[#172B50]/70 hover:bg-[#FFF4E8] hover:text-[#172B50] border border-[#172B5010]'
            }`}
          >
            <span>{t === 'All' ? 'All Coaches' : t}</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${tab === t ? 'bg-white/20 text-white' : 'bg-[#172B500C] text-[#172B50]'}`}>{count(t)}</span>
          </button>
        ))}
      </div>

      <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#172B50] opacity-40 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, employee ID or specialization..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#172B501A] bg-[#FFF4E8]/40 text-[#172B50]"
          />
        </div>
        <AppSelect value={spec} onChange={(e) => setSpec(e.target.value)} className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]">
          <option value="All">All Specializations</option>
          {specializations.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </AppSelect>
      </div>

      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-[#172B50]">
            <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Coach</th>
                <th className="py-3 px-3">Specialization</th>
                <th className="py-3 px-3">Experience</th>
                <th className="py-3 px-3">Next {WINDOW_DAYS} days</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#172B5010]">
              {coachesQuery.isLoading ? (
                <tr><td colSpan={6} className="py-12 text-center opacity-60">Loading…</td></tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center">
                    <Users className="w-8 h-8 text-[#F4510B] opacity-60 mx-auto mb-2" />
                    <span className="opacity-60">No coaches match.</span>
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const l = load.get(c.uuid);
                  return (
                    <tr key={c.uuid} className="hover:bg-[#FFF4E8]/40 transition-colors">
                      <td className="py-3.5 px-4">
                        <span className="text-sm font-black block">{c.name}</span>
                        <span className="text-[11px] opacity-60">{c.id}</span>
                      </td>
                      <td className="py-3.5 px-3 font-semibold">{c.specialization || '—'}</td>
                      <td className="py-3.5 px-3">{c.experience}</td>
                      <td className="py-3.5 px-3 font-semibold">
                        {l ? `${l.sessions} sessions • ${l.batches.length} batch${l.batches.length === 1 ? '' : 'es'}` : 'Not assigned'}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <span className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-black border ${statusClass(c.status)}`}>{c.status}</span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setViewing(c)}
                          className="px-2 py-1 rounded-lg text-xs font-bold bg-[#FFF4E8] text-[#172B50] hover:text-[#F4510B] border border-[#172B5015] hover:border-[#F4510B30] cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3" /> View
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal isOpen={Boolean(viewing)} onClose={() => setViewing(null)} title={viewing ? viewing.name : 'Coach'} subtitle={viewing ? `${viewing.id} • ${viewing.status}` : ''} maxWidth="max-w-2xl">
        {viewing && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 p-3.5 rounded-2xl bg-[#FFF4E8]/60 border border-[#172B5012] text-xs">
              <div><span className="text-[10px] text-[#172B50]/60 font-semibold block">Specialization</span><span className="font-extrabold text-[#F4510B]">{viewing.specialization || '—'}</span></div>
              <div><span className="text-[10px] text-[#172B50]/60 font-semibold block">Experience</span><span className="font-extrabold text-[#172B50]">{viewing.experience}</span></div>
              <div><span className="text-[10px] text-[#172B50]/60 font-semibold block">Certification</span><span className="font-extrabold text-[#172B50]">{viewing.certification || '—'}</span></div>
              {viewing.phone && (
                <div><span className="text-[10px] text-[#172B50]/60 font-semibold block">Phone</span><span className="font-extrabold text-[#172B50] inline-flex items-center gap-1"><Phone className="w-3 h-3" />{viewing.phone}</span></div>
              )}
              {viewing.email && (
                <div className="col-span-2"><span className="text-[10px] text-[#172B50]/60 font-semibold block">Email</span><span className="font-extrabold text-[#172B50] inline-flex items-center gap-1"><Mail className="w-3 h-3" />{viewing.email}</span></div>
              )}
              {viewing.skills && (
                <div className="col-span-2 sm:col-span-3"><span className="text-[10px] text-[#172B50]/60 font-semibold block">Skills</span><span className="font-semibold text-[#172B50]">{viewing.skills}</span></div>
              )}
            </div>

            <div className="space-y-2 p-3.5 rounded-2xl bg-white border border-[#172B5014]">
              <h4 className="text-xs font-black text-[#172B50] flex items-center gap-1.5"><UserCheck className="w-3.5 h-3.5 text-[#F4510B]" /> Workload (next {WINDOW_DAYS} days)</h4>
              {!viewingLoad ? (
                <p className="text-xs text-[#172B50]/65">No sessions assigned yet.</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {viewingLoad.batches.map((b) => (
                      <span key={b.id} className="px-2 py-0.5 rounded-md bg-slate-50 text-[10px] font-bold text-[#172B50] border border-[#172B5012]">{b.name} ({b.center})</span>
                    ))}
                  </div>
                  <p className="text-[11px] font-bold uppercase text-[#172B50]/60 pt-1">Next sessions</p>
                  {viewingLoad.next.map((s) => (
                    <div key={s.sessionId} className="flex items-center justify-between text-[11px] bg-slate-50 px-2.5 py-1.5 rounded-lg">
                      <span className="font-semibold truncate">{s.batchName} ({s.center})</span>
                      <span className="text-[10px] font-bold text-[#F4510B] shrink-0 ml-2 inline-flex items-center gap-1"><Clock className="w-3 h-3" />{stamp(s.startAt)}</span>
                    </div>
                  ))}
                </>
              )}
            </div>

            <div className="space-y-2 p-3.5 rounded-2xl bg-white border border-[#172B5014]">
              <h4 className="text-xs font-black text-[#172B50] flex items-center gap-1.5"><Star className="w-3.5 h-3.5 text-[#F4510B]" /> Rating for {period}</h4>
              <p className="text-[11px] text-[#172B50]/65">{thisQuarter ? `Current rating: ${thisQuarter.overall.toFixed(1)} / 5. The coach can see it.` : 'Not rated this quarter yet. The coach sees the rating once you save it.'}</p>
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-[10px] font-bold text-[#172B50]/70">Score (1 to 5)
                  <input type="number" min="1" max="5" step="0.5" value={score} onChange={(e) => setScore(e.target.value)} placeholder={thisQuarter ? thisQuarter.overall.toFixed(1) : '4.5'} className="block mt-1 w-24 px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]" />
                </label>
                <label className="text-[10px] font-bold text-[#172B50]/70 flex-1 min-w-[160px]">Note (optional)
                  <input type="text" maxLength={500} value={scoreNote} onChange={(e) => setScoreNote(e.target.value)} className="block mt-1 w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]" />
                </label>
                <button type="button" disabled={saving || !score} onClick={saveRating} className="px-4 py-2 rounded-xl text-xs font-bold bg-[#F4510B] text-white disabled:opacity-50 cursor-pointer">{thisQuarter ? 'Update rating' : 'Save rating'}</button>
              </div>
            </div>

            <div className="flex justify-end">
              <button type="button" onClick={() => setViewing(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Close</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
