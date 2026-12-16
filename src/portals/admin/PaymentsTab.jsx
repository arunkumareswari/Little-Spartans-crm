import React, { useState } from 'react';
import { Ban, Plus, Search } from 'lucide-react';
import Modal from '../../components/common/Modal';
import { rupees } from '../../features/plans/useMembershipPlansApi';
import { METHOD_LABEL, monthLabel, periodLabel, usePaymentSummary, usePaymentsApi } from '../../features/plans/usePaymentsApi';
import { formatDisplayDate } from '../../services/enquiryFunnelService';
import AddPaymentModal from './AddPaymentModal';

const inputCls = 'px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white';
const nextMonthOf = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};
const prevMonth = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};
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

const card = 'bg-white rounded-2xl border border-[#172B5012] p-4 shadow-2xs flex flex-col gap-1.5 min-h-[148px]';
const cardTitle = 'text-[11px] font-extrabold uppercase tracking-wide text-[#172B50]/60';

/** Change against the month before, as a small coloured chip. */
function Trend({ now, before, prevName }) {
  if (!before) return <span className="text-xs font-medium text-[#172B50]/55">Nothing collected in {prevName}</span>;
  const pct = Math.round(((now - before) / before) * 100);
  const up = pct >= 0;
  return (
    <span className={`inline-flex w-fit items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold ${up ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
      {up ? '▲' : '▼'} {Math.abs(pct)}% vs {prevName} ({rupees(before)})
    </span>
  );
}

const sumEst = (kids) => kids.reduce((s, k) => s + k.estMonthlyInr, 0);
const kidsText = (n) => `${n} kid${n === 1 ? '' : 's'}`;

function ListLink({ count, onClick, tone }) {
  if (!count) return null;
  return (
    <button type="button" onClick={onClick} className={`mt-auto w-fit text-xs font-extrabold hover:underline cursor-pointer ${tone}`}>
      View {kidsText(count)} →
    </button>
  );
}

function SummaryCards({ summary, monthName, prevName, onShowList }) {
  if (!summary) return <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className={`${card} animate-pulse`} />)}</div>;
  const s = summary;
  const coveredInr = s.expectedInr - s.outstandingInr;
  const ratePct = s.expectedInr ? Math.round((coveredInr / s.expectedInr) * 100) : 0;
  const oldest = s.overdue[0];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={card}>
          <p className={cardTitle}>Collected · {monthName}</p>
          <p className="text-2xl font-black text-[#172B50]">{rupees(s.collectedInr)}</p>
          <p className="text-xs font-medium text-[#172B50]/65">{s.count} payment{s.count === 1 ? '' : 's'} received</p>
          <div className="mt-auto"><Trend now={s.collectedInr} before={s.previousInr} prevName={prevName} /></div>
        </div>

        <div className={card}>
          <p className={cardTitle}>Outstanding · {monthName} <span className="normal-case font-bold">(est.)</span></p>
          <p className={`text-2xl font-black ${s.outstandingInr ? 'text-rose-700' : 'text-emerald-700'}`}>{rupees(s.outstandingInr)}</p>
          {s.expectedInr ? (
            <>
              <div className="h-2 rounded-full bg-rose-100 overflow-hidden" aria-hidden="true">
                <div className="h-full bg-emerald-500" style={{ width: `${ratePct}%` }} />
              </div>
              <p className="text-xs font-medium text-[#172B50]/65">
                <span className="font-extrabold text-[#172B50]">{ratePct}% collected</span> of {rupees(s.expectedInr)} expected
              </p>
            </>
          ) : (
            <p className="text-xs font-medium text-[#172B50]/55">No kids enrolled in this month</p>
          )}
          <ListLink count={s.notPaid.length} onClick={() => onShowList('notPaid')} tone="text-rose-700" />
        </div>

        <div className={card}>
          <p className={cardTitle}>Renewals Due · next 30 days</p>
          <p className="text-2xl font-black text-[#172B50]">{s.renewals.length} <span className="text-sm font-bold text-[#172B50]/60">{s.renewals.length === 1 ? 'kid' : 'kids'}</span></p>
          <p className="text-xs font-medium text-[#172B50]/65">{s.renewals.length ? `About ${rupees(sumEst(s.renewals))} a month to renew` : 'No plan ends in the next 30 days'}</p>
          {s.renewals[0] && <p className="text-[11px] font-medium text-[#172B50]/55">Next: {s.renewals[0].name}, paid until {formatDisplayDate(s.renewals[0].paidUntil)}</p>}
          <ListLink count={s.renewals.length} onClick={() => onShowList('renewals')} tone="text-[#F4510B]" />
        </div>

        <div className={card}>
          <p className={cardTitle}>Overdue · more than 7 days</p>
          <p className={`text-2xl font-black ${s.overdue.length ? 'text-rose-700' : 'text-emerald-700'}`}>{s.overdue.length} <span className="text-sm font-bold text-[#172B50]/60">{s.overdue.length === 1 ? 'kid' : 'kids'}</span></p>
          <p className="text-xs font-medium text-[#172B50]/65">{s.overdue.length ? `About ${rupees(sumEst(s.overdue))} a month unpaid` : 'Nobody is overdue'}</p>
          {oldest && <p className="text-[11px] font-medium text-[#172B50]/55">Longest: {oldest.name}, {oldest.daysOverdue} days</p>}
          <ListLink count={s.overdue.length} onClick={() => onShowList('overdue')} tone="text-rose-700" />
        </div>
      </div>

      <p className="px-1 text-xs font-medium text-[#172B50]/65 flex flex-wrap gap-x-4 gap-y-1">
        <span><span className="font-extrabold text-[#172B50]">Today:</span> {rupees(s.todayInr)} ({s.todayCount} payment{s.todayCount === 1 ? '' : 's'})</span>
        {s.byMethod.length > 0 && (
          <span>
            <span className="font-extrabold text-[#172B50]">{monthName} by method:</span>{' '}
            {s.byMethod.map((m) => `${METHOD_LABEL[m.method]} ${rupees(m.amountInr)}`).join(' · ')}
          </span>
        )}
        <span className="text-[#172B50]/50">est. = each kid's latest plan per month, or the Monthly Plan price if they never paid</span>
      </p>
    </div>
  );
}

const LISTS = {
  notPaid: { title: (m) => `Not paid · ${m}`, subtitle: 'Enrolled kids with no payment covering this month. Amounts are estimates.' },
  renewals: { title: () => 'Renewals due · next 30 days', subtitle: 'Paid months end soon. Call the parents before the date.' },
  overdue: { title: () => 'Overdue · more than 7 days', subtitle: 'Still enrolled, but unpaid for more than a week. Longest first.' },
};

/** The month a payment for this kid should start from. */
function firstUnpaidMonth(kind, k, summaryMonth) {
  if (kind === 'notPaid') return summaryMonth;
  if (k.paidUntil) return nextMonthOf(k.paidUntil.slice(0, 7));
  return thisMonth();
}

export default function PaymentsTab() {
  const [month, setMonth] = useState(thisMonth());
  const [method, setMethod] = useState('');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [voiding, setVoiding] = useState(null);
  const [list, setList] = useState(null); // 'notPaid' | 'renewals' | 'overdue'
  const [payFor, setPayFor] = useState(null); // kid picked from the Not Paid list
  const { data: summary } = usePaymentSummary(month);
  const shownMonth = month || thisMonth();
  const monthName = monthLabel(shownMonth);
  const prevName = monthLabel(prevMonth(shownMonth));
  const { payments, isLoading, error, record, voidIt } = usePaymentsApi({ month, method, q: q.trim(), limit: 100 });

  return (
    <div className="space-y-4">
      <SummaryCards summary={summary} monthName={monthName} prevName={prevName} onShowList={setList} />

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

      <Modal isOpen={Boolean(list)} onClose={() => setList(null)} title={list ? LISTS[list].title(monthName) : ''} subtitle={list ? LISTS[list].subtitle : ''}>
        <ul className="divide-y divide-[#172B500C] max-h-[60vh] overflow-auto">
          {(list ? summary?.[list] || [] : []).map((k) => (
            <li key={k.childId} className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-sm text-[#172B50]">
                <span className="font-bold">{k.name}</span>
                <span className="text-xs text-[#F4510B] ml-2">{k.code}</span>
                <span className="block text-xs text-[#172B50]/60">
                  {k.programName} · about {rupees(k.estMonthlyInr)}/month ·{' '}
                  {list === 'overdue' ? `${k.daysOverdue} days overdue` : k.paidUntil ? `paid until ${formatDisplayDate(k.paidUntil)}` : 'never paid'}
                </span>
              </span>
              <button
                type="button"
                onClick={() => { const kind = list; setList(null); setPayFor({ kid: { id: k.childId, code: k.code, name: k.name, programId: k.programId }, month: firstUnpaidMonth(kind, k, summary.month) }); setAdding(true); }}
                className="px-3 py-1.5 rounded-lg bg-[#FFF4E8] text-[#F4510B] text-xs font-extrabold hover:bg-[#F4510B] hover:text-white cursor-pointer whitespace-nowrap"
              >
                Add Payment
              </button>
            </li>
          ))}
        </ul>
      </Modal>

      <AddPaymentModal isOpen={adding} onClose={() => { setAdding(false); setPayFor(null); }} onSave={record} kid={payFor?.kid || null} month={payFor?.month || ''} />
      <VoidPaymentModal payment={voiding} onClose={() => setVoiding(null)} onConfirm={voidIt} />
    </div>
  );
}
