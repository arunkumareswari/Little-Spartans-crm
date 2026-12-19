import React, { useMemo, useState } from 'react';
import { AlertCircle, ClipboardList, Package, Plus, Power, Search, ShieldCheck, Truck } from 'lucide-react';
import Modal from '../../components/common/Modal';
import { useEquipmentApi } from '../../features/equipment/useEquipmentApi';
import { REQUEST_STATUS_LABEL, STATUS_STYLE } from '../../features/equipment/equipmentAdapter';
import AppSelect from '../../components/common/AppSelect';

const CONDITION_STYLE = {
  Good: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Needs Maintenance': 'bg-amber-50 text-amber-700 border-amber-200',
  Damaged: 'bg-rose-50 text-rose-700 border-rose-200',
  Missing: 'bg-purple-50 text-purple-700 border-purple-200',
};
const CATEGORY_HINTS = ['Football', 'Basketball', 'Gymnastics equipment', 'Gymnastics mats', 'Cones', 'Skipping ropes', 'Yoga mats', 'Judo mats', 'Hula hoops', 'Other sports equipment'];
const field = 'w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]';
const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
const emptyItem = { name: '', category: 'Football', unit: 'pcs' };

export default function AdminEquipmentPage() {
  const { stock, requests, items, centers, loading, loadError, adjustStock, saveItem, setItemActive, fulfil } = useEquipmentApi();

  const [tab, setTab] = useState('requests');
  const [centerFilter, setCenterFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  // Equipment type dialog
  const [itemDialog, setItemDialog] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [itemForm, setItemForm] = useState(emptyItem);

  // Stock dialog
  const [editing, setEditing] = useState(null);
  const [counts, setCounts] = useState({ good: '0', maintenance: '0', damaged: '0', missing: '0' });
  const [reason, setReason] = useState('');
  const [pick, setPick] = useState(null);

  const q = search.trim().toLowerCase();
  const centerNames = useMemo(() => [...new Set([...centers.map((c) => c.name), ...stock.map((s) => s.center)])].sort(), [centers, stock]);
  const filteredItems = useMemo(() => items.filter((i) => !q || i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q)), [items, q]);
  const filteredStock = useMemo(
    () => stock.filter((s) => (centerFilter === 'All' || s.center === centerFilter) && (!q || s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q))),
    [stock, centerFilter, q],
  );
  const filteredRequests = useMemo(
    () =>
      requests.filter(
        (r) =>
          (centerFilter === 'All' || r.center === centerFilter) &&
          (statusFilter === 'All' || r.status === statusFilter) &&
          (!q || r.item.toLowerCase().includes(q) || r.coach.toLowerCase().includes(q)),
      ),
    [requests, centerFilter, statusFilter, q],
  );

  const toFulfil = requests.filter((r) => r.status === 'APPROVED').length;
  const kpis = [
    { label: 'Equipment types', value: items.filter((i) => i.status === 'ACTIVE').length, icon: Package },
    { label: 'Units in stock', value: stock.reduce((n, s) => n + s.total, 0), icon: ShieldCheck },
    { label: 'Damaged / missing', value: stock.reduce((n, s) => n + s.damaged + s.missing, 0), icon: AlertCircle },
    { label: 'Approved, to fulfil', value: toFulfil, icon: ClipboardList },
  ];

  const openItem = (item = null) => {
    setEditingItem(item);
    setItemForm(item ? { name: item.name, category: item.category, unit: item.unit } : emptyItem);
    setItemDialog(true);
  };
  const submitItem = async (e) => {
    e.preventDefault();
    setBusy(true);
    const ok = await saveItem(itemForm, editingItem);
    setBusy(false);
    if (ok) setItemDialog(false);
  };

  const openStock = (row) => {
    setEditing(row);
    setCounts({ good: String(row.good), maintenance: String(row.maintenance), damaged: String(row.damaged), missing: String(row.missing) });
    setReason('');
  };
  const openFirstCount = () => setPick({ centerId: centers[0]?.id || '', itemId: items.find((i) => i.status === 'ACTIVE')?.id || '' });
  const startFirstCount = () => {
    const center = centers.find((c) => c.id === pick.centerId);
    const item = items.find((i) => i.id === pick.itemId);
    if (!center || !item) return;
    const existing = stock.find((s) => s.centerId === center.id && s.itemId === item.id);
    setPick(null);
    openStock(existing || { centerId: center.id, center: center.name, itemId: item.id, name: item.name, good: 0, maintenance: 0, damaged: 0, missing: 0 });
  };
  const submitStock = async (e) => {
    e.preventDefault();
    if (!reason.trim()) return;
    setBusy(true);
    const ok = await adjustStock(editing, counts, reason.trim(), true);
    setBusy(false);
    if (ok) setEditing(null);
  };
  const doFulfil = async (r) => {
    setBusy(true);
    await fulfil(r);
    setBusy(false);
  };

  const tabs = [
    ['requests', `Requests${toFulfil ? ` (${toFulfil} to fulfil)` : ''}`],
    ['inventory', 'Inventory'],
    ['items', 'Equipment List'],
  ];
  const th = 'py-3 px-3';

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="bg-white p-5 rounded-2xl border border-[#172B5012] shadow-card">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F4510B]"><Package className="w-3.5 h-3.5" /> Sports Equipment</div>
        <h2 className="text-xl font-extrabold text-[#172B50] tracking-tight mt-0.5">Equipment List, Inventory &amp; Requests</h2>
        <p className="text-xs text-[#172B50] opacity-70 mt-0.5">
          Keep the equipment list, see what every centre holds, and fulfil the requests the Super Coach approved. Photos and stored-equipment audits are coming soon.
        </p>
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
          <div className="flex items-center gap-1 bg-[#FFF4E8] p-1 rounded-xl border border-[#172B5014] overflow-x-auto">
            {tabs.map(([id, label]) => (
              <button key={id} type="button" onClick={() => setTab(id)} className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${tab === id ? 'bg-[#172B50] text-white' : 'text-[#172B50] opacity-75 hover:opacity-100'}`}>{label}</button>
            ))}
          </div>
          {tab === 'items' && (
            <button type="button" onClick={() => openItem()} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F4510B] hover:bg-[#d84306] text-white text-xs font-bold cursor-pointer"><Plus className="w-4 h-4" /> Add Equipment</button>
          )}
          {tab === 'inventory' && (
            <button type="button" onClick={openFirstCount} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F4510B] hover:bg-[#d84306] text-white text-xs font-bold cursor-pointer"><Plus className="w-4 h-4" /> Set Stock Count</button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#172B5010]">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#172B50] opacity-40 absolute left-3 top-1/2 -translate-y-1/2" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search equipment, coach..." className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#172B501A] bg-[#FFF4E8]/40 text-[#172B50]" />
          </div>
          {tab !== 'items' && (
            <AppSelect value={centerFilter} onChange={(e) => setCenterFilter(e.target.value)} className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]">
              <option value="All">All Locations</option>
              {centerNames.map((n) => <option key={n} value={n}>{n}</option>)}
            </AppSelect>
          )}
          {tab === 'requests' && (
            <AppSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]">
              <option value="All">All Statuses</option>
              {Object.entries(REQUEST_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </AppSelect>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'requests' && (
            <table className="w-full text-left text-xs text-[#172B50]">
              <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider">
                <tr><th className="py-3 px-4">Equipment</th><th className={th}>Location</th><th className={th}>Coach</th><th className={th}>Type</th><th className={`${th} text-center`}>Qty</th><th className={th}>Raised</th><th className={`${th} text-center`}>Status</th><th className="py-3 px-4 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-[#172B5010]">
                {loading ? <tr><td colSpan={8} className="py-12 text-center opacity-60">Loading…</td></tr> : filteredRequests.length === 0 ? <tr><td colSpan={8} className="py-12 text-center opacity-60">No equipment requests.</td></tr> : filteredRequests.map((r) => (
                  <tr key={r.id} className="hover:bg-[#FFF4E8]/40">
                    <td className="py-3.5 px-4"><span className="text-sm font-black block">{r.item}</span>{r.notes && <span className="text-[11px] opacity-60 italic">"{r.notes}"</span>}</td>
                    <td className="py-3.5 px-3 font-bold text-[#F4510B]">{r.center}</td>
                    <td className="py-3.5 px-3">{r.coach}<span className="block text-[11px] opacity-60">{r.coachCode}</span></td>
                    <td className="py-3.5 px-3">{r.typeLabel}</td>
                    <td className="py-3.5 px-3 text-center font-bold">{r.approvedQty && r.approvedQty !== r.qty ? `${r.approvedQty} of ${r.qty}` : r.qty}</td>
                    <td className="py-3.5 px-3">{day(r.createdAt)}</td>
                    <td className="py-3.5 px-3 text-center"><span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${STATUS_STYLE[r.status]}`}>{r.statusLabel}</span></td>
                    <td className="py-3.5 px-4 text-right">
                      {r.status === 'APPROVED' ? (
                        <button type="button" disabled={busy} onClick={() => doFulfil(r)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50"><Truck className="w-3 h-3" /> Mark Fulfilled</button>
                      ) : <span className="text-[11px] opacity-60">{r.reviewNote}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'inventory' && (
            <table className="w-full text-left text-xs text-[#172B50]">
              <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider">
                <tr><th className="py-3 px-4">Equipment</th><th className={th}>Location</th><th className={`${th} text-center`}>Good</th><th className={`${th} text-center`}>Maint.</th><th className={`${th} text-center`}>Damaged</th><th className={`${th} text-center`}>Missing</th><th className={`${th} text-center`}>Condition</th><th className={th}>Last verified</th><th className="py-3 px-4 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-[#172B5010]">
                {loading ? <tr><td colSpan={9} className="py-12 text-center opacity-60">Loading…</td></tr> : filteredStock.length === 0 ? <tr><td colSpan={9} className="py-12 text-center opacity-60">No stock recorded yet. Use "Set Stock Count" to record what a centre holds.</td></tr> : filteredStock.map((s) => (
                  <tr key={s.key} className="hover:bg-[#FFF4E8]/40">
                    <td className="py-3.5 px-4"><span className="text-sm font-black block">{s.name}</span><span className="text-[11px] opacity-60">{s.category}</span></td>
                    <td className="py-3.5 px-3 font-bold text-[#F4510B]">{s.center}</td>
                    <td className="py-3.5 px-3 text-center font-bold">{s.good}</td><td className="py-3.5 px-3 text-center">{s.maintenance}</td><td className="py-3.5 px-3 text-center">{s.damaged}</td><td className="py-3.5 px-3 text-center">{s.missing}</td>
                    <td className="py-3.5 px-3 text-center"><span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${CONDITION_STYLE[s.condition]}`}>{s.condition}</span></td>
                    <td className="py-3.5 px-3">{s.lastVerifiedAt ? day(s.lastVerifiedAt) : 'Never'}</td>
                    <td className="py-3.5 px-4 text-right"><button type="button" onClick={() => openStock(s)} className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#172B50] hover:bg-[#F4510B] text-white cursor-pointer">Update</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'items' && (
            <table className="w-full text-left text-xs text-[#172B50]">
              <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider">
                <tr><th className="py-3 px-4">Equipment</th><th className={th}>Category</th><th className={th}>Unit</th><th className={`${th} text-center`}>Status</th><th className="py-3 px-4 text-right">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-[#172B5010]">
                {loading ? <tr><td colSpan={5} className="py-12 text-center opacity-60">Loading…</td></tr> : filteredItems.length === 0 ? <tr><td colSpan={5} className="py-12 text-center opacity-60">No equipment types yet. Click "Add Equipment" to start the list.</td></tr> : filteredItems.map((i) => (
                  <tr key={i.id} className={`hover:bg-[#FFF4E8]/40 ${i.status === 'INACTIVE' ? 'opacity-60' : ''}`}>
                    <td className="py-3.5 px-4 text-sm font-black">{i.name}</td>
                    <td className="py-3.5 px-3">{i.category}</td>
                    <td className="py-3.5 px-3">{i.unit}</td>
                    <td className="py-3.5 px-3 text-center"><span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${i.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>{i.status === 'ACTIVE' ? 'Active' : 'Inactive'}</span></td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button type="button" onClick={() => openItem(i)} className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#FFF4E8] text-[#172B50] hover:bg-[#172B50] hover:text-white cursor-pointer">Edit</button>
                        <button type="button" onClick={() => setItemActive(i, i.status === 'INACTIVE')} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${i.status === 'ACTIVE' ? 'text-amber-700 bg-amber-50 hover:bg-amber-100' : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'}`}><Power className="w-3 h-3" /> {i.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <Modal isOpen={itemDialog} onClose={() => setItemDialog(false)} title={editingItem ? `Edit Equipment: ${editingItem.name}` : 'Add Equipment'} subtitle="One entry per kind of equipment. Counts per centre are set in Inventory." maxWidth="max-w-lg">
        <form onSubmit={submitItem} className="space-y-4">
          <label className="block text-xs font-bold text-[#172B50]">Name *<input type="text" required minLength={2} value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} placeholder="e.g., Size 4 Match Footballs" className={`${field} mt-1`} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-bold text-[#172B50]">Category *<input type="text" required minLength={2} list="equipment-categories" value={itemForm.category} onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })} className={`${field} mt-1`} /></label>
            <label className="block text-xs font-bold text-[#172B50]">Unit<input type="text" value={itemForm.unit} onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })} placeholder="pcs" className={`${field} mt-1`} /></label>
          </div>
          <datalist id="equipment-categories">{CATEGORY_HINTS.map((c) => <option key={c} value={c} />)}</datalist>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button type="button" onClick={() => setItemDialog(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50">{editingItem ? 'Save Changes' : 'Add Equipment'}</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={Boolean(pick)} onClose={() => setPick(null)} title="Set Stock Count" subtitle="Choose where and which equipment you counted." maxWidth="max-w-lg">
        {pick && (
          <div className="space-y-4">
            <label className="block text-xs font-bold text-[#172B50]">Location<AppSelect value={pick.centerId} onChange={(e) => setPick({ ...pick, centerId: e.target.value })} className={`${field} mt-1`}>{centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</AppSelect></label>
            <label className="block text-xs font-bold text-[#172B50]">Equipment<AppSelect value={pick.itemId} onChange={(e) => setPick({ ...pick, itemId: e.target.value })} className={`${field} mt-1`}>{items.filter((i) => i.status === 'ACTIVE').map((i) => <option key={i.id} value={i.id}>{i.name} ({i.category})</option>)}</AppSelect></label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPick(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
              <button type="button" disabled={!pick.centerId || !pick.itemId} onClick={startFirstCount} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50">Continue</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={Boolean(editing)} onClose={() => setEditing(null)} title="Update Stock Count" subtitle={editing ? `${editing.name} • ${editing.center}` : ''} maxWidth="max-w-lg">
        <form onSubmit={submitStock} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {[['good', 'Good'], ['maintenance', 'Needs maintenance'], ['damaged', 'Damaged'], ['missing', 'Missing']].map(([k, label]) => (
              <label key={k} className="text-xs font-bold text-[#172B50]">{label}<input type="number" min="0" max="100000" required value={counts[k]} onChange={(e) => setCounts({ ...counts, [k]: e.target.value })} className={`${field} mt-1`} /></label>
            ))}
          </div>
          <textarea rows={2} required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason, for example 'Monthly count' (recorded in the audit trail)..." className={field} />
          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy || !reason.trim()} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50">Save</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
