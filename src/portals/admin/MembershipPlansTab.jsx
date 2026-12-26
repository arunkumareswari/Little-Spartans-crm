import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical, Pencil, Play, Plus, Power, Trash2 } from 'lucide-react';
import Modal from '../../components/common/Modal';
import { MONTH_NAMES, durationLabel, rupees, useMembershipPlansApi } from '../../features/plans/useMembershipPlansApi';

const EMPTY = {
  name: '',
  priceInr: '',
  durationMonths: '',
  paidWeeks: '',
  extraWeeks: '0',
  compensationAllowed: true,
  registrationFeeInr: '',
  reportCardFeeInr: '0',
  breakFeeInr: '',
  noBreak: false,
  jerseyIncluded: false,
  jerseyFeeInr: '',
  batchCertificate: false,
  eventsDiscountPct: '0',
  freeClassFreeze: false,
  paymentWindowMonths: [],
  notes: '',
  reason: '',
};

const MONEY_FIELDS = ['priceInr', 'durationMonths', 'paidWeeks', 'extraWeeks', 'registrationFeeInr', 'reportCardFeeInr', 'breakFeeInr', 'jerseyFeeInr', 'eventsDiscountPct'];

const toForm = (p) => ({
  name: p.name,
  priceInr: String(p.priceInr),
  durationMonths: String(p.durationMonths),
  paidWeeks: String(p.paidWeeks ?? ''),
  extraWeeks: String(p.extraWeeks ?? 0),
  compensationAllowed: p.compensationAllowed !== false,
  registrationFeeInr: String(p.registrationFeeInr),
  reportCardFeeInr: String(p.reportCardFeeInr),
  breakFeeInr: p.breakFeeInr == null ? '' : String(p.breakFeeInr),
  noBreak: p.breakFeeInr == null,
  jerseyIncluded: p.jerseyIncluded,
  jerseyFeeInr: p.jerseyFeeInr == null ? '' : String(p.jerseyFeeInr),
  batchCertificate: p.batchCertificate,
  eventsDiscountPct: String(p.eventsDiscountPct),
  freeClassFreeze: p.freeClassFreeze,
  paymentWindowMonths: p.paymentWindowMonths,
  notes: p.notes || '',
  reason: '',
});

const num = (v) => (v === '' ? null : Number(v));

/** The body the API takes. */
const toBody = (f) => ({
  name: f.name.trim(),
  priceInr: num(f.priceInr),
  durationMonths: num(f.durationMonths),
  paidWeeks: num(f.paidWeeks) ?? (num(f.durationMonths) || 0) * 4,
  extraWeeks: num(f.extraWeeks) ?? 0,
  compensationAllowed: f.compensationAllowed,
  registrationFeeInr: num(f.registrationFeeInr),
  reportCardFeeInr: num(f.reportCardFeeInr) ?? 0,
  breakFeeInr: f.noBreak ? null : num(f.breakFeeInr),
  jerseyIncluded: f.jerseyIncluded,
  jerseyFeeInr: f.jerseyIncluded ? null : num(f.jerseyFeeInr),
  batchCertificate: f.batchCertificate,
  eventsDiscountPct: num(f.eventsDiscountPct) ?? 0,
  freeClassFreeze: f.freeClassFreeze,
  paymentWindowMonths: f.paymentWindowMonths,
  notes: f.notes.trim() || null,
});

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

function Check2({ checked, onChange, children }) {
  return (
    <label className="flex items-center gap-2 text-[13px] font-bold text-[#172B50] cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4 accent-[#F4510B]" />
      <span>{children}</span>
    </label>
  );
}

const windowText = (p) =>
  p.paymentWindowMonths.length === 0
    ? 'Any month'
    : p.paymentWindowMonths.map((m) => MONTH_NAMES[m - 1]).join(', ');

const STATUS_TEXT = {
  deactivate: { title: 'Deactivate plan', subtitle: 'is hidden from new sales. Kids already on it are not affected.', button: 'Deactivate' },
  activate: { title: 'Activate plan', subtitle: 'will be offered for new sales again.', button: 'Activate' },
  delete: { title: 'Delete plan permanently?', subtitle: 'is removed for good. A plan with payments or offers cannot be deleted; deactivate it instead.', button: 'Delete' },
};

/** The row's three-dot menu: Edit, Deactivate or Activate, Delete. Opens fixed so the table's scroll box does not cut it. */
function PlanMenu({ plan, onEdit, onAction }) {
  const [open, setOpen] = useState(null);
  const box = useRef(null);
  const menu = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!box.current?.contains(e.target) && !menu.current?.contains(e.target)) setOpen(null); };
    const away = () => setOpen(null);
    document.addEventListener('mousedown', close);
    window.addEventListener('resize', away);
    window.addEventListener('scroll', away, true);
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('resize', away); window.removeEventListener('scroll', away, true); };
  }, [open]);
  const toggle = (e) => {
    if (open) return setOpen(null);
    const r = e.currentTarget.getBoundingClientRect();
    return setOpen({ top: r.bottom + 4, right: window.innerWidth - r.right });
  };
  const pick = (fn) => () => { setOpen(null); fn(); };
  const item = 'w-full flex items-center gap-2 px-3 py-2 text-xs font-bold text-left hover:bg-[#FFF4E8] cursor-pointer';
  const active = plan.status === 'ACTIVE';
  return (
    <div ref={box} className="relative inline-block">
      <button type="button" onClick={toggle} aria-label="Plan actions" className="p-1.5 rounded-lg text-[#172B50]/70 hover:bg-slate-100 cursor-pointer">
        <MoreVertical className="w-4 h-4" />
      </button>
      {open && createPortal(
        <div ref={menu} role="menu" style={{ top: open.top, right: open.right }} className="fixed z-50 w-40 bg-white border border-[#172B5018] rounded-xl shadow-lg overflow-hidden text-[#172B50]">
          <button type="button" role="menuitem" className={item} onClick={pick(() => onEdit(plan))}>
            <Pencil className="w-3.5 h-3.5" /> Edit
          </button>
          <button type="button" role="menuitem" className={`${item} ${active ? 'text-amber-700' : 'text-emerald-700'}`} onClick={pick(() => onAction(active ? 'deactivate' : 'activate'))}>
            {active ? <Power className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />} {active ? 'Deactivate' : 'Activate'}
          </button>
          <button type="button" role="menuitem" className={`${item} text-rose-600`} onClick={pick(() => onAction('delete'))}>
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
        </div>,
        document.body,
      )}
    </div>
  );
}

export default function MembershipPlansTab() {
  const { plans, isLoading, error, create, update, archive, activate, remove } = useMembershipPlansApi();
  const [editing, setEditing] = useState(null); // null | 'new' | plan
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusTarget, setStatusTarget] = useState(null); // { plan, mode: 'deactivate' | 'activate' | 'delete' }
  const [statusReason, setStatusReason] = useState('');

  const isNew = editing === 'new';
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const openNew = () => {
    setForm(EMPTY);
    setFormError('');
    setEditing('new');
  };
  const openEdit = (plan) => {
    setForm(toForm(plan));
    setFormError('');
    setEditing(plan);
  };

  const moneyChanged = useMemo(() => {
    if (isNew || !editing) return false;
    const before = toBody(toForm(editing));
    const after = toBody(form);
    return MONEY_FIELDS.some((k) => before[k] !== after[k]);
  }, [form, editing, isNew]);

  const toggleMonth = (m) =>
    set({ paymentWindowMonths: form.paymentWindowMonths.includes(m) ? form.paymentWindowMonths.filter((x) => x !== m) : [...form.paymentWindowMonths, m].sort((a, b) => a - b) });

  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    const body = toBody(form);
    if (!body.name) return setFormError('Enter the plan name.');
    for (const [k, label] of [['priceInr', 'price'], ['durationMonths', 'duration in months'], ['registrationFeeInr', 'registration fee']]) {
      if (body[k] == null || Number.isNaN(body[k])) return setFormError(`Enter the ${label}.`);
    }
    if (!form.noBreak && body.breakFeeInr == null) return setFormError('Enter the break fee, or tick "No break option".');
    if (moneyChanged && form.reason.trim().length < 3) return setFormError('Give a reason for the price, fee or duration change.');
    setBusy(true);
    setFormError('');
    const res = isNew ? await create(body) : await update(editing.id, { ...body, ...(moneyChanged ? { confirm: true, reason: form.reason.trim() } : {}) });
    setBusy(false);
    if (res.success) setEditing(null);
    else setFormError(res.error);
  };

  const changeStatus = async (e) => {
    e.preventDefault();
    if (busy || statusReason.trim().length < 3) return;
    setBusy(true);
    const act = { activate, deactivate: archive, delete: remove }[statusTarget.mode];
    const res = await act(statusTarget.plan.id, statusReason.trim());
    setBusy(false);
    if (res.success) setStatusTarget(null);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#172B5012] shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 flex items-center justify-between gap-3 border-b border-[#172B5010]">
          <div>
            <h2 className="text-sm font-extrabold text-[#172B50]">Membership Plans</h2>
            <p className="text-[11px] text-[#172B50]/65 font-medium">One price for every program. Classes = the plan's weeks x the program's classes per week.</p>
          </div>
          <button
            type="button"
            onClick={openNew}
            className="px-3.5 py-2 rounded-xl bg-[#F4510B] text-white text-xs font-extrabold flex items-center gap-1.5 hover:brightness-110 cursor-pointer shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Plan</span>
          </button>
        </div>

        {error && <p className="px-5 py-4 text-xs font-bold text-rose-700">{error.message}</p>}
        {isLoading && <p className="px-5 py-6 text-xs font-medium text-[#172B50]/60">Loading plans...</p>}
        {!isLoading && !error && plans.length === 0 && (
          <p className="px-5 py-8 text-xs font-medium text-[#172B50]/60 text-center">No plans yet. Add the first plan with the button above.</p>
        )}

        {plans.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse text-[#172B50]">
              <thead>
                <tr className="bg-[#FFF9F5] text-[#172B50] border-b border-[#172B5010]">
                  {['Plan', 'Price', 'Duration', 'Weeks', 'Compensation', 'Registration', 'Report Card', 'Break Fee', 'Jersey', 'Certificate', 'Events Discount', 'Sold In', 'Status'].map((h) => (
                    <th key={h} className="py-3.5 px-3 font-extrabold whitespace-nowrap">{h}</th>
                  ))}
                  <th className="py-3.5 px-3 font-extrabold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172B500C]">
                {plans.map((p) => (
                  <tr key={p.id} className={`hover:bg-[#FFF4E8]/30 transition-colors ${p.status === 'INACTIVE' ? 'opacity-60' : ''}`}>
                    <td className="py-3.5 px-3 whitespace-nowrap font-black">{p.name}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-bold">
                      {rupees(p.priceInr)}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{durationLabel(p.durationMonths)}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{p.paidWeeks}{p.extraWeeks > 0 ? ` + ${p.extraWeeks} free` : ''}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{p.compensationAllowed === false ? 'No' : 'Yes'}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{rupees(p.registrationFeeInr)}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{p.reportCardFeeInr === 0 ? 'Free' : rupees(p.reportCardFeeInr)}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{p.breakFeeInr == null ? 'N/A' : p.breakFeeInr === 0 ? 'Free' : rupees(p.breakFeeInr)}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{p.jerseyIncluded ? 'Free' : p.jerseyFeeInr == null ? 'Extra fee' : rupees(p.jerseyFeeInr)}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{p.batchCertificate ? 'Yes' : 'No'}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{p.eventsDiscountPct > 0 ? `${p.eventsDiscountPct}%` : 'None'}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap font-medium">{windowText(p)}</td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${p.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                        {p.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap text-right">
                      <PlanMenu
                        plan={p}
                        onEdit={openEdit}
                        onAction={(mode) => { setStatusReason(''); setStatusTarget({ plan: p, mode }); }}
                      />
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
        title={isNew ? 'Add Membership Plan' : `Edit Plan: ${editing?.name || ''}`}
        maxWidth="max-w-[920px]"
        width="min(920px, calc(100vw - 32px))"
      >
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Field label="Plan name *">
              <input className={inputCls} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Monthly Plan" />
            </Field>
            <Field label="Price (Rs) *">
              <input className={inputCls} type="number" min="0" value={form.priceInr} onChange={(e) => set({ priceInr: e.target.value })} />
            </Field>
            <Field label="Duration (months) *" hint="How long the kid is enrolled">
              <input className={inputCls} type="number" min="1" max="36" value={form.durationMonths} onChange={(e) => set({ durationMonths: e.target.value })} />
            </Field>
            <Field label="Paid weeks *" hint="Weeks of classes the price covers">
              <input className={inputCls} type="number" min="1" max="104" value={form.paidWeeks} onChange={(e) => set({ paidWeeks: e.target.value })} placeholder={form.durationMonths ? String(Number(form.durationMonths) * 4) : ''} />
            </Field>
            <Field label="Free extra weeks" hint="Complimentary weeks, 0 = none">
              <input className={inputCls} type="number" min="0" max="52" value={form.extraWeeks} onChange={(e) => set({ extraWeeks: e.target.value })} />
            </Field>
            <Field label="Registration fee (Rs) *">
              <input className={inputCls} type="number" min="0" value={form.registrationFeeInr} onChange={(e) => set({ registrationFeeInr: e.target.value })} />
            </Field>
            <Field label="Report card fee (Rs)" hint="0 = free">
              <input className={inputCls} type="number" min="0" value={form.reportCardFeeInr} onChange={(e) => set({ reportCardFeeInr: e.target.value })} />
            </Field>
            <Field label="Break fee (Rs)" hint={form.noBreak ? 'This plan has no break option' : '0 = free'}>
              {form.noBreak ? (
                <div className={`${inputCls} bg-slate-50 text-[#172B50]/55 font-semibold`}>Not available</div>
              ) : (
                <input className={inputCls} type="number" min="0" value={form.breakFeeInr} onChange={(e) => set({ breakFeeInr: e.target.value })} />
              )}
            </Field>
            <Field label="Jersey fee (Rs)" hint={form.jerseyIncluded ? 'Jersey is free in this plan' : 'Leave empty if the amount is decided at the sale'}>
              {form.jerseyIncluded ? (
                <div className={`${inputCls} bg-slate-50 text-[#172B50]/55 font-semibold`}>Free</div>
              ) : (
                <input className={inputCls} type="number" min="0" value={form.jerseyFeeInr} onChange={(e) => set({ jerseyFeeInr: e.target.value })} />
              )}
            </Field>
            <Field label="Events & camps discount (%)">
              <input className={inputCls} type="number" min="0" max="100" value={form.eventsDiscountPct} onChange={(e) => set({ eventsDiscountPct: e.target.value })} />
            </Field>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Check2 checked={form.noBreak} onChange={(v) => set({ noBreak: v })}>No break option</Check2>
            <Check2 checked={form.jerseyIncluded} onChange={(v) => set({ jerseyIncluded: v })}>Free jersey</Check2>
            <Check2 checked={form.batchCertificate} onChange={(v) => set({ batchCertificate: v })}>Batch certificate</Check2>
            <Check2 checked={form.compensationAllowed} onChange={(v) => set({ compensationAllowed: v })}>Compensation allowed</Check2>
            <Check2 checked={form.freeClassFreeze} onChange={(v) => set({ freeClassFreeze: v })}>Free class freeze</Check2>
          </div>

          <div className="space-y-4 pt-3">
            <span className="block text-[13px] font-extrabold text-[#172B50]">Sold in these months (leave empty for any month)</span>
            <div className="grid grid-cols-6 sm:grid-cols-12 gap-3 pt-1">
              {MONTH_NAMES.map((name, i) => {
                const on = form.paymentWindowMonths.includes(i + 1);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleMonth(i + 1)}
                    className={`w-full py-2 rounded-full text-[13px] font-bold border cursor-pointer text-center ${on ? 'bg-[#F4510B] text-white border-[#F4510B]' : 'bg-white text-[#172B50] border-[#172B5022] hover:bg-[#FFF4E8]'}`}
                  >
                    {name.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>

          <Field label="Notes">
            <input className={inputCls} value={form.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Optional" />
          </Field>

          {moneyChanged && (
            <Field label="Reason for the price, fee or duration change *" hint="Kept in the audit log with the old and new values">
              <input className={inputCls} value={form.reason} onChange={(e) => set({ reason: e.target.value })} placeholder="e.g. Yearly price revision" />
            </Field>
          )}

          {formError && <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{formError}</p>}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:brightness-110 cursor-pointer shadow-sm disabled:opacity-60 disabled:cursor-not-allowed">
              {busy ? 'Saving...' : isNew ? 'Add Plan' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={statusTarget ? STATUS_TEXT[statusTarget.mode].title : ''}
        subtitle={statusTarget ? `${statusTarget.plan.name} ${STATUS_TEXT[statusTarget.mode].subtitle}` : ''}
      >
        <form onSubmit={changeStatus} className="space-y-4">
          <Field label="Reason *">
            <input className={inputCls} value={statusReason} onChange={(e) => setStatusReason(e.target.value)} placeholder="Why?" />
          </Field>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button type="button" onClick={() => setStatusTarget(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
            <button
              type="submit"
              disabled={busy || statusReason.trim().length < 3}
              className={`px-5 py-2 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${statusTarget?.mode === 'delete' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#172B50] hover:bg-[#F4510B]'}`}
            >
              {statusTarget ? STATUS_TEXT[statusTarget.mode].button : ''}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
