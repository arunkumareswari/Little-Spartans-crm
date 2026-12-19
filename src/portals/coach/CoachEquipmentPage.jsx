import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ClipboardList, Package, Plus, Search, Undo2 } from 'lucide-react';
import Modal from '../../components/common/Modal';
import { listAssignments } from '../../services/sessions';
import { useEquipmentApi } from '../../features/equipment/useEquipmentApi';
import { REQUEST_TYPE_LABEL, STATUS_STYLE } from '../../features/equipment/equipmentAdapter';
import { addDaysIso } from '../../features/scheduling/sessionAdapter';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import AppSelect from '../../components/common/AppSelect';

const CONDITION_STYLE = {
  Good: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Needs Maintenance': 'bg-amber-50 text-amber-700 border-amber-200',
  Damaged: 'bg-rose-50 text-rose-700 border-rose-200',
  Missing: 'bg-purple-50 text-purple-700 border-purple-200',
};
const field = 'w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]';
const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
const blankRequest = { centerId: '', itemId: '', type: 'NEW', qty: '1', notes: '' };

export default function CoachEquipmentPage() {
  const { stock, requests, items, loading, loadError, raise, cancel } = useEquipmentApi();

  // The centres this coach works at: where they have sessions around today.
  const from = addDaysIso(todayLocalIso(), -30);
  const to = addDaysIso(todayLocalIso(), 30);
  const assignmentsQuery = useQuery({ queryKey: ['assignments', 'mine', from, to], queryFn: () => listAssignments(from, to) });
  const myCenters = useMemo(() => {
    const byId = new Map();
    (assignmentsQuery.data || []).forEach((a) => byId.set(a.session.center.id, a.session.center.name));
    stock.forEach((s) => byId.set(s.centerId, s.center));
    return [...byId.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [assignmentsQuery.data, stock]);

  const [tab, setTab] = useState('inventory');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blankRequest);
  const [busy, setBusy] = useState(false);

  const q = search.trim().toLowerCase();
  const activeItems = items.filter((i) => i.status === 'ACTIVE');
  const filteredStock = useMemo(() => stock.filter((s) => !q || s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q) || s.center.toLowerCase().includes(q)), [stock, q]);
  const filteredRequests = useMemo(() => requests.filter((r) => !q || r.item.toLowerCase().includes(q) || r.center.toLowerCase().includes(q)), [requests, q]);
  const pending = requests.filter((r) => r.status === 'PENDING_REVIEW').length;

  const openRequest = (itemId = '', centerId = '') => {
    setForm({ ...blankRequest, itemId: itemId || activeItems[0]?.id || '', centerId: centerId || myCenters[0]?.id || '' });
    setOpen(true);
  };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const ok = await raise(form);
    setBusy(false);
    if (ok) {
      setOpen(false);
      setTab('requests');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="bg-white p-5 rounded-2xl border border-[#172B5012] shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F4510B]"><Package className="w-3.5 h-3.5" /> Equipment</div>
          <h2 className="text-xl font-extrabold text-[#172B50] tracking-tight mt-0.5">Centre Equipment &amp; Requests</h2>
          <p className="text-xs text-[#172B50] opacity-70 mt-0.5">See what your centres hold and ask for new, extra, replacement, damaged or missing equipment. The Super Coach reviews it.</p>
        </div>
        <button type="button" onClick={() => openRequest()} disabled={myCenters.length === 0 || activeItems.length === 0} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F4510B] text-white text-xs font-extrabold hover:bg-[#d84306] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed self-start">
          <Plus className="w-4 h-4" /> Request Equipment
        </button>
      </div>

      {loadError && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Could not load equipment. {loadError.message}</span>
        </div>
      )}
      {!loading && myCenters.length === 0 && (
        <div className="p-3 rounded-xl bg-[#FFF4E8] border border-[#F4510B25] text-xs text-[#172B50]">You can request equipment once the Super Coach has assigned you to a centre.</div>
      )}

      <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-[#FFF4E8] p-1 rounded-xl border border-[#172B5014]">
          {[['inventory', 'Centre Equipment'], ['requests', `My Requests${pending ? ` (${pending} pending)` : ''}`]].map(([id, label]) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${tab === id ? 'bg-[#172B50] text-white' : 'text-[#172B50] opacity-75 hover:opacity-100'}`}>{label}</button>
          ))}
        </div>
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#172B50] opacity-40 absolute left-3 top-1/2 -translate-y-1/2" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search equipment..." className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#172B501A] bg-[#FFF4E8]/40 text-[#172B50]" />
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'inventory' ? (
            <table className="w-full text-left text-xs text-[#172B50]">
              <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider">
                <tr><th className="py-3 px-4">Equipment</th><th className="py-3 px-3">Location</th><th className="py-3 px-3 text-center">Good</th><th className="py-3 px-3 text-center">Maint.</th><th className="py-3 px-3 text-center">Damaged</th><th className="py-3 px-3 text-center">Missing</th><th className="py-3 px-3 text-center">Condition</th><th className="py-3 px-4 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-[#172B5010]">
                {loading ? <tr><td colSpan={8} className="py-12 text-center opacity-60">Loading…</td></tr> : filteredStock.length === 0 ? <tr><td colSpan={8} className="py-12 text-center opacity-60">No equipment recorded for your centres yet.</td></tr> : filteredStock.map((s) => (
                  <tr key={s.key} className="hover:bg-[#FFF4E8]/40">
                    <td className="py-3.5 px-4"><span className="text-sm font-black block">{s.name}</span><span className="text-[11px] opacity-60">{s.category}</span></td>
                    <td className="py-3.5 px-3 font-bold text-[#F4510B]">{s.center}</td>
                    <td className="py-3.5 px-3 text-center font-bold">{s.good}</td><td className="py-3.5 px-3 text-center">{s.maintenance}</td><td className="py-3.5 px-3 text-center">{s.damaged}</td><td className="py-3.5 px-3 text-center">{s.missing}</td>
                    <td className="py-3.5 px-3 text-center"><span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${CONDITION_STYLE[s.condition]}`}>{s.condition}</span></td>
                    <td className="py-3.5 px-4 text-right"><button type="button" onClick={() => openRequest(s.itemId, s.centerId)} className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#FFF4E8] text-[#F4510B] hover:bg-[#F4510B] hover:text-white border border-[#F4510B30] cursor-pointer">Request</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs text-[#172B50]">
              <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider">
                <tr><th className="py-3 px-4">Equipment</th><th className="py-3 px-3">Location</th><th className="py-3 px-3">Type</th><th className="py-3 px-3 text-center">Qty</th><th className="py-3 px-3">Raised</th><th className="py-3 px-3 text-center">Status</th><th className="py-3 px-4 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-[#172B5010]">
                {loading ? <tr><td colSpan={7} className="py-12 text-center opacity-60">Loading…</td></tr> : filteredRequests.length === 0 ? (
                  <tr><td colSpan={7} className="py-12 text-center"><ClipboardList className="w-8 h-8 text-[#F4510B] opacity-60 mx-auto mb-2" /><span className="opacity-60">You have not raised any requests.</span></td></tr>
                ) : filteredRequests.map((r) => (
                  <tr key={r.id} className="hover:bg-[#FFF4E8]/40">
                    <td className="py-3.5 px-4"><span className="text-sm font-black block">{r.item}</span>{r.notes && <span className="text-[11px] opacity-60 italic">"{r.notes}"</span>}</td>
                    <td className="py-3.5 px-3 font-bold text-[#F4510B]">{r.center}</td>
                    <td className="py-3.5 px-3">{r.typeLabel}</td>
                    <td className="py-3.5 px-3 text-center font-bold">{r.approvedQty && r.approvedQty !== r.qty ? `${r.approvedQty} of ${r.qty}` : r.qty}</td>
                    <td className="py-3.5 px-3">{day(r.createdAt)}</td>
                    <td className="py-3.5 px-3 text-center"><span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${STATUS_STYLE[r.status]}`}>{r.statusLabel}</span>{r.reviewNote && <span className="block text-[11px] opacity-60 mt-0.5">{r.reviewNote}</span>}</td>
                    <td className="py-3.5 px-4 text-right">
                      {r.status === 'PENDING_REVIEW' && (
                        <button type="button" onClick={() => cancel(r)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 cursor-pointer"><Undo2 className="w-3 h-3" /> Cancel</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <Modal isOpen={open} onClose={() => setOpen(false)} title="Request Equipment" subtitle="The Super Coach reviews your request, then the Admin arranges it." maxWidth="max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <label className="block text-xs font-bold text-[#172B50]">Location *
            <AppSelect required value={form.centerId} onChange={(e) => setForm({ ...form, centerId: e.target.value })} className={`${field} mt-1`}>
              {myCenters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </AppSelect>
          </label>
          <label className="block text-xs font-bold text-[#172B50]">Equipment *
            <AppSelect required value={form.itemId} onChange={(e) => setForm({ ...form, itemId: e.target.value })} className={`${field} mt-1`}>
              {activeItems.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.category})</option>)}
            </AppSelect>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-bold text-[#172B50]">Request type *
              <AppSelect value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className={`${field} mt-1`}>
                {Object.entries(REQUEST_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </AppSelect>
            </label>
            <label className="block text-xs font-bold text-[#172B50]">Quantity *
              <input type="number" required min="1" max="10000" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} className={`${field} mt-1`} />
            </label>
          </div>
          <textarea rows={2} maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="What is wrong, or why you need it (optional)..." className={field} />
          <p className="text-[11px] text-[#172B50]/65">Photos of damaged items are coming soon.</p>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy || !form.centerId || !form.itemId} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50">Send Request</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
