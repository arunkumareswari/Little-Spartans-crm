import React, { useState } from 'react';
import { Ban, Plus, Search } from 'lucide-react';
import Modal from '../../components/common/Modal';
import { rupees } from '../../features/plans/useMembershipPlansApi';
import { METHOD_LABEL, periodLabel, usePaymentsApi } from '../../features/plans/usePaymentsApi';
import { formatDisplayDate } from '../../services/enquiryFunnelService';
import AddPaymentModal from './AddPaymentModal';

const inputCls = 'px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white';
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

/** The payment rows, with the Void action. Used by the Payments screen and the kid profile. */
export function PaymentsTable({ payments, showKid = true, onVoid }) {
  if (payments.length === 0) return <p className="px-5 py-8 text-xs font-medium text-[#172B50]/60 text-center">No payments recorded yet.</p>;
  const heads = ['Receipt', 'Paid On', ...(showKid ? ['Kid'] : []), 'Program', 'Plan', 'For Month', 'Method', 'Amount', 'Status'];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs border-collapse text-[#172B50]">
        <thead>
          <tr className="bg-[#FFF9F5] border-b border-[#172B5010]">
            {heads.map((h) => <th key={h} className={`py-3.5 px-3 font-extrabold whitespace-nowrap ${h === 'Amount' ? 'text-right' : ''}`}>{h}</th>)}
            {onVoid && <th className="py-3.5 px-3 font-extrabold text-right">Actions</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#172B500C]">
          {payments.map((p) => (
            <tr key={p.id} className={`hover:bg-[#FFF4E8]/30 ${p.status === 'VOID' ? 'opacity-60' : ''}`}>
              <td className="py-3.5 px-3 whitespace-nowrap font-bold">{p.receiptNo}</td>
              <td className="py-3.5 px-3 whitespace-nowrap font-medium">{formatDisplayDate(p.paidOn)}</td>
              {showKid && (
                <td className="py-3.5 px-3 whitespace-nowrap">
                  <span className="font-black">{p.childName}</span> <span className="text-[10.5px] text-[#F4510B] ml-1">{p.childCode}</span>
                </td>
              )}
              <td className="py-3.5 px-3 whitespace-nowrap font-medium">{p.programName || '-'}</td>
              <td className="py-3.5 px-3 whitespace-nowrap font-medium">
                {p.planName || '-'}
                {p.offerName && <span className="ml-1.5 text-[10.5px] font-bold text-[#F4510B]">{p.offerName}</span>}
              </td>
              <td className="py-3.5 px-3 whitespace-nowrap font-medium">{periodLabel(p)}</td>
              <td className="py-3.5 px-3 whitespace-nowrap font-medium">
                {METHOD_LABEL[p.method]}
                {p.reference && <span className="block text-[10.5px] text-[#172B50]/55">{p.reference}</span>}
              </td>
              <td className={`py-3.5 px-3 whitespace-nowrap text-right font-black ${p.status === 'VOID' ? 'line-through' : ''}`}>{rupees(p.amountInr)}</td>
              <td className="py-3.5 px-3 whitespace-nowrap">
                <span className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${p.status === 'PAID' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'}`}>
                  {p.status === 'PAID' ? 'Paid' : 'Void'}
                </span>
              </td>
              {onVoid && (
                <td className="py-3.5 px-3 whitespace-nowrap text-right">
                  {p.status === 'PAID' && (
                    <button type="button" onClick={() => onVoid(p)} className="px-2.5 py-1.5 rounded-lg text-rose-600 text-[11px] font-extrabold hover:bg-rose-50 cursor-pointer inline-flex items-center gap-1" title="Void this payment (entered by mistake)">
                      <Ban className="w-3.5 h-3.5" />
                      <span>Void</span>
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Void a payment: kept on record with the reason. */
export function VoidPaymentModal({ payment, onClose, onConfirm }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (busy || reason.trim().length < 3) return;
    setBusy(true);
    const res = await onConfirm(payment.id, reason.trim());
    setBusy(false);
    if (res.success) { setReason(''); onClose(); }
  };
  return (
    <Modal isOpen={Boolean(payment)} onClose={onClose} title="Void payment" subtitle={payment ? `${payment.receiptNo} (${rupees(payment.amountInr)}) stays on record as void. Use this for a wrong entry.` : ''}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1">
          <span className="text-[13px] font-extrabold text-[#172B50]">Reason *</span>
          <input className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#172B5022] text-[#172B50]" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Entered for the wrong kid" />
        </label>
        <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy || reason.trim().length < 3} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-rose-600 text-white cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed">Void Payment</button>
        </div>
      </form>
    </Modal>
  );
}

export default function PaymentsTab() {
  const [month, setMonth] = useState(thisMonth());
  const [method, setMethod] = useState('');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [voiding, setVoiding] = useState(null);
  const { payments, total, collectedInr, isLoading, error, record, voidIt } = usePaymentsApi({ month, method, q: q.trim(), limit: 100 });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl border border-[#172B5012] p-4 shadow-2xs">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#172B50]/60">Collected</p>
          <p className="text-2xl font-black text-[#172B50] mt-1">{rupees(collectedInr)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#172B5012] p-4 shadow-2xs">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#172B50]/60">Payments</p>
          <p className="text-2xl font-black text-[#172B50] mt-1">{total}</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#172B5012] p-4 shadow-2xs">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#172B50]/60">Showing</p>
          <p className="text-sm font-bold text-[#172B50] mt-2">{month ? `Received in ${month}` : 'All months'}{method ? `, ${METHOD_LABEL[method]}` : ''}</p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#172B5012] shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-[#172B5010]">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#172B50]/45" />
              <input className={`${inputCls} pl-8 w-56`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kid name, ID or receipt" />
            </div>
            <input className={inputCls} type="month" value={month} onChange={(e) => setMonth(e.target.value)} title="Month the money was received" />
            <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="">All methods</option>
              {Object.entries(METHOD_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            {month && <button type="button" onClick={() => setMonth('')} className="text-xs font-bold text-[#F4510B] cursor-pointer">All months</button>}
          </div>
          <button type="button" onClick={() => setAdding(true)} className="px-3.5 py-2 rounded-xl bg-[#F4510B] text-white text-xs font-extrabold flex items-center gap-1.5 hover:brightness-110 cursor-pointer shadow-sm">
            <Plus className="w-3.5 h-3.5" />
            <span>Add Payment</span>
          </button>
        </div>
        {error && <p className="px-5 py-4 text-xs font-bold text-rose-700">{error.message}</p>}
        {isLoading ? <p className="px-5 py-6 text-xs font-medium text-[#172B50]/60">Loading payments...</p> : !error && <PaymentsTable payments={payments} onVoid={setVoiding} />}
      </div>

      <AddPaymentModal isOpen={adding} onClose={() => setAdding(false)} onSave={record} />
      <VoidPaymentModal payment={voiding} onClose={() => setVoiding(null)} onConfirm={voidIt} />
    </div>
  );
}
