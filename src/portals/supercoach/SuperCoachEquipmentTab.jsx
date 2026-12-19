import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, ClipboardList, Lock, Package, Plus, Search, ShieldCheck, XCircle } from 'lucide-react';
import Modal from '../../components/common/Modal';
import { useEquipmentApi } from '../../features/equipment/useEquipmentApi';
import { STATUS_STYLE, REQUEST_STATUS_LABEL } from '../../features/equipment/equipmentAdapter';
import AppSelect from '../../components/common/AppSelect';

const CONDITION_STYLE = {
  Good: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Needs Maintenance': 'bg-amber-50 text-amber-700 border-amber-200',
  Damaged: 'bg-rose-50 text-rose-700 border-rose-200',
  Missing: 'bg-purple-50 text-purple-700 border-purple-200',
};
const field = 'w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]';
const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });

export default function SuperCoachEquipmentTab() {
  const { stock, requests, items, centers, loading, loadError, adjustStock, review } = useEquipmentApi();

  const [tab, setTab] = useState('inventory');
  const [centerFilter, setCenterFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [conditionFilter, setConditionFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  // Update counts dialog (an existing row, or a first count for an item at a centre)
  const [editing, setEditing] = useState(null);
  const [counts, setCounts] = useState({ good: '0', maintenance: '0', damaged: '0', missing: '0' });
  const [reason, setReason] = useState('');
  const [verified, setVerified] = useState(true);
  const [pick, setPick] = useState({ centerId: '', itemId: '' });
  const [adding, setAdding] = useState(false);

  // Review dialog
  const [reviewing, setReviewing] = useState(null);
  const [approvedQty, setApprovedQty] = useState('');
  const [note, setNote] = useState('');

  const categories = useMemo(() => [...new Set(stock.map((s) => s.category))].sort(), [stock]);
  const centerNames = useMemo(() => [...new Set([...centers.map((c) => c.name), ...stock.map((s) => s.center)])].sort(), [centers, stock]);
  const q = search.trim().toLowerCase();

  const filteredStock = useMemo(
    () =>
      stock.filter(
        (s) =>
          (centerFilter === 'All' || s.center === centerFilter) &&
          (categoryFilter === 'All' || s.category === categoryFilter) &&
          (conditionFilter === 'All' || s.condition === conditionFilter) &&
          (!q || s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q)),
      ),
    [stock, centerFilter, categoryFilter, conditionFilter, q],
  );
  const filteredRequests = useMemo(
    () =>
      requests.filter(
        (r) =>
          (centerFilter === 'All' || r.center === centerFilter) &&
          (statusFilter === 'All' || r.status === statusFilter) &&
          (!q || r.item.toLowerCase().includes(q) || r.coach.toLowerCase().includes(q) || r.typeLabel.toLowerCase().includes(q)),
      ),
    [requests, centerFilter, statusFilter, q],
  );

  const pending = requests.filter((r) => r.status === 'PENDING_REVIEW').length;
  const kpis = [
    { label: 'Items tracked', value: stock.length, icon: Package },
    { label: 'Units in stock', value: stock.reduce((n, s) => n + s.total, 0), icon: ShieldCheck },
    { label: 'Damaged / missing', value: stock.reduce((n, s) => n + s.damaged + s.missing, 0), icon: AlertCircle },
    { label: 'Requests to review', value: pending, icon: ClipboardList },
  ];

  const openEdit = (row) => {
    setEditing(row);
    setCounts({ good: String(row.good), maintenance: String(row.maintenance), damaged: String(row.damaged), missing: String(row.missing) });
    setReason('');
    setVerified(true);
  };
  const openAdd = () => {
    setAdding(true);
    setPick({ centerId: centers[0]?.id || '', itemId: items.find((i) => i.status === 'ACTIVE')?.id || '' });
  };
  const startAdd = () => {
    const center = centers.find((c) => c.id === pick.centerId);
    const item = items.find((i) => i.id === pick.itemId);
    if (!center || !item) return;
    const existing = stock.find((s) => s.centerId === center.id && s.itemId === item.id);
    setAdding(false);
    openEdit(existing || { centerId: center.id, center: center.name, itemId: item.id, name: item.name, good: 0, maintenance: 0, damaged: 0, missing: 0 });
  };

  const saveCounts = async (e) => {
    e.preventDefault();
    if (!reason.trim()) return;
    setBusy(true);
    const ok = await adjustStock(editing, counts, reason.trim(), verified);
    setBusy(false);
    if (ok) setEditing(null);
  };

  const openReview = (r) => {
    setReviewing(r);
    setApprovedQty(String(r.qty));
    setNote('');
  };
  const decide = async (approve) => {
    if (!approve && !note.trim()) return;
    setBusy(true);
    const ok = await review(reviewing, { approve, approvedQty, note: note.trim() });
    setBusy(false);
    if (ok) setReviewing(null);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="pb-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172B50] tracking-tight">Equipment Management</h1>
        <p className="text-xs sm:text-sm text-[#172B50] opacity-75 mt-0.5">Stock at every centre and the requests coaches raise. You approve or reject; the Admin buys and fulfils.</p>
        <div className="mt-3 flex items-start gap-2 p-3 rounded-xl bg-[#FFF4E8] border border-[#F4510B25] text-xs text-[#172B50]">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#F4510B]" />
          <span>New equipment types are added by the Admin. Photos of damaged items and stored-equipment audits are coming soon.</span>
        </div>
      </div>

      {loadError && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Could not load equipment. {loadError.message}</span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map(({ label, value, icon: Icon }) => (
          <div key={label} className="bg-white border border-[#172B5012] flex items-center gap-3 shadow-card rounded-2xl p-4 h-[98px] overflow-hidden">
            <div className="w-11 h-11 rounded-xl bg-[#FFF4E8] text-[#F4510B] flex items-center justify-center shrink-0"><Icon className="w-4 h-4" /></div>
            <div>
              <div className="text-[11px] font-bold text-[#172B50]/70">{label}</div>
              <div className="text-2xl font-black text-[#172B50] leading-none mt-0.5">{value}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-[#FFF4E8] p-1 rounded-xl border border-[#172B5014]">
            {[['inventory', 'Inventory'], ['requests', `Requests${pending ? ` (${pending})` : ''}`]].map(([id, label]) => (
              <button key={id} type="button" onClick={() => setTab(id)} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${tab === id ? 'bg-[#172B50] text-white' : 'text-[#172B50] opacity-75 hover:opacity-100'}`}>
                {label}
              </button>
            ))}
          </div>
          {tab === 'inventory' && (
            <button type="button" onClick={openAdd} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F4510B] hover:bg-[#d84306] text-white text-xs font-bold cursor-pointer">
              <Plus className="w-4 h-4" /> Set Stock Count
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#172B5010]">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#172B50] opacity-40 absolute left-3 top-1/2 -translate-y-1/2" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search equipment, coach..." className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#172B501A] bg-[#FFF4E8]/40 text-[#172B50]" />
          </div>
          <AppSelect value={centerFilter} onChange={(e) => setCenterFilter(e.target.value)} className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]">
            <option value="All">All Locations</option>
            {centerNames.map((n) => <option key={n} value={n}>{n}</option>)}
          </AppSelect>
          {tab === 'inventory' ? (
            <>
              <AppSelect value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]">
                <option value="All">All Categories</option>
                {categories.map((n) => <option key={n} value={n}>{n}</option>)}
              </AppSelect>
              <AppSelect value={conditionFilter} onChange={(e) => setConditionFilter(e.target.value)} className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]">
                <option value="All">All Conditions</option>
                {Object.keys(CONDITION_STYLE).map((n) => <option key={n} value={n}>{n}</option>)}
              </AppSelect>
            </>
          ) : (
            <AppSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]">
              <option value="All">All Statuses</option>
              {Object.entries(REQUEST_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </AppSelect>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'inventory' ? (
            <table className="w-full text-left text-xs text-[#172B50]">
              <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Equipment</th><th className="py-3 px-3">Location</th>
                  <th className="py-3 px-3 text-center">Good</th><th className="py-3 px-3 text-center">Maint.</th><th className="py-3 px-3 text-center">Damaged</th><th className="py-3 px-3 text-center">Missing</th>
                  <th className="py-3 px-3 text-center">Condition</th><th className="py-3 px-3">Last verified</th><th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172B5010]">
                {loading ? (
                  <tr><td colSpan={9} className="py-12 text-center opacity-60">Loading…</td></tr>
                ) : filteredStock.length === 0 ? (
                  <tr><td colSpan={9} className="py-12 text-center opacity-60">No stock recorded yet. Use "Set Stock Count" to record what a centre holds.</td></tr>
                ) : (
                  filteredStock.map((s) => (
                    <tr key={s.key} className="hover:bg-[#FFF4E8]/40">
                      <td className="py-3.5 px-4"><span className="text-sm font-black block">{s.name}</span><span className="text-[11px] opacity-60">{s.category}</span></td>
                      <td className="py-3.5 px-3 font-bold text-[#F4510B]">{s.center}</td>
                      <td className="py-3.5 px-3 text-center font-bold">{s.good}</td>
                      <td className="py-3.5 px-3 text-center">{s.maintenance}</td>
                      <td className="py-3.5 px-3 text-center">{s.damaged}</td>
                      <td className="py-3.5 px-3 text-center">{s.missing}</td>
                      <td className="py-3.5 px-3 text-center"><span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${CONDITION_STYLE[s.condition]}`}>{s.condition}</span></td>
                      <td className="py-3.5 px-3">{s.lastVerifiedAt ? day(s.lastVerifiedAt) : 'Never'}</td>
                      <td className="py-3.5 px-4 text-right">
                        <button type="button" onClick={() => openEdit(s)} className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#172B50] hover:bg-[#F4510B] text-white cursor-pointer">Update</button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs text-[#172B50]">
              <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Equipment</th><th className="py-3 px-3">Location</th><th className="py-3 px-3">Coach</th><th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3 text-center">Qty</th><th className="py-3 px-3">Raised</th><th className="py-3 px-3 text-center">Status</th><th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172B5010]">
                {loading ? (
                  <tr><td colSpan={8} className="py-12 text-center opacity-60">Loading…</td></tr>
                ) : filteredRequests.length === 0 ? (
                  <tr><td colSpan={8} className="py-12 text-center opacity-60">No equipment requests.</td></tr>
                ) : (
                  filteredRequests.map((r) => (
                    <tr key={r.id} className="hover:bg-[#FFF4E8]/40">
                      <td className="py-3.5 px-4"><span className="text-sm font-black block">{r.item}</span>{r.notes && <span className="text-[11px] opacity-60 italic">"{r.notes}"</span>}</td>
                      <td className="py-3.5 px-3 font-bold text-[#F4510B]">{r.center}</td>
                      <td className="py-3.5 px-3">{r.coach}<span className="block text-[11px] opacity-60">{r.coachCode}</span></td>
                      <td className="py-3.5 px-3">{r.typeLabel}</td>
                      <td className="py-3.5 px-3 text-center font-bold">{r.approvedQty && r.approvedQty !== r.qty ? `${r.approvedQty} of ${r.qty}` : r.qty}</td>
                      <td className="py-3.5 px-3">{day(r.createdAt)}</td>
                      <td className="py-3.5 px-3 text-center"><span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${STATUS_STYLE[r.status]}`}>{r.statusLabel}</span></td>
                      <td className="py-3.5 px-4 text-right">
                        {r.status === 'PENDING_REVIEW' ? (
                          <button type="button" onClick={() => openReview(r)} className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#172B50] hover:bg-[#F4510B] text-white cursor-pointer">Review</button>
                        ) : (
                          <span className="text-[11px] opacity-60">{r.reviewNote}</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Pick centre + item */}
      <Modal isOpen={adding} onClose={() => setAdding(false)} title="Set Stock Count" subtitle="Choose where and which equipment you counted." maxWidth="max-w-lg">
        <div className="space-y-4">
          <label className="block text-xs font-bold text-[#172B50]">Location
            <AppSelect value={pick.centerId} onChange={(e) => setPick({ ...pick, centerId: e.target.value })} className={`${field} mt-1`}>
              {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </AppSelect>
          </label>
          <label className="block text-xs font-bold text-[#172B50]">Equipment
            <AppSelect value={pick.itemId} onChange={(e) => setPick({ ...pick, itemId: e.target.value })} className={`${field} mt-1`}>
              {items.filter((i) => i.status === 'ACTIVE').map((i) => <option key={i.id} value={i.id}>{i.name} ({i.category})</option>)}
            </AppSelect>
          </label>
          {items.length === 0 && <p className="text-[11px] text-amber-700">No equipment types yet. Ask the Admin to add them to the equipment list.</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAdding(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
            <button type="button" disabled={!pick.centerId || !pick.itemId} onClick={startAdd} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50">Continue</button>
          </div>
        </div>
      </Modal>

      {/* Update counts */}
      <Modal isOpen={Boolean(editing)} onClose={() => setEditing(null)} title="Update Stock Count" subtitle={editing ? `${editing.name} • ${editing.center}` : ''} maxWidth="max-w-lg">
        <form onSubmit={saveCounts} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {[['good', 'Good'], ['maintenance', 'Needs maintenance'], ['damaged', 'Damaged'], ['missing', 'Missing']].map(([k, label]) => (
              <label key={k} className="text-xs font-bold text-[#172B50]">{label}
                <input type="number" min="0" max="100000" required value={counts[k]} onChange={(e) => setCounts({ ...counts, [k]: e.target.value })} className={`${field} mt-1`} />
              </label>
            ))}
          </div>
          <textarea rows={2} required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason, for example 'Monthly count' (recorded in the audit trail)..." className={field} />
          <label className="flex items-center gap-2 text-xs font-semibold text-[#172B50] cursor-pointer">
            <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} /> I counted this today (marks it verified)
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy || !reason.trim()} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50">Save</button>
          </div>
        </form>
      </Modal>

      {/* Review */}
      <Modal isOpen={Boolean(reviewing)} onClose={() => setReviewing(null)} title="Review Equipment Request" subtitle={reviewing ? `${reviewing.item} • ${reviewing.center} • ${reviewing.coach}` : ''} maxWidth="max-w-lg">
        {reviewing && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-[#FFF4E8]/60 border border-[#172B5012] text-xs text-[#172B50]">
              <p><strong>{reviewing.typeLabel}</strong>, {reviewing.qty} requested</p>
              {reviewing.notes && <p className="italic mt-1">"{reviewing.notes}"</p>}
            </div>
            <label className="block text-xs font-bold text-[#172B50]">Quantity to approve
              <input type="number" min="1" max="10000" value={approvedQty} onChange={(e) => setApprovedQty(e.target.value)} className={`${field} mt-1`} />
            </label>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the coach (required when rejecting)..." className={field} />
            <div className="flex justify-between gap-2 pt-3 border-t border-[#172B5014]">
              <button type="button" disabled={busy || !note.trim()} onClick={() => decide(false)} className="inline-flex items-center gap-1 px-4 py-2 rounded-xl text-xs font-extrabold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer disabled:opacity-50">
                <XCircle className="w-3.5 h-3.5" /> Reject
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setReviewing(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Close</button>
                <button type="button" disabled={busy || !approvedQty} onClick={() => decide(true)} className="inline-flex items-center gap-1 px-5 py-2 rounded-xl text-xs font-extrabold bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
