// Admin: kids who missed a class (Waiting Kids) and the compensation classes booked for them (Booked). CP-01..CP-12.
import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowRightLeft, CalendarPlus, Info, Search, Undo2 } from 'lucide-react';
import AppSelect from '../../components/common/AppSelect';
import Modal from '../../components/common/Modal';
import { useCrm } from '../../context/CrmContext';
import { bookingStatus, classTime, coachText } from '../../features/attendance/compensationView';
import { useWaitingCompensation } from '../../features/attendance/useWaitingCompensation';
import { formatDay } from '../../features/scheduling/sessionAdapter';
import { bookMakeup, cancelBooking, eligibleSessions, listBookings, moveBooking } from '../../services/compensation';

const RULE = 'Compensations can be availed at other centers, at other batches, wherever similar programs or programs for similar age group is available.';
const th = 'py-3 px-3';
const small = 'block text-[11px] font-normal opacity-60';

export default function AdminCompensationPage() {
  const { addToast } = useCrm();
  const qc = useQueryClient();
  const { waiting, isLoading, error } = useWaitingCompensation();
  const bookingsQuery = useQuery({ queryKey: ['compensation', 'bookings'], queryFn: () => listBookings() });
  // A cancelled booking puts the kid back under Waiting Kids, so it is not listed twice.
  const bookings = useMemo(() => (bookingsQuery.data || []).filter((b) => b.status !== 'CANCELLED'), [bookingsQuery.data]);

  const [tab, setTab] = useState('waiting');
  const [search, setSearch] = useState('');
  const [showRule, setShowRule] = useState(false);
  const [target, setTarget] = useState(null); // { child, credit } to book, { child, booking } to move
  const [cancelling, setCancelling] = useState(null);

  const q = search.trim().toLowerCase();
  const matches = ({ child }) => !q || child.name.toLowerCase().includes(q) || child.code.toLowerCase().includes(q);
  const shownWaiting = waiting.filter(matches);
  const shownBookings = bookings.filter(matches);
  const loadError = error || bookingsQuery.error;

  const run = async (call, message) => {
    try {
      await call();
      addToast(message, 'success');
      return true;
    } catch (e) {
      addToast(e.message || 'Something went wrong. Please try again.', 'error');
      return false;
    } finally {
      // The kid's profile calendar, the class registers and the counts change with it.
      await Promise.all([['compensation'], ['kids'], ['attendance']].map((queryKey) => qc.invalidateQueries({ queryKey })));
    }
  };
  const empty = (text) => <tr><td colSpan={5} className="py-12 text-center opacity-60">{text}</td></tr>;

  return (
    <div className="space-y-4">
      {loadError && <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /><span>Could not load compensation classes. {loadError.message}</span></div>}

      <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 bg-[#FFF4E8] p-1 rounded-xl border border-[#172B5014]">
          {[['waiting', `Waiting Kids (${waiting.length})`], ['booked', `Booked (${bookings.length})`]].map(([id, label]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${tab === id ? 'bg-[#F4510B] text-white' : 'text-[#172B50] hover:text-[#F4510B]'}`}>{label}</button>
          ))}
        </div>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#172B50] opacity-40 absolute left-3 top-1/2 -translate-y-1/2" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search kid or ID..." className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#172B501A] bg-[#FFF4E8]/40 text-[#172B50]" />
        </div>
        <button type="button" aria-label="Compensation rule" onClick={() => setShowRule(true)} className="p-2 rounded-xl border border-[#172B501A] text-[#F4510B] hover:bg-[#FFF4E8] cursor-pointer"><Info className="w-4 h-4" /></button>
      </div>

      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-card overflow-x-auto">
        {tab === 'waiting' ? (
          <table className="w-full text-left text-xs text-[#172B50]">
            <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider"><tr><th className="py-3 px-4">Kid</th><th className={th}>Missed class</th><th className={th}>Book before</th><th className="py-3 px-4 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-[#172B5010]">
              {isLoading ? empty('Loading...') : shownWaiting.length === 0 ? empty(q ? 'No kid found.' : 'No kids waiting. A kid appears here when marked absent.') : shownWaiting.map((c) => (
                <tr key={c.id} className="hover:bg-[#FFF4E8]/40">
                  <td className="py-3.5 px-4 font-black">{c.child.name}<span className={small}>{c.child.code}</span></td>
                  <td className="py-3.5 px-3">{formatDay(c.missed.sessionDate)}<span className={small}>{c.missed.batchName}</span></td>
                  <td className="py-3.5 px-3">{formatDay(c.expiresOn)}</td>
                  <td className="py-3.5 px-4 text-right"><button type="button" onClick={() => setTarget({ child: c.child, credit: c })} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#F4510B] hover:bg-[#d84306] text-white cursor-pointer"><CalendarPlus className="w-3.5 h-3.5" /> Book</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left text-xs text-[#172B50]">
            <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider"><tr><th className="py-3 px-4">Kid</th><th className={th}>Missed class</th><th className={th}>Compensation class</th><th className={th}>Status</th><th className="py-3 px-4 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-[#172B5010]">
              {bookingsQuery.isLoading ? empty('Loading...') : shownBookings.length === 0 ? empty(q ? 'No kid found.' : 'No compensation classes booked yet.') : shownBookings.map((b) => {
                const status = bookingStatus(b);
                return (
                  <tr key={b.id} className="hover:bg-[#FFF4E8]/40">
                    <td className="py-3.5 px-4 font-black">{b.child.name}<span className={small}>{b.child.code}</span></td>
                    <td className="py-3.5 px-3">{formatDay(b.missed.sessionDate)}<span className={small}>{b.missed.batchName}</span></td>
                    <td className="py-3.5 px-3 font-bold">{classTime(b.session)}<span className={small}>{b.session.batch.name}, {b.session.center.name} · {coachText(b.session.coaches)}</span></td>
                    <td className="py-3.5 px-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border whitespace-nowrap ${status.style}`}>{status.label}</span></td>
                    <td className="py-3.5 px-4">
                      {status.canChange && (
                        <div className="flex justify-end gap-2">
                          <button type="button" onClick={() => setTarget({ child: b.child, booking: b })} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#FFF4E8] text-[#F4510B] border border-[#F4510B30] cursor-pointer"><ArrowRightLeft className="w-3 h-3" /> Reallocate</button>
                          <button type="button" onClick={() => setCancelling(b)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 cursor-pointer"><Undo2 className="w-3 h-3" /> Cancel</button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <Modal isOpen={showRule} onClose={() => setShowRule(false)} title="Compensation classes" maxWidth="max-w-md">
        <p className="text-sm text-[#172B50] leading-relaxed">{RULE}</p>
      </Modal>
      {target && (
        <PickClassModal
          target={target}
          onClose={() => setTarget(null)}
          onPick={async (sessionId) => {
            const ok = target.booking
              ? await run(() => moveBooking(target.booking.id, sessionId), `${target.child.name} moved to the new class.`)
              : await run(() => bookMakeup(target.child.id, sessionId, target.credit.id), `Compensation class booked for ${target.child.name}.`);
            if (ok) { setTarget(null); setTab('booked'); }
          }}
        />
      )}
      {cancelling && (
        <CancelModal
          booking={cancelling}
          onClose={() => setCancelling(null)}
          onConfirm={async (reason) => {
            if (await run(() => cancelBooking(cancelling.id, reason), `Cancelled. ${cancelling.child.name} is back under Waiting Kids.`)) setCancelling(null);
          }}
        />
      )}
    </div>
  );
}

function PickClassModal({ target, onClose, onPick }) {
  const { child, credit, booking } = target;
  const [centre, setCentre] = useState('');
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ['compensation', 'eligible', child.id, credit?.id || booking.id],
    queryFn: () => eligibleSessions(child.id, { creditId: credit?.id, bookingId: booking?.id }),
    gcTime: 0, // seats change: always ask again
  });
  const sessions = query.data?.sessions || [];
  const centres = [...new Map(sessions.map((s) => [s.center.id, s.center])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const shown = sessions.filter((s) => !centre || s.center.id === centre);
  const missed = (credit || booking).missed;
  const confirm = async () => {
    setBusy(true);
    await onPick(pick);
    setBusy(false);
  };
  return (
    <Modal isOpen onClose={onClose} title={booking ? 'Reallocate compensation class' : 'Book compensation class'} subtitle={`${child.name} · missed ${formatDay(missed.sessionDate)}, ${missed.batchName}`} maxWidth="max-w-xl">
      <div className="space-y-4">
        {booking && <p className="text-xs text-[#172B50]"><span className="font-bold">Now:</span> {classTime(booking.session)}, {booking.session.batch.name}, {booking.session.center.name}</p>}
        {query.isLoading ? (
          <p className="py-6 text-center text-xs text-[#172B50]/60">Loading classes...</p>
        ) : query.error ? (
          <p className="text-xs font-bold text-rose-700">{query.error.message}</p>
        ) : sessions.length === 0 ? (
          <p className="p-4 rounded-xl bg-[#FFF4E8] border border-[#F4510B25] text-xs text-[#172B50]">No class fits. It must be for this kid&apos;s age, at least 24 hours from now, before the plan ends, with a free seat and not at the time of another class of the kid.</p>
        ) : (
          <>
            {centres.length > 1 && (
              <AppSelect aria-label="Centre" value={centre} onChange={(e) => { setCentre(e.target.value); setPick(''); }} className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-white text-[#172B50]">
                <option value="">All centres</option>
                {centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </AppSelect>
            )}
            <div className="max-h-72 overflow-y-auto space-y-2">
              {shown.map((s) => (
                <label key={s.sessionId} className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer ${pick === s.sessionId ? 'border-[#F4510B] bg-[#FFF4E8]' : 'border-[#172B5014] hover:border-[#F4510B]'}`}>
                  <input type="radio" name="compensation-class" checked={pick === s.sessionId} onChange={() => setPick(s.sessionId)} className="accent-[#F4510B]" />
                  <span className="flex-1 text-xs text-[#172B50]"><span className="font-black">{classTime(s)}</span><span className="block opacity-70">{s.program.name} · {s.batch.name}, {s.center.name}</span><span className="block opacity-70">{coachText(s.coaches)}</span></span>
                  <span className="text-[11px] font-bold text-[#172B50]/70 whitespace-nowrap">{s.seatsLeft} seat{s.seatsLeft === 1 ? '' : 's'} left</span>
                </label>
              ))}
            </div>
          </>
        )}
        <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Close</button>
          <button type="button" disabled={busy || !pick} onClick={confirm} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50">{booking ? 'Move to this class' : 'Book this class'}</button>
        </div>
      </div>
    </Modal>
  );
}

function CancelModal({ booking, onClose, onConfirm }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    await onConfirm(reason.trim());
    setBusy(false);
  };
  return (
    <Modal isOpen onClose={onClose} title="Cancel compensation class" subtitle={`${booking.child.name} · ${classTime(booking.session)}`} maxWidth="max-w-lg">
      <div className="space-y-4">
        <textarea rows={2} aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required)" className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]" />
        <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Keep</button>
          <button type="button" disabled={busy || reason.trim().length < 3} onClick={confirm} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50">Cancel class</button>
        </div>
      </div>
    </Modal>
  );
}
