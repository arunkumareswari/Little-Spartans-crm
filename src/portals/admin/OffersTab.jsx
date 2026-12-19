import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MoreVertical, Pencil, Play, Plus, Square } from 'lucide-react';
import { createPortal } from 'react-dom';
import Modal from '../../components/common/Modal';
import { rupees } from '../../features/plans/useMembershipPlansApi';
import { useOffersApi } from '../../features/plans/useOffersApi';
import { formatDisplayDate } from '../../services/enquiryFunnelService';
import { DateInput } from '../../components/common/DateTimeInputs';
import AppSelect from '../../components/common/AppSelect';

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
const STATE_LABEL = { RUNNING: 'Running', UPCOMING: 'Upcoming', ENDED: 'Ended', ARCHIVED: 'Stopped' };

/** The row's three-dot menu: Edit, and Stop or Start again. Closes on a click outside. */
function RowMenu({ offer, onEdit, onStatus }) {
  const [open, setOpen] = useState(null); // where the menu opens (fixed, so the table's scroll box does not cut it)
  const box = useRef(null);
  const menu = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!box.current?.contains(e.target) && !menu.current?.contains(e.target)) setOpen(null); };
    const away = () => setOpen(null);
    document.addEventListener('mousedown', close);
    window.addEventListener('resize', away);
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('resize', away); };
  }, [open]);
  const toggle = (e) => {
    if (open) return setOpen(null);
    const r = e.currentTarget.getBoundingClientRect();
    return setOpen({ top: r.bottom + 4, right: window.innerWidth - r.right });
  };
  const item = 'w-full flex items-center gap-2 px-3 py-2 text-xs font-bold text-left hover:bg-[#FFF4E8] cursor-pointer';
  const stopped = offer.status === 'INACTIVE';
  return (
    <div ref={box} className="relative inline-block">
      <button type="button" onClick={toggle} aria-label="Offer actions" className="p-1.5 rounded-lg text-[#172B50]/70 hover:bg-slate-100 cursor-pointer">
        <MoreVertical className="w-4 h-4" />
      </button>
      {open && createPortal(
        <div ref={menu} role="menu" style={{ top: open.top, right: open.right }} className="fixed z-50 w-40 bg-white border border-[#172B5018] rounded-xl shadow-lg overflow-hidden text-[#172B50]">
          <button type="button" role="menuitem" className={item} onClick={() => { setOpen(null); onEdit(offer); }}>
            <Pencil className="w-3.5 h-3.5" /> Edit
          </button>
          <button type="button" role="menuitem" className={`${item} ${stopped ? 'text-emerald-700' : 'text-rose-600'}`} onClick={() => { setOpen(null); onStatus(offer); }}>
            {stopped ? <Play className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />} {stopped ? 'Start again' : 'Stop'}
          </button>
        </div>,
        document.body,
      )}
    </div>
  );
}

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
  const { offers, plans, allPlans, isLoading, error, create, update, archive, activate, stats } = useOffersApi();
  const [details, setDetails] = useState(null); // the offer whose numbers are open
  const [editing, setEditing] = useState(null); // null | 'new' | offer
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusTarget, setStatusTarget] = useState(null);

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
    if (busy) return;
    setBusy(true);
    const res = statusTarget.activate ? await activate(statusTarget.offer.id) : await archive(statusTarget.offer.id);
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
                  {['Offer', 'Discount', 'Applies To', 'From', 'Until', 'Promo Code', 'Limit', 'Enquiries', 'Enrolled', 'Status'].map((h) => (
                    <th key={h} className="py-3.5 px-3 font-extrabold whitespace-nowrap">{h}</th>
                  ))}
                  <th className="py-3.5 px-3 font-extrabold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172B500C]">
                {offers.map((o) => (
                  <tr key={o.id} className={`hover:bg-[#FFF4E8]/30 transition-colors ${o.state === 'ARCHIVED' || o.state === 'ENDED' ? 'opacity-70' : ''}`}>
                    <td className="py-3.5 px-3 whitespace-nowrap font-black">
                      <button type="button" onClick={() => setDetails(o)} className="font-black text-left hover:text-[#F4510B] hover:underline cursor-pointer" title="See enquiries and enrolments by program">{o.name}</button>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-bold text-[#F4510B]">{discountText(o)}</td>
                    <td className="py-3.5 px-3 font-medium max-w-[260px]">
                      {o.allPlans ? 'All plans' : o.planIds.map((id) => planName.get(id) || 'Plan').join(', ')}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{formatDisplayDate(o.startsOn)}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{o.endsOn ? formatDisplayDate(o.endsOn) : 'No end date'}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{o.promoCode || '-'}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{o.maxRedemptions ?? 'No limit'}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-bold">{stats.get(o.id)?.enquiries ?? '-'}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-bold">{stats.get(o.id)?.enrolled ?? '-'}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${STATE_STYLE[o.state]}`}>{STATE_LABEL[o.state]}</span>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap text-right">
                      <RowMenu offer={o} onEdit={openEdit} onStatus={(x) => setStatusTarget({ offer: x, activate: x.status === 'INACTIVE' })} />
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
              <AppSelect className={inputCls} value={form.discountType} onChange={(e) => set({ discountType: e.target.value })}>
                <option value="PERCENT">Percentage (%)</option>
                <option value="FLAT">Flat amount (Rs)</option>
              </AppSelect>
            </Field>
            <Field label={form.discountType === 'PERCENT' ? 'Discount (%) *' : 'Discount (Rs) *'}>
              <input className={inputCls} type="number" min="1" max={form.discountType === 'PERCENT' ? 100 : undefined} value={form.discountValue} onChange={(e) => set({ discountValue: e.target.value })} />
            </Field>
            <Field label="Promo code" hint="Optional">
              <input className={inputCls} value={form.promoCode} onChange={(e) => set({ promoCode: e.target.value })} placeholder="e.g. DIWALI26" />
            </Field>
            <Field label="Starts on *">
              <DateInput className={inputCls} value={form.startsOn} onChange={(e) => set({ startsOn: e.target.value })} />
            </Field>
            <Field label="Ends on" hint="Empty = no end date">
              <DateInput className={inputCls} value={form.endsOn} onChange={(e) => set({ endsOn: e.target.value })} />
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
        title={statusTarget?.activate ? 'Start offer again' : 'Stop offer'}
        subtitle={statusTarget ? `${statusTarget.offer.name} ${statusTarget.activate ? 'can be used on new payments again.' : 'stops applying to new payments. Payments that already used it are not affected.'}` : ''}
      >
        <form onSubmit={changeStatus} className="space-y-4">
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setStatusTarget(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className={`px-5 py-2 rounded-xl text-xs font-extrabold text-white ${statusTarget?.activate ? 'bg-emerald-600' : 'bg-rose-600'} hover:brightness-110 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed`}>
              {statusTarget?.activate ? 'Start Again' : 'Stop Offer'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={Boolean(details)} onClose={() => setDetails(null)} title={details ? `${details.name}: how it did` : ''} subtitle={details ? `Enquiries from ${formatDisplayDate(details.startsOn)} to ${details.endsOn ? formatDisplayDate(details.endsOn) : 'today'}; enrolled = paid with this offer` : ''}>
        {details && (() => {
          const s = stats.get(details.id);
          if (!s) return <p className="text-xs text-[#172B50]/60">Loading...</p>;
          const card = (label, value, sub) => (
            <div className="rounded-xl border border-[#172B5012] bg-[#FFF9F5] px-3.5 py-3">
              <p className="text-[11px] font-bold text-[#172B50]/60">{label}</p>
              <p className="text-xl font-black text-[#172B50]">{value}</p>
              {sub && <p className="text-[11px] font-semibold text-[#172B50]/55">{sub}</p>}
            </div>
          );
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {card('Enquiries', s.enquiries)}
                {card('Enrolled', s.enrolled, s.discountInr ? `${rupees(s.discountInr)} off in all` : null)}
              </div>
              {s.byProgram.length === 0 ? <p className="text-xs text-[#172B50]/60 text-center py-4">No enquiries or payments yet.</p> : (
                <table className="w-full text-left text-xs text-[#172B50] border-collapse">
                  <thead>
                    <tr className="bg-[#FFF9F5] border-b border-[#172B5010]">
                      {['Program', 'Enquiries', 'Enrolled'].map((h) => <th key={h} className="py-2.5 px-3 font-extrabold">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#172B500C]">
                    {s.byProgram.map((r) => (
                      <tr key={r.programName}>
                        <td className="py-2.5 px-3 font-bold">{r.programName}</td>
                        <td className="py-2.5 px-3">{r.enquiries}</td>
                        <td className="py-2.5 px-3">{r.enrolled}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
