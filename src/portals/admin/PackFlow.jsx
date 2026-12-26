// The steps of a plan sale: (renew: pick the next plan) -> payment -> activate. The kid joins the class list only at the end.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Modal from '../../components/common/Modal';
import AppSelect from '../../components/common/AppSelect';
import { DateInput } from '../../components/common/DateTimeInputs';
import { useCrm } from '../../context/CrmContext';
import PlanPicker, { useProgramPlans } from '../../features/plans/PlanPicker';
import { toUiBatch } from '../../features/enquiries/enquiryAdapter';
import { packPayment } from '../../features/plans/planClasses';
import { listActiveBatches } from '../../services/batches';
import { formatDisplayDate } from '../../services/enquiryFunnelService';
import { addEnrolment, getKid } from '../../services/kids';
import { recordPayment } from '../../services/payments';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import ActivatePackModal from './ActivatePackModal';
import AddPaymentModal from './AddPaymentModal';

const inputCls = 'w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white';
const labelCls = 'block text-xs font-bold text-[#172B50] mb-1';
const nameOf = (kid) => [kid.firstName, kid.lastName].filter(Boolean).join(' ');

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
  const batches = useMemo(() => (batchesQuery.data || []).map(toUiBatch), [batchesQuery.data]);
  const [program, setProgram] = useState(previous.program.id);
  const [batchId, setBatchId] = useState(previous.batch.id);
  const [planId, setPlanId] = useState(previous.plan?.id || '');
  const [startDate, setStartDate] = useState(() => (nextDay(previous.endDate) > today ? nextDay(previous.endDate) : today));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { plans } = useProgramPlans(program);
  const programs = useMemo(() => {
    const seen = new Map([[previous.program.id, previous.program.name]]);
    batches.forEach((b) => seen.set(b.programId, b.program));
    return [...seen].map(([id, name]) => ({ id, name }));
  }, [batches, previous]);
  const choices = batches.filter((b) => b.programId === program);
  const batch = choices.find((b) => b.id === batchId) || null;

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
    <Modal isOpen onClose={onClose} title={`Renew plan: ${nameOf(kid)}`} subtitle={`${previous.program.name}${previous.plan ? `, ${previous.plan.name}` : ''} ${previous.endDate < today ? 'ended' : 'ends'} ${formatDisplayDate(previous.endDate)}`}>
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Program *</label>
            <AppSelect aria-label="Program" className={inputCls} value={program} onChange={(e) => { setProgram(e.target.value); setBatchId(''); }}>
              {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </AppSelect>
          </div>
          <div>
            <label className={labelCls}>Batch *</label>
            <AppSelect aria-label="Batch" className={inputCls} value={batch ? batchId : ''} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">{choices.length ? 'Choose a batch' : 'No active batch'}</option>
              {choices.map((b) => <option key={b.id} value={b.id}>{b.name} • {b.center} • {b.schedule}</option>)}
            </AppSelect>
          </div>
          <PlanPicker program={program} value={planId} onChange={setPlanId} batchId={batch ? batchId : ''} startDate={startDate} dob={kid.dob} className={inputCls} />
          <div>
            <label className={labelCls}>Start Date *</label>
            <DateInput required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
          </div>
        </div>
        {error && <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</p>}
        <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:brightness-110 cursor-pointer disabled:opacity-60">{busy ? 'Saving...' : 'Next: Payment'}</button>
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
