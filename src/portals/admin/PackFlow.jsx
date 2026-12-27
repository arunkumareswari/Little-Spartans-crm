// The steps of a plan sale: (renew: pick the next plan) -> payment -> activate. The kid joins the class list only at the end.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Modal from '../../components/common/Modal';
import AppSelect from '../../components/common/AppSelect';
import { DateInput } from '../../components/common/DateTimeInputs';
import { useCrm } from '../../context/CrmContext';
import PlanPicker, { useEnrolmentDates, useProgramPlans } from '../../features/plans/PlanPicker';
import { rupees } from '../../features/plans/useMembershipPlansApi';
import { splitBatchName } from '../../features/people/kidAdapter';
import { classCountText, packPayment } from '../../features/plans/planClasses';
import { listActiveBatches } from '../../services/batches';
import { formatDisplayDate } from '../../services/enquiryFunnelService';
import { addEnrolment, getKid } from '../../services/kids';
import { recordPayment } from '../../services/payments';
import { to12h } from '../../features/programs/batchPageAdapter';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import ActivatePackModal from './ActivatePackModal';
import AddPaymentModal from './AddPaymentModal';

const inputCls = 'w-full px-3.5 py-2.5 text-[13px] rounded-xl border border-[#172B5022] text-[#172B50] bg-white';
const labelCls = 'block text-[13px] font-bold text-[#172B50] mb-1.5';
const nameOf = (kid) => [kid.firstName, kid.lastName].filter(Boolean).join(' ');

/** "Gamers · Mon/Fri · 5:00 PM - 5:50 PM · KK Nagar" */
function batchLabel(b) {
  const { name, days } = splitBatchName(b.name, b.daysOfWeek);
  return [name, days, `${to12h(b.startTime)} - ${to12h(b.endTime)}`, b.center.name].join(' · ');
}

const Fact = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-xs text-[#172B50]/65">{label}</dt>
    <dd className="text-[13px] font-extrabold text-[#172B50] mt-0.5">{children}</dd>
  </div>
);

function nextDay(ymd) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** The next plan of a kid: the last program, batch and plan are filled in and can be changed. */
function RenewModal({ kid, previous, onClose, onSaved }) {
  const { addToast } = useCrm();
  const today = todayLocalIso();
  const batchesQuery = useQuery({ queryKey: ['batches', 'active'], queryFn: listActiveBatches });
  const batches = useMemo(() => batchesQuery.data || [], [batchesQuery.data]);
  const [program, setProgram] = useState(previous.program.id);
  const [batchId, setBatchId] = useState(previous.batch.id);
  const [planId, setPlanId] = useState(previous.plan?.id || '');
  const [startDate, setStartDate] = useState(() => (nextDay(previous.endDate) > today ? nextDay(previous.endDate) : today));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { program: chosen, plans } = useProgramPlans(program);
  const programs = useMemo(() => {
    const seen = new Map([[previous.program.id, previous.program.name]]);
    batches.forEach((b) => seen.set(b.programId, b.program.name));
    return [...seen].map(([id, name]) => ({ id, name }));
  }, [batches, previous]);
  const choices = batches.filter((b) => b.programId === program);
  const batch = choices.find((b) => b.id === batchId) || null;

  const plan = plans.find((p) => p.id === planId) || null;
  const dates = useEnrolmentDates({ batchId: batch ? batchId : '', startDate, dob: kid.dob, planId: plan ? planId : '' });

  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!batch) return setError('Choose a batch.');
    if (plans.length > 0 && !planId) return setError('Choose the membership plan.');
    setBusy(true);
    setError('');
    try {
      const detail = await addEnrolment(kid.id, { batchId, startDate, ...(planId ? { planId } : {}), renewalOfId: previous.id, renewalVersion: previous.version, pending: true });
      const known = new Set(kid.enrolments.map((x) => x.id));
      onSaved(detail, detail.enrolments.find((x) => x.phase === 'PENDING' && !known.has(x.id)));
    } catch (err) {
      setError(err.message);
      addToast(err.message, 'error');
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Renew Plan" subtitle={`${nameOf(kid)} · ${kid.code}`}>
      <form onSubmit={save} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#172B5014] px-4 py-3">
          <div>
            <p className="text-xs text-[#172B50]/65">{previous.endDate < today ? 'Last Plan' : 'Current Plan'}</p>
            <p className="text-[13px] font-extrabold text-[#172B50] mt-0.5">{[previous.program.name, previous.plan?.name].filter(Boolean).join(' · ')}</p>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${previous.endDate < today ? 'bg-rose-50 text-rose-700' : 'bg-[#FFF4E8] text-[#C2410C]'}`}>{previous.endDate < today ? 'Ended' : 'Ends'} {formatDisplayDate(previous.endDate)}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Program *</label>
            <AppSelect aria-label="Program" className={inputCls} value={program} onChange={(e) => { setProgram(e.target.value); setBatchId(''); }}>
              {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </AppSelect>
          </div>
          <PlanPicker program={program} value={planId} onChange={setPlanId} className={inputCls} labelClassName={labelCls} summary={false} />
          <div className="sm:col-span-2">
            <label className={labelCls}>Batch *</label>
            <AppSelect aria-label="Batch" className={inputCls} value={batch ? batchId : ''} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">{choices.length ? 'Choose a batch' : 'No active batch'}</option>
              {choices.map((b) => <option key={b.id} value={b.id}>{batchLabel(b)}</option>)}
            </AppSelect>
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Start Date *</label>
            <DateInput required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
          </div>
        </div>
        {plan && chosen && (
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/15 px-4 py-3">
            <Fact label="Classes">{classCountText(plan, chosen)}</Fact>
            <Fact label="First Class">{dates?.firstSessionDate ? formatDisplayDate(dates.firstSessionDate) : '—'}</Fact>
            <Fact label="New Due Date">{dates?.endDate ? formatDisplayDate(dates.endDate) : '—'}</Fact>
            <Fact label="Fee"><span className="text-[#F4510B]">{rupees(plan.priceInr)}</span></Fact>
          </dl>
        )}
        {error && <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</p>}
        <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
          <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl text-[13px] font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-xl text-[13px] font-extrabold bg-[#F4510B] text-white hover:brightness-110 cursor-pointer disabled:opacity-60">{busy ? 'Saving...' : 'Next: Payment'}</button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * target: { kidId, renew: enrolmentId } to renew, or { kid, pack } for a kid just enrolled (starts at the payment).
 * Closing at any step keeps what was saved: the pack stays "Pending Payment" on the kid's profile.
 */
export default function PackFlow({ target, onClose }) {
  const queryClient = useQueryClient();
  const { addToast } = useCrm();
  const [sale, setSale] = useState(null); // { kid, pack } waiting for payment
  const [paid, setPaid] = useState(false);
  const renewing = Boolean(target?.renew);
  const detail = useQuery({ queryKey: ['kids', 'detail', target?.kidId], queryFn: () => getKid(target.kidId), enabled: renewing, staleTime: 0 });

  useEffect(() => {
    setPaid(false);
    setSale(target?.pack ? { kid: target.kid, pack: target.pack } : null);
  }, [target]);
  useEffect(() => {
    if (renewing && detail.error) { addToast(detail.error.message, 'error'); onClose(); }
  }, [renewing, detail.error, addToast, onClose]);

  const refresh = useCallback(() => Promise.all(['kids', 'payments', 'batches'].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))), [queryClient]);
  const payKid = useMemo(() => (sale ? { id: sale.kid.id, code: sale.kid.code, name: nameOf(sale.kid), ...packPayment(sale.pack) } : null), [sale]);

  if (!target) return null;
  const previous = renewing && !detail.isFetching ? detail.data?.enrolments.find((e) => e.id === target.renew) : null;
  const pay = async (body) => {
    try {
      await recordPayment(body);
      addToast('Payment recorded.', 'success');
      setPaid(true);
      await refresh();
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false, error: error.message };
    }
  };

  return (
    <>
      {!sale && previous && (
        <RenewModal key={previous.id} kid={detail.data} previous={previous} onClose={onClose} onSaved={(kid, pack) => { refresh(); setSale({ kid, pack }); }} />
      )}
      {/* AddPaymentModal calls onClose after a saved payment too; then the activate step follows. */}
      <AddPaymentModal isOpen={Boolean(sale) && !paid} kid={payKid} month={payKid?.periodFrom || ''} onSave={pay} onClose={(saved) => { if (!saved) onClose(); }} />
      <ActivatePackModal target={sale && paid ? { name: nameOf(sale.kid), packs: [sale.pack] } : null} onClose={onClose} />
    </>
  );
}
