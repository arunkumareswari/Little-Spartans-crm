import React, { useMemo, useState } from 'react';
import { Archive, Pencil, Plus, RotateCcw } from 'lucide-react';
import Modal from '../../components/common/Modal';
import { rupees } from '../../features/plans/useMembershipPlansApi';
import { useOffersApi } from '../../features/plans/useOffersApi';
import { formatDisplayDate } from '../../services/enquiryFunnelService';

const EMPTY = {
  name: '',
  discountType: 'PERCENT',
  discountValue: '',
  startsOn: '',
  endsOn: '',
  allPlans: true,
  planIds: [],
  promoCode: '',
  maxRedemptions: '',
  notes: '',
  reason: '',
};

const toForm = (o) => ({
  name: o.name,
  discountType: o.discountType,
  discountValue: String(o.discountValue),
  startsOn: o.startsOn,
  endsOn: o.endsOn || '',
  allPlans: o.allPlans,
  planIds: o.planIds,
  promoCode: o.promoCode || '',
  maxRedemptions: o.maxRedemptions == null ? '' : String(o.maxRedemptions),
  notes: o.notes || '',
  reason: '',
});

const num = (v) => (v === '' ? null : Number(v));

const toBody = (f) => ({
  name: f.name.trim(),
  discountType: f.discountType,
  discountValue: num(f.discountValue),
  startsOn: f.startsOn,
  endsOn: f.endsOn || null,
  allPlans: f.allPlans,
  planIds: f.allPlans ? [] : f.planIds,
  promoCode: f.promoCode.trim() || null,
  maxRedemptions: num(f.maxRedemptions),
  notes: f.notes.trim() || null,
});

const discountText = (o) => (o.discountType === 'PERCENT' ? `${o.discountValue}% off` : `${rupees(o.discountValue)} off`);

const STATE_STYLE = {
  RUNNING: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  UPCOMING: 'bg-blue-50 text-blue-700 border-blue-200',
  ENDED: 'bg-slate-100 text-slate-600 border-slate-200',
  ARCHIVED: 'bg-slate-100 text-slate-500 border-slate-200',
};
const STATE_LABEL = { RUNNING: 'Running', UPCOMING: 'Upcoming', ENDED: 'Ended', ARCHIVED: 'Archived' };

function Field({ label, children, hint }) {
  return (
    <label className="block space-y-1">
      <span className="text-[13px] font-extrabold text-[#172B50]">{label}</span>
      {children}
      {hint && <span className="block text-xs text-[#172B50]/60 font-medium">{hint}</span>}
    </label>
  );
}

const inputCls = 'w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#172B5022] text-[#172B50] bg-white';

export default function OffersTab() {
  const { offers, plans, allPlans, isLoading, error, create, update, archive, activate } = useOffersApi();
  const [editing, setEditing] = useState(null); // null | 'new' | offer
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusReason, setStatusReason] = useState('');

  const isNew = editing === 'new';
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const planName = useMemo(() => new Map(allPlans.map((p) => [p.id, p.name])), [allPlans]);

  const openNew = () => {
    setForm(EMPTY);
    setFormError('');
    setEditing('new');
  };
  const openEdit = (offer) => {
    setForm(toForm(offer));
    setFormError('');
    setEditing(offer);
  };

  const discountChanged = useMemo(() => {
    if (isNew || !editing) return false;
    return editing.discountType !== form.discountType || String(editing.discountValue) !== String(form.discountValue);
  }, [form, editing, isNew]);

  const togglePlan = (id) => set({ planIds: form.planIds.includes(id) ? form.planIds.filter((x) => x !== id) : [...form.planIds, id] });

  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    const body = toBody(form);
    if (!body.name) return setFormError('Enter the offer name.');
    if (!body.discountValue) return setFormError('Enter the discount.');
    if (body.discountType === 'PERCENT' && body.discountValue > 100) return setFormError('A percentage cannot be more than 100.');
    if (!body.startsOn) return setFormError('Pick the date the offer starts.');
    if (body.endsOn && body.endsOn < body.startsOn) return setFormError('The offer cannot end before it starts.');
    if (!body.allPlans && body.planIds.length === 0) return setFormError('Pick the plans, or choose all plans.');
    if (discountChanged && form.reason.trim().length < 3) return setFormError('Give a reason for the discount change.');
    setBusy(true);
    setFormError('');
    const res = isNew ? await create(body) : await update(editing.id, { ...body, ...(discountChanged ? { confirm: true, reason: form.reason.trim() } : {}) });
    setBusy(false);
    if (res.success) setEditing(null);
    else setFormError(res.error);
  };

  const changeStatus = async (e) => {
    e.preventDefault();
    if (busy || statusReason.trim().length < 3) return;
    setBusy(true);
    const res = statusTarget.activate ? await activate(statusTarget.offer.id, statusReason.trim()) : await archive(statusTarget.offer.id, statusReason.trim());
    setBusy(false);
    if (res.success) setStatusTarget(null);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#172B5012] shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 flex items-center justify-between gap-3 border-b border-[#172B5010]">
          <div>
            <h2 className="text-sm font-extrabold text-[#172B50]">Offers</h2>
            <p className="text-[11px] text-[#172B50]/65 font-medium">Festival and referral discounts on chosen plans. The plan price itself never changes.</p>
          </div>
          <button
            type="button"
            onClick={openNew}
            className="px-3.5 py-2 rounded-xl bg-[#F4510B] text-white text-xs font-extrabold flex items-center gap-1.5 hover:brightness-110 cursor-pointer shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Offer</span>
          </button>
        </div>

        {error && <p className="px-5 py-4 text-xs font-bold text-rose-700">{error.message}</p>}
        {isLoading && <p className="px-5 py-6 text-xs font-medium text-[#172B50]/60">Loading offers...</p>}
        {!isLoading && !error && offers.length === 0 && (
          <p className="px-5 py-8 text-xs font-medium text-[#172B50]/60 text-center">No offers yet. Add one for the next festival.</p>
        )}

        {offers.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse text-[#172B50]">
              <thead>
                <tr className="bg-[#FFF9F5] text-[#172B50] border-b border-[#172B5010]">
                  {['Offer', 'Discount', 'Applies To', 'From', 'Until', 'Promo Code', 'Limit', 'Status'].map((h) => (
                    <th key={h} className="py-3.5 px-3 font-extrabold whitespace-nowrap">{h}</th>
                  ))}
                  <th className="py-3.5 px-3 font-extrabold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172B500C]">
                {offers.map((o) => (
                  <tr key={o.id} className={`hover:bg-[#FFF4E8]/30 transition-colors ${o.state === 'ARCHIVED' || o.state === 'ENDED' ? 'opacity-70' : ''}`}>
                    <td className="py-3.5 px-3 whitespace-nowrap font-black">{o.name}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-bold text-[#F4510B]">{discountText(o)}</td>
                    <td className="py-3.5 px-3 font-medium max-w-[260px]">
                      {o.allPlans ? 'All plans' : o.planIds.map((id) => planName.get(id) || 'Plan').join(', ')}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{formatDisplayDate(o.startsOn)}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{o.endsOn ? formatDisplayDate(o.endsOn) : 'No end date'}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{o.promoCode || '-'}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{o.maxRedemptions ?? 'No limit'}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${STATE_STYLE[o.state]}`}>{STATE_LABEL[o.state]}</span>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap text-right space-x-1.5">
                      <button type="button" onClick={() => openEdit(o)} className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 cursor-pointer" title="Edit offer">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => { setStatusReason(''); setStatusTarget({ offer: o, activate: o.status === 'INACTIVE' }); }}
                        className="p-1.5 rounded-lg text-[#172B50] hover:bg-slate-100 cursor-pointer"
                        title={o.status === 'ACTIVE' ? 'Archive offer (stop it applying to new sales)' : 'Make the offer active again'}
                      >
                        {o.status === 'ACTIVE' ? <Archive className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        isOpen={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={isNew ? 'Add Offer' : `Edit Offer: ${editing?.name || ''}`}
        maxWidth="max-w-[920px]"
        width="min(920px, calc(100vw - 32px))"
      >
        <form onSubmit={save} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Field label="Offer name *">
              <input className={inputCls} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Diwali 2026" />
            </Field>
            <Field label="Discount type *">
              <select className={inputCls} value={form.discountType} onChange={(e) => set({ discountType: e.target.value })}>
                <option value="PERCENT">Percentage (%)</option>
                <option value="FLAT">Flat amount (Rs)</option>
              </select>
            </Field>
            <Field label={form.discountType === 'PERCENT' ? 'Discount (%) *' : 'Discount (Rs) *'}>
              <input className={inputCls} type="number" min="1" max={form.discountType === 'PERCENT' ? 100 : undefined} value={form.discountValue} onChange={(e) => set({ discountValue: e.target.value })} />
            </Field>
            <Field label="Promo code" hint="Optional">
              <input className={inputCls} value={form.promoCode} onChange={(e) => set({ promoCode: e.target.value })} placeholder="e.g. DIWALI26" />
            </Field>
            <Field label="Starts on *">
              <input className={inputCls} type="date" value={form.startsOn} onChange={(e) => set({ startsOn: e.target.value })} />
            </Field>
            <Field label="Ends on" hint="Empty = no end date">
              <input className={inputCls} type="date" value={form.endsOn} onChange={(e) => set({ endsOn: e.target.value })} />
            </Field>
            <Field label="Maximum uses" hint="Empty = no limit">
              <input className={inputCls} type="number" min="1" value={form.maxRedemptions} onChange={(e) => set({ maxRedemptions: e.target.value })} />
            </Field>
          </div>

          <div className="space-y-4">
            <span className="block text-[13px] font-extrabold text-[#172B50]">Applies to</span>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => set({ allPlans: true })}
                className={`px-4 py-2 rounded-full text-[13px] font-bold border cursor-pointer ${form.allPlans ? 'bg-[#F4510B] text-white border-[#F4510B]' : 'bg-white text-[#172B50] border-[#172B5022] hover:bg-[#FFF4E8]'}`}
              >
                All plans
              </button>
              {plans.map((p) => {
                const on = !form.allPlans && form.planIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => { if (form.allPlans) set({ allPlans: false, planIds: [p.id] }); else togglePlan(p.id); }}
                    className={`px-4 py-2 rounded-full text-[13px] font-bold border cursor-pointer ${on ? 'bg-[#F4510B] text-white border-[#F4510B]' : 'bg-white text-[#172B50] border-[#172B5022] hover:bg-[#FFF4E8]'}`}
                  >
                    {p.name}
                  </button>
                );
              })}
            </div>
          </div>

          <Field label="Notes">
            <input className={inputCls} value={form.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Optional" />
          </Field>

          {discountChanged && (
            <Field label="Reason for the discount change *" hint="Kept in the audit log with the old and new values">
              <input className={inputCls} value={form.reason} onChange={(e) => set({ reason: e.target.value })} placeholder="e.g. Bigger festival push" />
            </Field>
          )}

          {formError && <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{formError}</p>}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:brightness-110 cursor-pointer shadow-sm disabled:opacity-60 disabled:cursor-not-allowed">
              {busy ? 'Saving...' : isNew ? 'Add Offer' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={statusTarget?.activate ? 'Make offer active again' : 'Archive offer'}
        subtitle={statusTarget ? `${statusTarget.offer.name} ${statusTarget.activate ? 'can be used on new sales again.' : 'stops applying to new sales. Enrolments that used it are not affected.'}` : ''}
      >
        <form onSubmit={changeStatus} className="space-y-4">
          <Field label="Reason *">
            <input className={inputCls} value={statusReason} onChange={(e) => setStatusReason(e.target.value)} placeholder="Why?" />
          </Field>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button type="button" onClick={() => setStatusTarget(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy || statusReason.trim().length < 3} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#172B50] text-white hover:bg-[#F4510B] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed">
              {statusTarget?.activate ? 'Make Active' : 'Archive'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
