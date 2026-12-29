import React, { useEffect, useMemo, useState } from 'react';
import Modal from '../../components/common/Modal';
import { useQuery } from '@tanstack/react-query';
import { listPrograms } from '../../services/catalogue';
import { listOffers } from '../../services/offers';
import { listPlans } from '../../services/membershipPlans';
import { searchKids } from '../../services/payments';
import { METHOD_LABEL } from '../../features/plans/usePaymentsApi';
import { ProofPicker, proofUrl } from './PaymentProof';
import { DateInput, MonthInput } from '../../components/common/DateTimeInputs';
import AppSelect from '../../components/common/AppSelect';

const inputCls = 'w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#172B5022] text-[#172B50] bg-white';
const pad = (n) => String(n).padStart(2, '0');
const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const today = localDay;
const thisMonth = () => today().slice(0, 7);

function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const emptyForm = () => ({ programId: '', planId: '', offerId: '', periodFrom: thisMonth(), periodTo: thisMonth(), amountInr: '', discountInr: '', registrationFeeInr: '', method: 'CASH', reference: '', paidOn: today(), notes: '', proof: null });

function Field({ label, children, hint }) {
  return (
    <label className="block space-y-1">
      <span className="text-[13px] font-extrabold text-[#172B50]">{label}</span>
      {children}
      {hint && <span className="block text-xs text-[#172B50]/60 font-medium">{hint}</span>}
    </label>
  );
}

// The fields Edit compares; only the changed ones are sent (server: PaymentService.edit).
const EDITABLE = ['childId', 'programId', 'planId', 'offerId', 'periodFrom', 'periodTo', 'amountInr', 'discountInr', 'registrationFeeInr', 'method', 'paidOn', 'reference', 'notes'];

const formOf = (p) => ({
  programId: p.programId || '', planId: p.planId || '', offerId: p.offerId || '', periodFrom: p.periodFrom, periodTo: p.periodTo,
  amountInr: String(p.amountInr), discountInr: p.discountInr ? String(p.discountInr) : '', registrationFeeInr: p.registrationFeeInr ? String(p.registrationFeeInr) : '', method: p.method, reference: p.reference || '',
  paidOn: p.paidOn, notes: p.notes || '', proof: null,
});

/**
 * Record a payment received from a parent. With `kid` the kid is fixed (kid profile); otherwise the kid is searched.
 * With `payment` it edits that payment (the audit log keeps before and after). `onVoid` offers Void for a payment entered by mistake.
 */
export default function AddPaymentModal({ isOpen, onClose, onSave, kid = null, month = '', payment = null, onVoid = null }) {
  const [form, setForm] = useState(emptyForm());
  const [picked, setPicked] = useState(kid);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(0); // highlighted row of the kid search list
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    if (!isOpen) return;
    if (payment) {
      setForm(formOf(payment));
      setPicked({ id: payment.childId, code: payment.childCode, name: payment.childName, programId: payment.programId || '' });
    } else {
      setForm({ ...emptyForm(), ...(month ? { periodFrom: month, periodTo: month } : {}) });
      setPicked(kid);
    }
    setSearch(''); setError('');
    // The kid is compared by id and plan: a parent that re-renders must not clear what was typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, kid?.id, kid?.planId, month, payment]);

  const kids = useQuery({ queryKey: ['payment-kid-search', search], queryFn: () => searchKids(search), enabled: isOpen && !kid && search.trim().length >= 1 });
  const programs = useQuery({ queryKey: ['programs-active'], queryFn: listPrograms, enabled: isOpen });
  const plans = useQuery({ queryKey: ['membership-plans'], queryFn: () => listPlans(), enabled: isOpen });
  const offers = useQuery({ queryKey: ['offers'], queryFn: () => listOffers(), enabled: isOpen });

  const matches = kids.data || [];
  const pickKid = (k) => setPicked({ id: k.id, code: k.code, name: [k.firstName, k.lastName].filter(Boolean).join(' '), programId: k.current?.program?.id || '', planId: k.current?.plan?.id || '' });
  const onSearchKey = (e) => {
    if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
    e.preventDefault(); // Enter picks the kid here; it must not submit the form
    if (matches.length === 0) return;
    if (e.key === 'Enter') return pickKid(matches[Math.min(active, matches.length - 1)]);
    const next = (active + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length;
    setActive(next);
    document.getElementById(`pay-kid-${matches[next].id}`)?.scrollIntoView?.({ block: 'nearest' });
  };

  // The kid's current program is the starting choice.
  useEffect(() => {
    const id = picked?.programId;
    if (id) setForm((f) => (f.programId ? f : { ...f, programId: id }));
  }, [picked]);

  const activePlans = (plans.data || []).filter((p) => p.status === 'ACTIVE');
  const plan = activePlans.find((p) => p.id === form.planId) || null;
  const runningOffers = useMemo(
    () => (offers.data || []).filter((o) => o.state === 'RUNNING' && (!plan ? o.allPlans : o.allPlans || o.planIds.includes(plan.id))),
    [offers.data, plan],
  );
  const offer = runningOffers.find((o) => o.id === form.offerId) || null;
  // When no offer fits the chosen plan, say which plans the running offers are for.
  const offerHint = (() => {
    if (runningOffers.length > 0 || form.offerId) return undefined;
    const running = (offers.data || []).filter((o) => o.state === 'RUNNING');
    if (running.length === 0) return 'No offer is running now.';
    const planName = (id) => (plans.data || []).find((p) => p.id === id)?.name;
    const parts = running.map((o) => `${o.name} is for ${o.allPlans ? 'all plans' : o.planIds.map(planName).filter(Boolean).join(', ')}`);
    return `${plan ? `No offer for ${plan.name}. ` : 'Pick a plan to use an offer. '}${parts.join('; ')}.`;
  })();

  // The plan the kid is enrolled on covers the months of its classes (13 weeks from 26 Dec end in March).
  const packEnd = (p, from) => (picked?.periodTo && p.id === picked.planId && from === picked.periodFrom ? picked.periodTo : '');
  // Plan price less the offer, plus the registration fee.
  const suggest = (nextPlan, nextOffer, from, registration = Number(form.registrationFeeInr) || 0) => {
    if (!nextPlan) return {};
    const off = nextOffer ? (nextOffer.discountType === 'PERCENT' ? Math.round((nextPlan.priceInr * nextOffer.discountValue) / 100) : nextOffer.discountValue) : 0;
    return { discountInr: off ? String(off) : '', amountInr: String(Math.max(0, nextPlan.priceInr - off) + registration), periodTo: packEnd(nextPlan, from) || addMonths(from, nextPlan.durationMonths - 1) };
  };
  const pickPlan = (id) => {
    const p = activePlans.find((x) => x.id === id) || null;
    set({ planId: id, offerId: '', ...suggest(p, null, form.periodFrom) });
  };
  const pickOffer = (id) => set({ offerId: id, ...suggest(plan, runningOffers.find((o) => o.id === id) || null, form.periodFrom) });
  const setRegistration = (value) => set({ registrationFeeInr: value, ...(plan ? { amountInr: suggest(plan, offer, form.periodFrom, Number(value) || 0).amountInr } : {}) });
  const pickFrom = (from) => set({ periodFrom: from, ...(plan ? { periodTo: packEnd(plan, from) || addMonths(from, plan.durationMonths - 1) } : form.periodTo < from ? { periodTo: from } : {}) });

  // The plan the kid is enrolled on is the starting choice for a new payment.
  const enrolledPlan = (plans.data || []).find((p) => p.id === picked?.planId) || null;
  useEffect(() => {
    if (payment || !isOpen || !enrolledPlan || enrolledPlan.status !== 'ACTIVE') return;
    setForm((f) => (f.planId || f.amountInr ? f : { ...f, planId: enrolledPlan.id, ...suggest(enrolledPlan, null, f.periodFrom) }));
  }, [enrolledPlan, isOpen, payment]);
  const planHint = !payment && enrolledPlan && form.planId && form.planId !== enrolledPlan.id ? `The kid is enrolled on ${enrolledPlan.name}. The class count follows that plan.` : undefined;

  const current = () => ({
    childId: picked?.id, programId: form.programId || null, planId: form.planId || null, offerId: form.offerId || null,
    periodFrom: form.periodFrom, periodTo: form.periodTo, amountInr: Number(form.amountInr), discountInr: Number(form.discountInr) || 0, registrationFeeInr: Number(form.registrationFeeInr) || 0,
    method: form.method, reference: form.reference.trim() || null, paidOn: form.paidOn, notes: form.notes.trim() || null,
  });
  // Edit sends only what changed.
  const editBody = () => {
    const now = current();
    const out = {};
    for (const k of EDITABLE) if (now[k] !== (payment[k] ?? null)) out[k] = now[k];
    return { ...out, ...(form.proof ? { proof: form.proof.dataUrl } : {}) };
  };

  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    const amount = Number(form.amountInr);
    if (!picked) return setError('Pick the kid.');
    if (!form.periodFrom || !form.periodTo) return setError('Pick the month(s) this payment is for.');
    if (form.periodTo < form.periodFrom) return setError('The last month cannot be before the first month.');
    if (!amount || amount < 1) return setError('Enter the amount received.');
    if ((Number(form.registrationFeeInr) || 0) > amount + (Number(form.discountInr) || 0)) return setError('The registration fee cannot be more than the amount received.');
    if (!form.paidOn) return setError('Pick the date it was paid.');
    setBusy(true);
    setError('');
    const res = await onSave(payment ? editBody() : {
      ...current(),
      ...(form.proof ? { proof: form.proof.dataUrl } : {}),
    });
    setBusy(false);
    if (res.success) onClose(true); else setError(res.error);
  };

  return (
    <Modal isOpen={isOpen} onClose={() => onClose(false)} title={payment ? `Edit Payment · ${payment.receiptNo}` : 'Add Payment'} maxWidth="max-w-[920px]" width="min(920px, calc(100vw - 32px))">
      <form onSubmit={save} className="space-y-5">
        <div className="space-y-1">
          <span className="text-[13px] font-extrabold text-[#172B50]">Kid *</span>
          {picked ? (
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[#172B5022] bg-[#FFF9F5]">
              <span className="text-sm font-bold text-[#172B50]">{picked.name} <span className="text-xs text-[#F4510B] ml-1">{picked.code}</span></span>
              {!kid && <button type="button" onClick={() => setPicked(null)} className="text-xs font-bold text-[#F4510B] cursor-pointer">Change</button>}
            </div>
          ) : (
            <div className="relative">
              <input
                className={inputCls}
                value={search}
                onChange={(e) => { setSearch(e.target.value); setActive(0); }}
                onKeyDown={onSearchKey}
                placeholder="Type the kid's name or ID"
                role="combobox"
                aria-expanded={matches.length > 0}
                aria-controls="pay-kid-list"
                aria-activedescendant={matches[active] ? `pay-kid-${matches[active].id}` : undefined}
              />
              {matches.length > 0 && (
                <ul id="pay-kid-list" role="listbox" className="absolute z-20 mt-1 w-full bg-white border border-[#172B5018] rounded-xl shadow-lg max-h-56 overflow-auto">
                  {matches.map((k, i) => (
                    <li key={k.id} id={`pay-kid-${k.id}`} role="option" aria-selected={i === active}>
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => pickKid(k)}
                        onMouseEnter={() => setActive(i)}
                        className={`w-full text-left px-3.5 py-2 text-sm text-[#172B50] cursor-pointer ${i === active ? 'bg-[#FFF4E8]' : ''}`}
                      >
                        <span className="font-bold">{[k.firstName, k.lastName].filter(Boolean).join(' ')}</span>
                        <span className="text-xs text-[#F4510B] ml-2">{k.code}</span>
                        {k.primaryGuardian && <span className="text-xs text-[#172B50]/60 ml-2">{k.primaryGuardian.name}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Program">
            <AppSelect className={inputCls} value={form.programId} onChange={(e) => set({ programId: e.target.value })}>
              <option value="">Not specified</option>
              {(programs.data || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </AppSelect>
          </Field>
          <Field label="Membership plan" hint={planHint}>
            <AppSelect className={inputCls} value={form.planId} onChange={(e) => pickPlan(e.target.value)}>
              <option value="">No plan (other fee)</option>
              {activePlans.map((p) => <option key={p.id} value={p.id}>{p.name} (Rs {p.priceInr.toLocaleString('en-IN')})</option>)}
              {payment?.planId && form.planId === payment.planId && !plan && <option value={payment.planId}>{payment.planName}</option>}
            </AppSelect>
          </Field>
          <Field label="Offer" hint={offerHint}>
            <AppSelect className={inputCls} value={form.offerId} onChange={(e) => pickOffer(e.target.value)} disabled={runningOffers.length === 0 && !form.offerId}>
              <option value="">No offer</option>
              {runningOffers.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.discountType === 'PERCENT' ? `${o.discountValue}%` : `Rs ${o.discountValue}`} off)</option>)}
              {payment?.offerId && form.offerId === payment.offerId && !offer && <option value={payment.offerId}>{payment.offerName}</option>}
            </AppSelect>
          </Field>
          <Field label="Paid for: from month *">
            <MonthInput className={inputCls} value={form.periodFrom} onChange={(e) => pickFrom(e.target.value)} />
          </Field>
          <Field label="Paid for: to month *" hint={!plan ? undefined : form.periodTo && form.periodTo === packEnd(plan, form.periodFrom) && form.periodTo > addMonths(form.periodFrom, plan.durationMonths - 1)
              ? `${plan.name} is ${plan.durationMonths} month${plan.durationMonths > 1 ? 's' : ''}, but this kid's classes run longer`
              : `${plan.name} covers ${plan.durationMonths} month${plan.durationMonths > 1 ? 's' : ''}`}>
            <MonthInput className={inputCls} value={form.periodTo} min={form.periodFrom} onChange={(e) => set({ periodTo: e.target.value })} />
          </Field>
          <Field label="Paid on *">
            <DateInput className={inputCls} value={form.paidOn} onChange={(e) => set({ paidOn: e.target.value })} />
          </Field>
          <Field label="Registration fee (Rs)" hint="Included in the amount received">
            <input className={inputCls} type="number" min="0" value={form.registrationFeeInr} onChange={(e) => setRegistration(e.target.value)} placeholder="Optional" />
          </Field>
          <Field label="Amount received (Rs) *" hint={offer ? `Offer: ${offer.name}` : undefined}>
            <input className={inputCls} type="number" min="1" value={form.amountInr} onChange={(e) => set({ amountInr: e.target.value })} />
          </Field>
          <Field label="Discount given (Rs)">
            <input className={inputCls} type="number" min="0" value={form.discountInr} onChange={(e) => set({ discountInr: e.target.value })} />
          </Field>
          <Field label="Payment method *">
            <AppSelect className={inputCls} value={form.method} onChange={(e) => set({ method: e.target.value })}>
              {Object.entries(METHOD_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </AppSelect>
          </Field>
          <Field label="Reference / transaction ID" hint="UPI ref, cheque number, etc.">
            <input className={inputCls} value={form.reference} onChange={(e) => set({ reference: e.target.value })} placeholder={payment ? 'Add it when the parent sends it' : 'Optional'} />
          </Field>
          {/* A UPI screenshot, a cheque scan or a photo of the cash receipt. */}
          <div className="block space-y-1">
            <span className="text-[13px] font-extrabold text-[#172B50]">Payment proof</span>
            <ProofPicker proof={form.proof} onChange={(proof) => { setError(''); set({ proof }); }} onError={setError} existingUrl={payment?.hasProof ? proofUrl(payment.id) : null} />
          </div>
          <div className="sm:col-span-3">
            <Field label="Notes">
              <input className={inputCls} value={form.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Optional" />
            </Field>
          </div>
        </div>


        {error && <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#172B5014]">
          {payment && onVoid && (
            <button type="button" onClick={() => onVoid(payment)} className="mr-auto px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer" title="Entered by mistake or twice: keep it on record as void">
              Void this payment
            </button>
          )}
          <button type="button" onClick={() => onClose(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:brightness-110 cursor-pointer shadow-sm disabled:opacity-60 disabled:cursor-not-allowed">
            {busy ? 'Saving...' : payment ? 'Save Changes' : 'Save Payment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
