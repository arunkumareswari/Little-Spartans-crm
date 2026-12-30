// The steps of a plan sale: (renew: pick the next plan) -> payment -> activate. The kid joins the class list only at the end.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Modal from '../../components/common/Modal';
import AppSelect from '../../components/common/AppSelect';
import { DateInput } from '../../components/common/DateTimeInputs';
import { useCrm } from '../../context/CrmContext';
import PlanPicker, { useEnrolmentDates, useProgramPlans } from '../../features/plans/PlanPicker';
import { ageBandProblem, childAgeMonths } from '../../features/enquiries/enquiryAdapter';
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

/** "Gamers · Mon/Fri · 5:00 PM - 5:50 PM" */
function batchLabel(b) {
  const { name, days } = splitBatchName(b.name, b.daysOfWeek);
  return [name, days, `${to12h(b.startTime)} - ${to12h(b.endTime)}`].join(' · ');
}

const Fact = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-xs text-[#172B50]/65">{label}</dt>
    <dd className="text-[13px] font-extrabold text-[#172B50] mt-0.5">{children}</dd>
  </div>
);

function addDays(ymd, days) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const nextDay = (ymd) => addDays(ymd, 1);

/** 55 -> "4 yrs 7 months", 60 -> "5 yrs" */
function ageLabel(months) {
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y > 0 && `${y} yr${y === 1 ? '' : 's'}`, m > 0 && `${m} month${m === 1 ? '' : 's'}`].filter(Boolean).join(' ') || '0 months';
}

/**
 * The next plan of a kid: the last program, batch and plan are filled in and can be changed.
 * Only programs for the kid's age on the start date are offered; a kid who has outgrown the program gets the next one suggested.
 */
function RenewModal({ kid, previous, onClose, onSaved }) {
  const { addToast } = useCrm();
  const today = todayLocalIso();
  // A withdrawn plan is not renewed: the kid starts a new one.
  const again = previous.phase === 'WITHDRAWN';
  const batchesQuery = useQuery({ queryKey: ['batches', 'active'], queryFn: listActiveBatches });
  const batches = useMemo(() => batchesQuery.data || [], [batchesQuery.data]);
  const [program, setProgram] = useState(previous.program.id);
  const [centerId, setCenterId] = useState(previous.center.id);
  const [batchId, setBatchId] = useState(previous.batch.id);
  const [planId, setPlanId] = useState(previous.plan?.id || '');
  const [startDate, setStartDate] = useState(() => (!again && nextDay(previous.classesEnd || previous.endDate) > today ? nextDay(previous.classesEnd || previous.endDate) : today));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { programs: allPrograms, program: chosen, plans } = useProgramPlans(program);
  // The first class is within a week of the start date, so a birthday in that week counts too.
  const fitsAge = (p) => [startDate, startDate && addDays(startDate, 7)].some((day) => !ageBandProblem(p, day ? childAgeMonths(kid, day) : null));
  const hasBatch = (p) => batches.some((b) => b.programId === p.id);
  const programs = allPrograms.filter((p) => p.id === program || (hasBatch(p) && fitsAge(p)));
  if (!programs.some((p) => p.id === program)) programs.unshift({ id: program, name: previous.program.name }); // still loading, or no longer active
  // The locations where the program has a batch, and the batches of the chosen one.
  const ofProgram = batches.filter((b) => b.programId === program);
  const centers = [...new Map(ofProgram.map((b) => [b.centerId, b.center.name]))].map(([id, name]) => ({ id, name }));
  const center = centers.find((c) => c.id === centerId) || null;
  const choices = center ? ofProgram.filter((b) => b.centerId === center.id) : [];
  const batch = choices.find((b) => b.id === batchId) || null;

  const plan = plans.find((p) => p.id === planId) || null;
  const dates = useEnrolmentDates({ batchId: batch ? batchId : '', startDate, dob: kid.dob, planId: plan ? planId : '' });

  // The server's rule: the age on the first class, or around the start date while that is not known.
  const age = startDate ? childAgeMonths(kid, dates?.firstSessionDate || startDate) : null;
  const wrongAge = Boolean(chosen) && (dates?.firstSessionDate ? Boolean(ageBandProblem(chosen, age)) : !fitsAge(chosen));
  const next = wrongAge
    ? allPrograms.filter((p) => p.id !== program && p.family === chosen.family && fitsAge(p)).sort((a, b) => Number(hasBatch(b)) - Number(hasBatch(a)))[0]
    : null;

  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (wrongAge) return setError(`Choose a program for a kid of ${ageLabel(age)}.`);
    if (!center) return setError('Choose a location.');
    if (!batch) return setError('Choose a batch.');
    if (plans.length > 0 && !planId) return setError('Choose the membership plan.');
    setBusy(true);
    setError('');
    try {
      const detail = await addEnrolment(kid.id, { batchId, startDate, ...(planId ? { planId } : {}), ...(again ? {} : { renewalOfId: previous.id, renewalVersion: previous.version }), pending: true });
      const known = new Set(kid.enrolments.map((x) => x.id));
      onSaved(detail, detail.enrolments.find((x) => x.phase === 'PENDING' && !known.has(x.id)));
    } catch (err) {
      setError(err.message);
      addToast(err.message, 'error');
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={again ? 'Enrol Again' : 'Renew Plan'} subtitle={`${nameOf(kid)} · ${kid.code}`}>
      <form onSubmit={save} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#172B5014] px-4 py-3">
          <div>
            <p className="text-xs text-[#172B50]/65">{again || (previous.dueDate || previous.endDate) < today ? 'Last Plan' : 'Current Plan'}</p>
            <p className="text-[13px] font-extrabold text-[#172B50] mt-0.5">{[previous.program.name, previous.plan?.name].filter(Boolean).join(' · ')}</p>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${again || (previous.dueDate || previous.endDate) < today ? 'bg-rose-50 text-rose-700' : 'bg-[#FFF4E8] text-[#C2410C]'}`}>{again ? 'Withdrawn' : (previous.dueDate || previous.endDate) < today ? 'Ended' : 'Ends'} {formatDisplayDate(again ? previous.withdrawnOn : previous.dueDate || previous.endDate)}</span>
        </div>
        {wrongAge && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3">
            <div className="min-w-0 flex-1 basis-60">
              <p className="text-[13px] font-extrabold text-[#172B50]">{nameOf(kid)} will be {ageLabel(age)} old</p>
              <p className="text-xs text-[#172B50]/75 mt-0.5">
                {chosen.name} is for {ageLabel(chosen.minAgeMonths)} to {ageLabel(chosen.maxAgeMonths)}.{' '}
                {!next ? 'Choose another program for this age.' : hasBatch(next) ? `${next.name} is the right program now.` : `${next.name} is the right program now, but it has no batch yet. Create one in Training Batches.`}
              </p>
            </div>
            {next && hasBatch(next) && (
              <button type="button" onClick={() => { setProgram(next.id); setBatchId(''); setError(''); }} className="px-4 py-2 rounded-xl text-[13px] font-bold bg-white border border-[#F4510B] text-[#F4510B] hover:bg-[#FFF4E8] cursor-pointer">Change to {next.name}</button>
            )}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Program *</label>
            <AppSelect aria-label="Program" className={inputCls} value={program} onChange={(e) => { setProgram(e.target.value); setBatchId(''); }}>
              {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </AppSelect>
          </div>
          <div>
            <label className={labelCls}>Location *</label>
            <AppSelect aria-label="Location" className={inputCls} value={center ? center.id : ''} onChange={(e) => { setCenterId(e.target.value); setBatchId(''); }}>
              <option value="">{centers.length ? 'Choose a location' : 'No active batch'}</option>
              {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </AppSelect>
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Batch *</label>
            <AppSelect aria-label="Batch" className={inputCls} value={batch ? batchId : ''} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">{center ? 'Choose a batch' : 'Choose the location first'}</option>
              {choices.map((b) => <option key={b.id} value={b.id}>{batchLabel(b)}</option>)}
            </AppSelect>
          </div>
          <PlanPicker program={program} value={planId} onChange={setPlanId} className={inputCls} labelClassName={labelCls} summary={false} />
          <div>
            <label className={labelCls}>Start Date *</label>
            <DateInput required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
          </div>
        </div>
        {plan && chosen && !wrongAge && (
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
