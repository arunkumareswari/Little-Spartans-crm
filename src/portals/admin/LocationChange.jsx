// Admin and Super Coach: one class of a kid at another location of the same program. MV-01..MV-03.
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, Undo2 } from 'lucide-react';
import AppSelect from '../../components/common/AppSelect';
import Modal from '../../components/common/Modal';
import { classTime, coachText, timeText } from '../../features/attendance/compensationView';
import { formatDay } from '../../features/scheduling/sessionAdapter';
import { classMoveOptions, moveClass, searchMovableKids, undoClassMove } from '../../services/classMoves';

const th = 'py-2.5 px-5 whitespace-nowrap';
const small = 'block text-xs font-normal text-[#172B50]/65';
const boxed = '[&>*]:border-y [&>*]:border-[#172B501A] [&>*:first-child]:border-l [&>*:first-child]:rounded-l-2xl [&>*:last-child]:border-r [&>*:last-child]:rounded-r-2xl';
const field = 'w-full px-3 py-2 text-[13px] font-bold rounded-xl border border-[#172B501A] bg-white text-[#172B50]';
const place = (c) => `${c.batch.name}, ${c.center.name}`;

/** The list of changes; `run(call, message)` shows the toast and refreshes the pages that count kids. */
export function LocationChangeTable({ moves, loading, error, run }) {
  const empty = (text) => <tr className={boxed}><td colSpan={4} className="py-12 text-center bg-white text-[#172B50]/60">{text}</td></tr>;
  return (
    <table className="w-full text-left text-[13px] text-[#172B50] border-separate border-spacing-x-0 border-spacing-y-2">
      <thead className="text-xs font-black uppercase tracking-wider"><tr className={`${boxed} [&>th]:bg-[#FFF4E8]`}><th className={th}>Kid Name</th><th className={th}>Own class</th><th className={th}>Attends at</th><th className={`${th} text-right`}>Action</th></tr></thead>
      <tbody>
        {loading ? empty('Loading...') : error ? empty(error.message) : moves.length === 0 ? empty('No location changes.') : moves.map((m) => (
          <tr key={m.id} className={`${boxed} [&>td]:bg-white`}>
            <td className="py-2 px-5 font-extrabold">{m.child.name}<span className="text-[11px] font-bold text-[#F4510B] block">{m.child.code}</span></td>
            <td className="py-2 px-5 font-semibold whitespace-nowrap">{classTime(m.from)}<span className={small}>{place(m.from)}</span></td>
            <td className="py-2 px-5 font-bold whitespace-nowrap">{classTime(m.to)}<span className={small}>{place(m.to)} · {coachText(m.to.coaches)}</span></td>
            <td className="py-2 px-5 text-right">
              {new Date(m.from.startAt) > new Date() && new Date(m.to.startAt) > new Date() && (
                <button type="button" onClick={() => run(() => undoClassMove(m.id), `${m.child.name} is back in their own class on ${formatDay(m.from.sessionDate)}.`)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200"><Undo2 className="w-3.5 h-3.5" /> Undo</button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function LocationChangeModal({ run, onClose, onDone }) {
  const [search, setSearch] = useState('');
  const [kid, setKid] = useState(null); // one active plan of a kid
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const word = search.trim();
  const kids = useQuery({ queryKey: ['class-moves', 'kids', word], queryFn: () => searchMovableKids(word), enabled: !kid && word.length >= 2 });
  const own = useQuery({ queryKey: ['class-moves', 'own', kid?.enrolmentId], queryFn: () => classMoveOptions(kid.enrolmentId), enabled: Boolean(kid), gcTime: 0 });
  const other = useQuery({ queryKey: ['class-moves', 'other', kid?.enrolmentId, from], queryFn: () => classMoveOptions(kid.enrolmentId, from), enabled: Boolean(kid && from), gcTime: 0 });
  const classes = other.data?.other || [];
  const save = async () => {
    setBusy(true);
    const ok = await run(() => moveClass({ enrolmentId: kid.enrolmentId, fromSessionId: from, toSessionId: to }), `${kid.child.name}'s class is changed.`);
    setBusy(false);
    if (ok) onDone();
  };
  return (
    <Modal isOpen onClose={onClose} title="Change class location" subtitle="One class at another location, same program" maxWidth="max-w-xl">
      <div className="space-y-4 text-[13px] text-[#172B50]">
        {kid ? (
          <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-[#FFF4E8] border border-[#F4510B30]">
            <span><span className="font-extrabold">{kid.child.name}</span> <span className="text-[#F4510B] font-bold text-xs">{kid.child.code}</span><span className={small}>{kid.program.name} · {place(kid)}</span></span>
            <button type="button" onClick={() => { setKid(null); setFrom(''); setTo(''); }} className="text-xs font-bold text-[#F4510B] cursor-pointer">Change</button>
          </div>
        ) : (
          <div>
            <div className="relative">
              <Search className="w-4 h-4 opacity-40 absolute left-3 top-1/2 -translate-y-1/2" />
              <input autoFocus type="text" aria-label="Search kid" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search kid or ID..." className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[#172B501A] bg-white" />
            </div>
            <div className="mt-2 space-y-1.5 max-h-64 overflow-y-auto">
              {(kids.data || []).map((k) => (
                <button key={k.enrolmentId} type="button" onClick={() => setKid(k)} className="w-full text-left px-3 py-2 rounded-xl border border-[#172B5014] hover:border-[#F4510B] cursor-pointer">
                  <span className="font-extrabold">{k.child.name}</span> <span className="text-[#F4510B] font-bold text-xs">{k.child.code}</span><span className={small}>{k.program.name} · {place(k)}</span>
                </button>
              ))}
              {word.length >= 2 && kids.data?.length === 0 && <p className="py-3 text-center opacity-60">No kid with an active plan found.</p>}
              {kids.error && <p className="font-bold text-rose-700">{kids.error.message}</p>}
            </div>
          </div>
        )}
        {kid && (
          <div>
            <span className="block text-xs font-bold mb-1">Class to change</span>
            <AppSelect aria-label="Class to change" value={from} onChange={(e) => { setFrom(e.target.value); setTo(''); }} className={field}>
              <option value="">{own.isLoading ? 'Loading...' : 'Select class'}</option>
              {(own.data?.own || []).map((c) => <option key={c.sessionId} value={c.sessionId}>{`${formatDay(c.sessionDate)}, ${timeText(c)}`}</option>)}
            </AppSelect>
            {own.error && <p className="mt-1 font-bold text-rose-700">{own.error.message}</p>}
          </div>
        )}
        {from && (other.isLoading ? <p className="py-4 text-center opacity-60">Loading classes...</p> : classes.length === 0 ? (
          <p className="p-4 rounded-xl bg-[#FFF4E8] border border-[#F4510B25]">{other.error ? other.error.message : 'No class of this program at another location has a free seat before the plan ends.'}</p>
        ) : (
          <div className="max-h-72 overflow-y-auto space-y-2">
            {classes.map((c) => (
              <label key={c.sessionId} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border cursor-pointer ${to === c.sessionId ? 'border-[#F4510B] bg-[#FFF4E8]' : 'border-[#172B5014] hover:border-[#F4510B]'}`}>
                <input type="radio" name="location-class" checked={to === c.sessionId} onChange={() => setTo(c.sessionId)} className="accent-[#F4510B]" />
                <span className="flex-1">
                  <span className="font-extrabold">{formatDay(c.sessionDate)}, {timeText(c)}</span>
                  <span className={small}>{place(c)} · {coachText(c.coaches)}</span>
                </span>
                <span className="text-xs font-bold opacity-70 whitespace-nowrap">{c.seatsLeft} seat{c.seatsLeft === 1 ? '' : 's'} left</span>
              </label>
            ))}
          </div>
        ))}
        <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl font-bold hover:bg-slate-100 cursor-pointer">Close</button>
          <button type="button" disabled={busy || !to} onClick={save} className="px-5 py-2 rounded-xl font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50">Change class</button>
        </div>
      </div>
    </Modal>
  );
}
