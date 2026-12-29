// Admin: kids who missed a class (Waiting Kids) and the compensation classes booked for them (Booked). CP-01..CP-12.
import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowRightLeft, CalendarPlus, Info, Search, Undo2 } from 'lucide-react';
import AppSelect from '../../components/common/AppSelect';
import KidAvatar from '../../components/common/KidAvatar';
import Modal from '../../components/common/Modal';
import { useCrm } from '../../context/CrmContext';
import { bookingStatus, classTime, coachText, timeText } from '../../features/attendance/compensationView';
import { useWaitingCompensation } from '../../features/attendance/useWaitingCompensation';
import { formatDay } from '../../features/scheduling/sessionAdapter';
import { LocationChangeModal, LocationChangeTable } from './LocationChange';
import { listClassMoves } from '../../services/classMoves';
import { bookMakeup, cancelBooking, eligibleSessions, listBookings, moveBooking } from '../../services/compensation';

const RULE = 'Compensations can be availed at other centers, at other batches, wherever similar programs or programs for similar age group is available.';
const th = 'py-2.5 px-5 whitespace-nowrap';
const small = 'block text-xs font-normal text-[#172B50]/65';
// Every kid is a bordered box of its own, under one heading line.
const boxed = '[&>*]:border-y [&>*]:border-[#172B501A] [&>*:first-child]:border-l [&>*:first-child]:rounded-l-2xl [&>*:last-child]:border-r [&>*:last-child]:rounded-r-2xl';
const row = `${boxed} [&>td]:bg-white [&>td]:transition-colors hover:[&>td]:bg-[#FFF9F3] hover:[&>td]:border-[#F4510B66]`;
const button = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap';

const KidCell = ({ child }) => (
  <div className="flex items-center gap-3">
    <KidAvatar student={child} size="w-10 h-10" />
    <div>
      <span className="font-extrabold text-sm leading-tight block whitespace-nowrap">{child.name}</span>
      <span className="text-[11px] font-bold text-[#F4510B] block mt-0.5">{child.code}</span>
    </div>
  </div>
);

export default function AdminCompensationPage() {
  const { addToast } = useCrm();
  const qc = useQueryClient();
  const { waiting, isLoading, error } = useWaitingCompensation();
  const bookingsQuery = useQuery({ queryKey: ['compensation', 'bookings'], queryFn: () => listBookings() });
  // A cancelled booking puts the kid back under Waiting Kids, so it is not listed twice.
  const bookings = useMemo(() => (bookingsQuery.data || []).filter((b) => b.status !== 'CANCELLED'), [bookingsQuery.data]);

  const movesQuery = useQuery({ queryKey: ['class-moves', 'list'], queryFn: listClassMoves });
  const moves = movesQuery.data || [];
  const [changing, setChanging] = useState(false);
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
      await Promise.all([['compensation'], ['class-moves'], ['kids'], ['attendance']].map((queryKey) => qc.invalidateQueries({ queryKey })));
    }
  };
  const empty = (text) => <tr className={boxed}><td colSpan={5} className="py-12 text-center bg-white text-[#172B50]/60">{text}</td></tr>;

  return (
    <div className="space-y-4">
      {loadError && <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /><span>Could not load compensation classes. {loadError.message}</span></div>}

      <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 bg-[#FFF4E8] p-1 rounded-xl border border-[#172B5014]">
          {[['waiting', `Waiting Kids (${waiting.length})`], ['booked', `Booked (${bookings.length})`], ['location', `Location Change (${moves.length})`]].map(([id, label]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className={`px-4 py-2 rounded-lg text-[13px] font-bold cursor-pointer ${tab === id ? 'bg-[#F4510B] text-white' : 'text-[#172B50] hover:text-[#F4510B]'}`}>{label}</button>
          ))}
        </div>
        {tab === 'location' ? (
          <button type="button" onClick={() => setChanging(true)} className={`${button} ml-auto bg-[#F4510B] hover:bg-[#d84306] text-white !text-[13px] !py-2.5`}><ArrowRightLeft className="w-4 h-4" /> Change Location</button>
        ) : (<>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#172B50] opacity-40 absolute left-3 top-1/2 -translate-y-1/2" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search kid or ID..." className="w-full pl-9 pr-3 py-2.5 text-[13px] rounded-xl border border-[#172B501A] bg-[#FFF4E8]/40 text-[#172B50]" />
        </div>
        <button type="button" aria-label="Compensation rule" onClick={() => setShowRule(true)} className="p-2 rounded-xl border border-[#172B501A] text-[#F4510B] hover:bg-[#FFF4E8] cursor-pointer"><Info className="w-4 h-4" /></button>
        </>)}
      </div>

      <div className="overflow-x-auto">
        {tab === 'location' ? (
          <LocationChangeTable moves={moves} loading={movesQuery.isLoading} error={movesQuery.error} run={run} />
        ) : tab === 'waiting' ? (
          <table className="w-full text-left text-[13px] text-[#172B50] border-separate border-spacing-x-0 border-spacing-y-2">
            <thead className="text-xs font-black uppercase tracking-wider"><tr className={`${boxed} [&>th]:bg-[#FFF4E8]`}><th className={th}>Kid Name</th><th className={th}>Missed class</th><th className={th}>Book before</th><th className={`${th} text-right`}>Action</th></tr></thead>
            <tbody>
              {isLoading ? empty('Loading...') : shownWaiting.length === 0 ? empty(q ? 'No kid found.' : 'No kids waiting. A kid appears here when marked absent.') : shownWaiting.map((c) => (
                <tr key={c.id} className={row}>
                  <td className="py-2 px-5"><KidCell child={c.child} /></td>
                  <td className="py-2 px-5 font-semibold whitespace-nowrap">{formatDay(c.missed.sessionDate)}<span className={small}>{c.missed.batchName}</span></td>
                  <td className="py-2 px-5 font-semibold whitespace-nowrap">{formatDay(c.expiresOn)}</td>
                  <td className="py-2 px-5 text-right"><button type="button" onClick={() => setTarget({ child: c.child, credit: c })} className={`${button} bg-[#F4510B] hover:bg-[#d84306] text-white`}><CalendarPlus className="w-3.5 h-3.5" /> Book</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left text-[13px] text-[#172B50] border-separate border-spacing-x-0 border-spacing-y-2">
            <thead className="text-xs font-black uppercase tracking-wider"><tr className={`${boxed} [&>th]:bg-[#FFF4E8]`}><th className={th}>Kid Name</th><th className={th}>Missed class</th><th className={th}>Compensation class</th><th className={th}>Status</th><th className={`${th} text-right`}>Actions</th></tr></thead>
            <tbody>
              {bookingsQuery.isLoading ? empty('Loading...') : shownBookings.length === 0 ? empty(q ? 'No kid found.' : 'No compensation classes booked yet.') : shownBookings.map((b) => {
                const status = bookingStatus(b);
                return (
                  <tr key={b.id} className={row}>
                    <td className="py-2 px-5"><KidCell child={b.child} /></td>
                    <td className="py-2 px-5 font-semibold whitespace-nowrap">{formatDay(b.missed.sessionDate)}<span className={small}>{b.missed.batchName}</span></td>
                    <td className="py-2 px-5 font-bold">{classTime(b.session)}<span className={small}>{b.session.batch.name}, {b.session.center.name} · {coachText(b.session.coaches)}</span></td>
                    <td className="py-2 px-5"><span className={`px-3 py-1 rounded-lg text-xs font-bold border whitespace-nowrap ${status.style}`}>{status.label}</span></td>
                    <td className="py-2 px-5">
                      {status.canChange && (
                        <div className="flex justify-end gap-2">
                          <button type="button" onClick={() => setTarget({ child: b.child, booking: b })} className={`${button} bg-[#FFF4E8] text-[#F4510B] border border-[#F4510B30]`}><ArrowRightLeft className="w-3.5 h-3.5" /> Reallocate</button>
                          <button type="button" onClick={() => setCancelling(b)} className={`${button} bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200`}><Undo2 className="w-3.5 h-3.5" /> Cancel</button>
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
      {changing && <LocationChangeModal run={run} onClose={() => setChanging(false)} onDone={() => setChanging(false)} />}
      {target && (
        <PickClassModal
          target={target}
          onClose={() => setTarget(null)}
          onPick={async (sessionId, moveRegular) => {
            const ok = target.booking
              ? await run(() => moveBooking(target.booking.id, sessionId, moveRegular), `${target.child.name} moved to the new class.`)
              : await run(() => bookMakeup(target.child.id, sessionId, target.credit.id, moveRegular), `Compensation class booked for ${target.child.name}.`);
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

/** One fact of a class in its own small box, so it is seen at a glance. */
const Tag = ({ tone = 'border-[#172B5030] text-[#172B50]', children }) => (
  <span className={`px-1.5 py-px rounded-md border bg-white text-[10px] leading-[14px] font-bold whitespace-nowrap ${tone}`}>{children}</span>
);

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
  const picked = sessions.find((s) => s.sessionId === pick);
  const missed = (credit || booking).missed;
  const confirm = async () => {
    setBusy(true);
    await onPick(pick, Boolean(picked?.renewedClass));
    setBusy(false);
  };
  return (
    <Modal isOpen onClose={onClose} title={booking ? 'Reallocate compensation class' : 'Book compensation class'} subtitle={`${child.name} · missed ${formatDay(missed.sessionDate)}, ${missed.batchName}`} maxWidth="max-w-xl">
      <div className="space-y-4">
        {booking && <p className="text-[13px] text-[#172B50]"><span className="font-bold">Now:</span> {classTime(booking.session)}, {booking.session.batch.name}, {booking.session.center.name}</p>}
        {query.isLoading ? (
          <p className="py-6 text-center text-[13px] text-[#172B50]/60">Loading classes...</p>
        ) : query.error ? (
          <p className="text-[13px] font-bold text-rose-700">{query.error.message}</p>
        ) : sessions.length === 0 ? (
          <p className="p-4 rounded-xl bg-[#FFF4E8] border border-[#F4510B25] text-[13px] text-[#172B50]">No class fits. It must be for this kid&apos;s age, at least 24 hours from now, before its last date, with a free seat and not at the time of another class of the kid.</p>
        ) : (
          <>
            {centres.length > 1 && (
              <AppSelect aria-label="Centre" value={centre} onChange={(e) => { setCentre(e.target.value); setPick(''); }} className="w-full px-3 py-2 text-[13px] font-bold rounded-xl border border-[#172B501A] bg-white text-[#172B50]">
                <option value="">All centres</option>
                {centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </AppSelect>
            )}
            <div className="max-h-80 overflow-y-auto space-y-2">
              {shown.map((s) => (
                <label key={s.sessionId} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border cursor-pointer ${pick === s.sessionId ? 'border-[#F4510B] bg-[#FFF4E8]' : 'border-[#172B5014] hover:border-[#F4510B]'}`}>
                  <input type="radio" name="compensation-class" checked={pick === s.sessionId} onChange={() => setPick(s.sessionId)} className="accent-[#F4510B]" />
                  <span className="flex-1 min-w-0 text-[13px] text-[#172B50]">
                    <span className="flex items-center gap-2">
                      <span className="font-extrabold text-sm whitespace-nowrap">{formatDay(s.sessionDate)}</span>
                      <Tag tone="border-[#F4510B66] text-[#F4510B]">{timeText(s)}</Tag>
                      <span className="ml-auto text-xs font-bold text-[#172B50]/70 whitespace-nowrap">{s.seatsLeft} seat{s.seatsLeft === 1 ? '' : 's'} left</span>
                    </span>
                    <span className="flex flex-wrap gap-1 mt-1.5">
                      <Tag>{s.program.name}</Tag>
                      <Tag>{s.batch.name}</Tag>
                      <Tag tone="border-emerald-300 text-emerald-700">{s.center.name}</Tag>
                    </span>
                    <span className="block mt-1 text-[11px] opacity-75">{coachText(s.coaches)}</span>
                    {s.renewedClass && <span className="block mt-0.5 font-bold text-amber-700">Regular class of the renewed plan</span>}
                  </span>
                </label>
              ))}
            </div>
          </>
        )}
        {picked?.renewedClass && (
          <p className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[13px] text-[#172B50]">
            {child.name} has renewed the plan, and {formatDay(picked.sessionDate)} is its first regular class. If you book it as compensation, the new plan starts from the next class. No class is lost.
          </p>
        )}
        <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-[13px] font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Close</button>
          <button type="button" disabled={busy || !pick} onClick={confirm} className="px-5 py-2 rounded-xl text-[13px] font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50">{picked?.renewedClass ? 'Move regular class and book' : booking ? 'Move to this class' : 'Book this class'}</button>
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
        <textarea rows={2} aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required)" className="w-full px-3 py-2 text-[13px] rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]" />
        <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-[13px] font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Keep</button>
          <button type="button" disabled={busy || reason.trim().length < 3} onClick={confirm} className="px-5 py-2 rounded-xl text-[13px] font-extrabold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50">Cancel class</button>
        </div>
      </div>
    </Modal>
  );
}
