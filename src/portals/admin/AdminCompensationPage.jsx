import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CalendarPlus, Search, Ticket, Undo2 } from 'lucide-react';
import Modal from '../../components/common/Modal';
import { useCrm } from '../../context/CrmContext';
import { formatDay, istTime } from '../../features/scheduling/sessionAdapter';
import { bookMakeup, cancelBooking, eligibleSessions, listBookings, listCredits } from '../../services/compensation';
import AppSelect from '../../components/common/AppSelect';

const CREDIT = {
  AVAILABLE: { label: 'Available', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  USED: { label: 'Used', style: 'bg-purple-50 text-purple-700 border-purple-200' },
  EXPIRED: { label: 'Expired', style: 'bg-slate-100 text-slate-600 border-slate-200' },
  VOID: { label: 'Void', style: 'bg-slate-100 text-slate-500 border-slate-200' },
};
const BOOKING = {
  CONFIRMED: { label: 'Confirmed', style: 'bg-blue-50 text-blue-700 border-blue-200' },
  ATTENDED: { label: 'Attended', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  MISSED: { label: 'Missed', style: 'bg-rose-50 text-rose-700 border-rose-200' },
  CANCELLED: { label: 'Cancelled', style: 'bg-slate-100 text-slate-600 border-slate-200' },
};
const field = 'w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]';

/** Admin: who owes a make-up class, and booking it (CP-01..CP-07). A missed class earns a credit; the Admin spends it on a session at any centre. */
export default function AdminCompensationPage() {
  const { addToast } = useCrm();
  const qc = useQueryClient();
  const creditsQuery = useQuery({ queryKey: ['compensation', 'credits'], queryFn: () => listCredits() });
  const bookingsQuery = useQuery({ queryKey: ['compensation', 'bookings'], queryFn: () => listBookings() });
  const credits = useMemo(() => creditsQuery.data || [], [creditsQuery.data]);
  const bookings = useMemo(() => bookingsQuery.data || [], [bookingsQuery.data]);

  const [tab, setTab] = useState('credits');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [busy, setBusy] = useState(false);
  const [booking, setBooking] = useState(null); // { child, sessions, balance, pick }
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');

  const q = search.trim().toLowerCase();
  const matches = (name, code) => !q || name.toLowerCase().includes(q) || code.toLowerCase().includes(q);
  const shownCredits = credits.filter((c) => matches(c.child.name, c.child.code) && (statusFilter === 'All' || c.status === statusFilter));
  const shownBookings = bookings.filter((b) => matches(b.child.name, b.child.code) && (statusFilter === 'All' || b.status === statusFilter));
  const balance = (childId) => credits.filter((c) => c.child.id === childId && c.spendable).length;

  const refresh = () => qc.invalidateQueries({ queryKey: ['compensation'] });
  const fail = (error) => addToast(error.message || 'Something went wrong. Please try again.', 'error');

  const openBooking = async (child) => {
    setBusy(true);
    try {
      const result = await eligibleSessions(child.id);
      setBooking({ child, ...result, pick: result.sessions[0]?.sessionId || '' });
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };
  const confirmBooking = async () => {
    setBusy(true);
    try {
      await bookMakeup(booking.child.id, booking.pick);
      await refresh();
      addToast(`Make-up class booked for ${booking.child.name}.`, 'success');
      setBooking(null);
      setTab('bookings');
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };
  const confirmCancel = async () => {
    setBusy(true);
    try {
      await cancelBooking(cancelling.id, reason.trim());
      await refresh();
      addToast('Booking cancelled. The credit is available again.', 'success');
      setCancelling(null);
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  const spendableKids = [...new Map(credits.filter((c) => c.spendable).map((c) => [c.child.id, c.child])).values()];
  const th = 'py-3 px-3';
  const statuses = tab === 'credits' ? CREDIT : BOOKING;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="bg-white p-5 rounded-2xl border border-[#172B5012] shadow-card flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F4510B]"><Ticket className="w-3.5 h-3.5" /> Compensation</div>
          <h2 className="text-xl font-extrabold text-[#172B50] tracking-tight mt-0.5">Make-up Classes</h2>
          <p className="text-xs text-[#172B50] opacity-70 mt-0.5">A kid who misses a class earns one make-up credit, valid until the enrolment ends. Book it into any centre, at least 24 hours ahead, for the same age group.</p>
        </div>
        <div className="flex items-center gap-2">
          <AppSelect aria-label="Book make-up for" disabled={busy || spendableKids.length === 0} value="" onChange={(e) => { const kid = spendableKids.find((k) => k.id === e.target.value); if (kid) openBooking(kid); }} className="px-3 py-2.5 text-xs font-bold rounded-xl bg-[#F4510B] text-white cursor-pointer disabled:opacity-50">
            <option value="">+ Book Make-up Class</option>
            {spendableKids.map((k) => <option key={k.id} value={k.id} className="text-[#172B50]">{k.name} ({k.code}) • {balance(k.id)} credit{balance(k.id) === 1 ? '' : 's'}</option>)}
          </AppSelect>
        </div>
      </div>

      {(creditsQuery.error || bookingsQuery.error) && <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /><span>Could not load compensation data. {(creditsQuery.error || bookingsQuery.error).message}</span></div>}

      <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 bg-[#FFF4E8] p-1 rounded-xl border border-[#172B5014]">
          {[['credits', `Credits (${credits.filter((c) => c.spendable).length} available)`], ['bookings', `Bookings (${bookings.length})`]].map(([id, label]) => (
            <button key={id} type="button" onClick={() => { setTab(id); setStatusFilter('All'); }} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${tab === id ? 'bg-[#172B50] text-white' : 'text-[#172B50] opacity-75 hover:opacity-100'}`}>{label}</button>
          ))}
        </div>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#172B50] opacity-40 absolute left-3 top-1/2 -translate-y-1/2" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search kid or ID..." className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#172B501A] bg-[#FFF4E8]/40 text-[#172B50]" />
        </div>
        <AppSelect value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]">
          <option value="All">All Statuses</option>
          {Object.entries(statuses).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </AppSelect>
      </div>

      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'credits' ? (
            <table className="w-full text-left text-xs text-[#172B50]">
              <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider"><tr><th className="py-3 px-4">Kid</th><th className={th}>Missed class</th><th className={th}>Valid until</th><th className={`${th} text-center`}>Status</th><th className="py-3 px-4 text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-[#172B5010]">
                {creditsQuery.isLoading ? <tr><td colSpan={5} className="py-12 text-center opacity-60">Loading…</td></tr> : shownCredits.length === 0 ? <tr><td colSpan={5} className="py-12 text-center opacity-60">No credits yet. A credit appears when a kid is marked absent.</td></tr> : shownCredits.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FFF4E8]/40">
                    <td className="py-3.5 px-4 font-black">{c.child.name}<span className="block text-[11px] font-normal opacity-60">{c.child.code}</span></td>
                    <td className="py-3.5 px-3">{formatDay(c.missed.sessionDate)}<span className="block text-[11px] opacity-60">{c.missed.batchName}</span></td>
                    <td className="py-3.5 px-3">{formatDay(c.expiresOn)}</td>
                    <td className="py-3.5 px-3 text-center"><span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${CREDIT[c.status].style}`}>{CREDIT[c.status].label}</span></td>
                    <td className="py-3.5 px-4 text-right">{c.spendable && <button type="button" disabled={busy} onClick={() => openBooking(c.child)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#172B50] hover:bg-[#F4510B] text-white cursor-pointer disabled:opacity-50"><CalendarPlus className="w-3 h-3" /> Book</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs text-[#172B50]">
              <thead className="bg-[#FFF4E8] border-b border-[#172B5015] text-[10.5px] font-extrabold uppercase tracking-wider"><tr><th className="py-3 px-4">Kid</th><th className={th}>Make-up session</th><th className={th}>Location</th><th className={`${th} text-center`}>Status</th><th className="py-3 px-4 text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-[#172B5010]">
                {bookingsQuery.isLoading ? <tr><td colSpan={5} className="py-12 text-center opacity-60">Loading…</td></tr> : shownBookings.length === 0 ? <tr><td colSpan={5} className="py-12 text-center opacity-60">No make-up bookings.</td></tr> : shownBookings.map((b) => (
                  <tr key={b.id} className="hover:bg-[#FFF4E8]/40">
                    <td className="py-3.5 px-4 font-black">{b.child.name}<span className="block text-[11px] font-normal opacity-60">{b.child.code}</span></td>
                    <td className="py-3.5 px-3">{formatDay(b.session.sessionDate)} • {istTime(b.session.startAt)}<span className="block text-[11px] opacity-60">{b.session.batch.name}</span></td>
                    <td className="py-3.5 px-3 font-bold text-[#F4510B]">{b.session.center.name}</td>
                    <td className="py-3.5 px-3 text-center"><span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${BOOKING[b.status].style}`}>{BOOKING[b.status].label}</span>{b.cancelReason && <span className="block text-[11px] opacity-60 mt-0.5">{b.cancelReason}</span>}</td>
                    <td className="py-3.5 px-4 text-right">{b.status === 'CONFIRMED' && new Date(b.session.startAt) > new Date() && <button type="button" onClick={() => { setReason(''); setCancelling(b); }} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 cursor-pointer"><Undo2 className="w-3 h-3" /> Cancel</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <Modal isOpen={Boolean(booking)} onClose={() => setBooking(null)} title="Book Make-up Class" subtitle={booking ? `${booking.child.name} • ${booking.balance} credit${booking.balance === 1 ? '' : 's'} available` : ''} maxWidth="max-w-xl">
        {booking && (
          <div className="space-y-4">
            {booking.sessions.length === 0 ? (
              <p className="p-4 rounded-xl bg-[#FFF4E8] border border-[#F4510B25] text-xs text-[#172B50]">No session fits yet: it must be at least 24 hours away, before the credit expires, for this kid's age group and with a seat free.</p>
            ) : (
              <div className="max-h-72 overflow-y-auto space-y-2">
                {booking.sessions.map((s) => (
                  <label key={s.sessionId} className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer ${booking.pick === s.sessionId ? 'border-[#F4510B] bg-[#FFF4E8]' : 'border-[#172B5014] hover:border-[#F4510B]'}`}>
                    <input type="radio" name="makeup" checked={booking.pick === s.sessionId} onChange={() => setBooking({ ...booking, pick: s.sessionId })} />
                    <div className="text-xs text-[#172B50]"><span className="font-black">{formatDay(s.sessionDate)}, {istTime(s.startAt)} – {istTime(s.endAt)}</span><span className="block opacity-70">{s.batch.name} • {s.center.name} • {s.program.name} • {s.seatsLeft} seat{s.seatsLeft === 1 ? '' : 's'} left</span></div>
                  </label>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
              <button type="button" onClick={() => setBooking(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Close</button>
              <button type="button" disabled={busy || !booking.pick} onClick={confirmBooking} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50">Confirm Booking</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={Boolean(cancelling)} onClose={() => setCancelling(null)} title="Cancel Make-up Booking" subtitle={cancelling ? `${cancelling.child.name} • ${formatDay(cancelling.session.sessionDate)}` : ''} maxWidth="max-w-lg">
        <div className="space-y-4">
          <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is it cancelled? (required)..." className={field} />
          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button type="button" onClick={() => setCancelling(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Keep</button>
            <button type="button" disabled={busy || reason.trim().length < 3} onClick={confirmCancel} className="px-5 py-2 rounded-xl text-xs font-extrabold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50">Cancel Booking</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
