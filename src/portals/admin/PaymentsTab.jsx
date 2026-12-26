import React, { useState } from 'react';
import { AlertCircle, CalendarClock, Clock, Download, Paperclip, Plus, SquarePen, Search, Wallet } from 'lucide-react';
import Modal from '../../components/common/Modal';
import { rupees } from '../../features/plans/useMembershipPlansApi';
import { METHOD_LABEL, monthLabel, periodLabel, usePaymentSummary, usePaymentsApi } from '../../features/plans/usePaymentsApi';
import { formatDisplayDate } from '../../services/enquiryFunnelService';
import AddPaymentModal from './AddPaymentModal';
import { proofUrl } from './PaymentProof';
import { downloadReceipt } from '../../features/plans/receiptPdf';
import AppSelect from '../../components/common/AppSelect';
import { MonthInput } from '../../components/common/DateTimeInputs';
import { activateEnrolment, getKid } from '../../services/kids';
import { useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';

/** After a payment: the kid's pending packs (enrolled, waiting for payment) can be activated here. */
function ActivatePackModal({ target, onClose }) {
  const { addToast } = useCrm();
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState(null);
  const activate = async (pack) => {
    setBusyId(pack.id);
    try {
      await activateEnrolment(pack.id);
      await queryClient.invalidateQueries({ queryKey: ['kids'] });
      addToast('Pack activated. The kid now shows in the classes.', 'success');
      onClose();
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setBusyId(null);
    }
  };
  return (
    <Modal isOpen={Boolean(target)} onClose={onClose} title="Activate the student's pack" subtitle={target ? `${target.name} has a pack waiting for payment. Activate it so the kid shows in the classes.` : ''}>
      <div className="space-y-2">
        {(target?.packs || []).map((pack) => (
          <div key={pack.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[#172B5014] bg-[#F8FAFC]">
            <div className="text-xs">
              <p className="font-extrabold text-[#172B50]">{pack.program.name} · {pack.batch.name}</p>
              <p className="text-[#172B50]/60">{pack.center.name} · {pack.sessionsTotal} sessions from {formatDisplayDate(pack.startDate)}</p>
            </div>
            <button type="button" disabled={busyId === pack.id} onClick={() => activate(pack)} className="px-4 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:brightness-110 disabled:opacity-50 cursor-pointer whitespace-nowrap">
              {busyId === pack.id ? 'Activating...' : 'Activate Pack'}
            </button>
          </div>
        ))}
        <div className="flex justify-end pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Later</button>
        </div>
      </div>
    </Modal>
  );
}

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

/** "2026-12-18" → "18 Dec 26": short, for the table. */
const shortDate = (ymd) => {
  const [y, m, d] = (ymd || '').split('-').map(Number);
  if (!y || !m || !d) return ymd || '';
  return `${d} ${new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${String(y).slice(2)}`;
};

/** The payment rows, with the Edit action. Used by the Payments screen and the kid profile. */
export function PaymentsTable({ payments, showKid = true, onEdit }) {
  if (payments.length === 0) return <p className="px-5 py-8 text-xs font-medium text-[#172B50]/60 text-center">No payments recorded yet.</p>;
  const heads = ['Receipt', 'Paid On', ...(showKid ? ['Kid'] : []), 'Program', 'Plan', 'For Month', 'Method', 'Proof', 'Amount', 'Notes'];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs border-collapse text-[#172B50]">
        <thead>
          <tr className="bg-[#FFF9F5] border-b border-[#172B5010]">
            {heads.map((h) => <th key={h} className={`py-3.5 px-3 font-extrabold whitespace-nowrap ${h === 'Amount' ? 'text-right' : ''}`}>{h}</th>)}
            {onEdit && <th className="py-3.5 px-3 font-extrabold text-right">Actions</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#172B500C]">
          {payments.map((p) => (
            <tr key={p.id} className={`hover:bg-[#FFF4E8]/30 ${p.status === 'VOID' ? 'opacity-60' : ''}`}>
              <td className="py-3.5 px-3 whitespace-nowrap font-bold">
                {p.receiptNo}
                {p.status === 'PAID' && (
                  <button type="button" onClick={() => downloadReceipt(p)} aria-label={`Download receipt ${p.receiptNo}`} title="Download receipt (PDF)" className="ml-1.5 align-middle p-1 rounded-lg text-[#F4510B] hover:bg-[#FFF4E8] cursor-pointer inline-flex">
                    <Download className="w-4 h-4" />
                  </button>
                )}
              </td>
              <td className="py-3.5 px-3 whitespace-nowrap font-medium">{shortDate(p.paidOn)}</td>
              {showKid && (
                <td className="py-3.5 px-3 whitespace-nowrap">
                  <span className="block font-black">{p.childName}</span>
                  <span className="block text-[10.5px] text-[#F4510B]">{p.childCode}</span>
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
              </td>
              <td className="py-3.5 px-3 whitespace-nowrap">
                {p.hasProof ? (
                  <a href={proofUrl(p.id)} target="_blank" rel="noopener noreferrer" aria-label="View proof" title="View proof" className="inline-flex p-1.5 rounded-lg text-[#F4510B] hover:bg-[#FFF4E8]">
                    <Paperclip className="w-4 h-4" />
                  </a>
                ) : <span className="text-[#172B50]/35">-</span>}
              </td>
              <td className={`py-3.5 px-3 whitespace-nowrap text-right font-black ${p.status === 'VOID' ? 'line-through' : ''}`}>{rupees(p.amountInr)}</td>
              <td className="py-3.5 px-3 max-w-[180px]">
                {p.status === 'VOID' ? (
                  <span className="block truncate font-medium text-slate-500" title={p.voidReason || ''}>Void{p.voidReason ? `: ${p.voidReason}` : ''}</span>
                ) : p.notes ? (
                  <span className="block truncate font-medium" title={p.notes}>{p.notes}</span>
                ) : <span className="text-[#172B50]/35">-</span>}
              </td>
              {onEdit && (
                <td className="py-3.5 px-3 whitespace-nowrap text-right">
                  {p.status === 'PAID' && (
                    <button type="button" onClick={() => onEdit(p)} aria-label="Edit" title="Edit: add the reference or proof, or correct this payment" className="p-2 rounded-lg text-[#172B50]/70 hover:text-[#F4510B] hover:bg-[#FFF4E8] cursor-pointer inline-flex items-center justify-center">
                      <SquarePen className="w-4 h-4" />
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


const chip = 'inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold whitespace-nowrap';
const sumEst = (kids) => kids.reduce((s, k) => s + k.estMonthlyInr, 0);
const kidsText = (n) => `${n} kid${n === 1 ? '' : 's'}`;

/** Same size and layout as the Admin Dashboard KPI cards: icon tile, title, number with a chip, one short line. */
function KpiTile({ icon: Icon, tone, title, value, chipText, chipCls, chipTitle, line, link }) {
  return (
    <div className={`${tone.card} rounded-2xl border border-[#172B5012] shadow-xs pt-4 px-4 pb-3 flex flex-col gap-2`}>
      <div className="flex items-center gap-3.5">
        <div className={`w-11 h-11 rounded-xl ${tone.icon} flex items-center justify-center shrink-0`}>
          <Icon className={`w-5 h-5 ${tone.text}`} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-[#172B50]/75 truncate">{title}</p>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-xl font-black text-[#172B50] leading-none">{value}</span>
            {chipText && <span className={`${chip} ${chipCls}`} title={chipTitle}>{chipText}</span>}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#172B50]/65 min-h-[16px]">
        <span className="truncate">{line}</span>
        {link}
      </div>
    </div>
  );
}

const TONES = {
  orange: { card: 'bg-[#FFF1E6]', icon: 'bg-[#FFE2CC]', text: 'text-[#F4510B]' },
  rose: { card: 'bg-[#FFF0F2]', icon: 'bg-[#FFDDE3]', text: 'text-rose-600' },
  blue: { card: 'bg-[#E8F5FF]', icon: 'bg-[#CFEAFF]', text: 'text-sky-700' },
  purple: { card: 'bg-[#F3EAFE]', icon: 'bg-[#E5D3FD]', text: 'text-purple-700' },
};

function ListLink({ count, onClick }) {
  if (!count) return null;
  return (
    <button type="button" onClick={onClick} className="shrink-0 font-extrabold text-[#F4510B] hover:underline cursor-pointer">
      View {kidsText(count)} →
    </button>
  );
}

function SummaryCards({ summary, monthName, prevName, onShowList }) {
  if (!summary) return <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-[96px] rounded-2xl bg-slate-100 animate-pulse" />)}</div>;
  const s = summary;
  const ratePct = s.expectedInr ? Math.round(((s.expectedInr - s.outstandingInr) / s.expectedInr) * 100) : null;
  const trendPct = s.previousInr ? Math.round(((s.collectedInr - s.previousInr) / s.previousInr) * 100) : null;
  const oldest = s.overdue[0];
  const next = s.renewals[0];
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiTile
          icon={Wallet}
          tone={TONES.orange}
          title={`Collected · ${monthName}`}
          value={rupees(s.collectedInr)}
          chipText={trendPct === null ? null : `${trendPct >= 0 ? '▲' : '▼'} ${Math.abs(trendPct)}%`}
          chipCls={trendPct !== null && trendPct < 0 ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}
          line={`${s.count} payment${s.count === 1 ? '' : 's'} · ${prevName}: ${rupees(s.previousInr)}`}
        />
        <KpiTile
          icon={AlertCircle}
          tone={TONES.rose}
          title={`Outstanding · ${monthName}`}
          value={rupees(s.outstandingInr)}
          chipText="est."
          chipCls="bg-white text-[#172B50]/60"
          chipTitle="Estimated from each kid's latest plan per month, or the Monthly Plan price if they never paid"
          line={ratePct === null ? 'No kids enrolled this month' : `${ratePct}% of ${rupees(s.expectedInr)} collected`}
          link={<ListLink count={s.notPaid.length} onClick={() => onShowList('notPaid')} />}
        />
        <KpiTile
          icon={CalendarClock}
          tone={TONES.blue}
          title="Renewals Due · next 30 days"
          value={s.renewals.length}
          chipText={s.renewals.length ? `~${rupees(sumEst(s.renewals))}/mo` : null}
          chipCls="bg-white text-sky-700"
          line={next ? `Next: ${next.name}, ${formatDisplayDate(next.paidUntil)}` : 'No plan ends soon'}
          link={<ListLink count={s.renewals.length} onClick={() => onShowList('renewals')} />}
        />
        <KpiTile
          icon={Clock}
          tone={TONES.purple}
          title="Overdue · more than 7 days"
          value={s.overdue.length}
          chipText={oldest ? `${oldest.daysOverdue}d longest` : null}
          chipCls="bg-white text-purple-700"
          line={s.overdue.length ? `~${rupees(sumEst(s.overdue))}/mo unpaid` : 'Nobody is overdue'}
          link={<ListLink count={s.overdue.length} onClick={() => onShowList('overdue')} />}
        />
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
  const [editing, setEditing] = useState(null);
  const { payments, isLoading, error, record, voidIt, edit } = usePaymentsApi({ month, method, q: q.trim(), limit: 100 });
  const [activateFor, setActivateFor] = useState(null); // { name, packs } after a payment for a kid with a pending pack
  const recordPayment = async (body) => {
    const res = await record(body);
    if (res.success && body.childId) {
      const kid = await getKid(body.childId).catch(() => null);
      const packs = (kid?.enrolments || []).filter((e) => e.phase === 'PENDING');
      if (packs.length > 0) setActivateFor({ name: [kid.firstName, kid.lastName].filter(Boolean).join(' '), packs });
    }
    return res;
  };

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
            <MonthInput className={inputCls} value={month} onChange={(e) => setMonth(e.target.value)} title="Month the money was received" />
            <AppSelect className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="">All methods</option>
              {Object.entries(METHOD_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </AppSelect>
          </div>
          <button type="button" onClick={() => setAdding(true)} className="px-3.5 py-2 rounded-xl bg-[#F4510B] text-white text-xs font-extrabold flex items-center gap-1.5 hover:brightness-110 cursor-pointer shadow-sm">
            <Plus className="w-3.5 h-3.5" />
            <span>Add Payment</span>
          </button>
        </div>
        {error && <p className="px-5 py-4 text-xs font-bold text-rose-700">{error.message}</p>}
        {isLoading ? <p className="px-5 py-6 text-xs font-medium text-[#172B50]/60">Loading payments...</p> : !error && <PaymentsTable payments={payments} onEdit={setEditing} />}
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

      <AddPaymentModal isOpen={adding} onClose={() => { setAdding(false); setPayFor(null); }} onSave={recordPayment} kid={payFor?.kid || null} month={payFor?.month || ''} />
      <AddPaymentModal isOpen={Boolean(editing)} onClose={() => setEditing(null)} payment={editing} onSave={(body) => edit(editing.id, body)} onVoid={(p) => { setEditing(null); setVoiding(p); }} />
      <VoidPaymentModal payment={voiding} onClose={() => setVoiding(null)} onConfirm={voidIt} />
      <ActivatePackModal target={activateFor} onClose={() => setActivateFor(null)} />
    </div>
  );
}
