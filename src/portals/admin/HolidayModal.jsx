// Add Holiday: for all locations, one location or one batch. Each class of those days is added at the end of the plan
// or held on another day (S-47); then the message for the parents is ready to copy.
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Copy } from 'lucide-react';
import AppSelect from '../../components/common/AppSelect';
import { clockLabel, DateInput, TimeInput } from '../../components/common/DateTimeInputs';
import Modal from '../../components/common/Modal';
import { formatDay, istTime } from '../../features/scheduling/sessionAdapter';
import { listAllBatches } from '../../services/batches';
import { listSessions } from '../../services/sessions';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';

const tomorrow = () => new Date(Date.parse(todayLocalIso()) + 86_400_000).toISOString().slice(0, 10);
const TYPES = ['National Holiday', 'Festival Holiday', 'Academy Holiday', 'Weather / Emergency Break'];
const input = 'w-full px-3 py-2 rounded-xl border border-[#172B5022] bg-white text-[13px] font-semibold text-[#172B50] outline-none focus:border-[#F4510B]';
const label = 'block text-xs font-bold text-[#172B50] mb-1';

const Field = ({ name, className = '', children }) => <label className={`block ${className}`}><span className={label}>{name}</span>{children}</label>;
const Tag = ({ tone = 'border-[#172B5030] text-[#172B50]', children }) => <span className={`px-1.5 py-px rounded-md border bg-white text-[10px] leading-[14px] font-bold whitespace-nowrap ${tone}`}>{children}</span>;

/** What the parents are told: one line for every class of those days. */
export function holidayMessage({ name, from, to, classes, moves }) {
  const days = from === to ? `${formatDay(from)} is a holiday` : `${formatDay(from)} to ${formatDay(to)} are holidays`;
  const lines = classes.map((s) => {
    const move = moves[s.id];
    return `• ${s.batch.name}, ${s.center.name} (${formatDay(s.sessionDate)}): ${move ? `held on ${formatDay(move.date)}, ${clockLabel(move.startTime)}` : 'added at the end of your plan'}`;
  });
  return [`Dear Parent, ${days} (${name}).`, ...(lines.length ? ['', 'No class is lost:', ...lines] : []), '', 'Little Spartans'].join('\n');
}

export default function HolidayModal({ locations, onSave, onClose }) {
  const [form, setForm] = useState({ name: '', from: tomorrow(), to: tomorrow(), type: 'Festival Holiday', centerId: '', batchId: '' });
  const [moves, setMoves] = useState({}); // session id -> { date, startTime }; a class not in here goes to the end
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [copied, setCopied] = useState(false);

  const change = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setMoves({});
    setError('');
  };
  const { from, to, centerId, batchId } = form;
  const validDays = Boolean(from && to && from <= to);
  const batchesQuery = useQuery({ queryKey: ['batches', 'all-open'], queryFn: listAllBatches });
  const batches = (batchesQuery.data || []).filter((b) => b.center.id === centerId);
  const sessionsQuery = useQuery({ queryKey: ['sessions', 'holiday', from, to], queryFn: () => listSessions(from, to), enabled: validDays && !message });
  const classes = validDays
    ? (sessionsQuery.data || []).filter((s) => s.status === 'SCHEDULED' && (!centerId || s.center.id === centerId) && (!batchId || s.batch.id === batchId))
    : [];

  const setMove = (s, patch) => setMoves((m) => ({ ...m, [s.id]: { date: '', startTime: istTime(s.startAt), ...m[s.id], ...patch } }));
  const toEnd = (s) => setMoves(({ [s.id]: _gone, ...rest }) => rest);
  const allOn = (date) => setMoves(Object.fromEntries(classes.map((s) => [s.id, { date, startTime: moves[s.id]?.startTime || istTime(s.startAt) }])));

  const save = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setError('Write the holiday name.');
    if (!validDays) return setError('The last day cannot be before the first day.');
    if (classes.some((s) => moves[s.id] && !(moves[s.id].date && moves[s.id].startTime))) return setError('Pick the new date and time for every class you are moving.');
    setBusy(true);
    setError('');
    const result = await onSave({ ...form, name: form.name.trim(), moves: classes.filter((s) => moves[s.id]).map((s) => ({ sessionId: s.id, ...moves[s.id] })) });
    setBusy(false);
    if (!result.success) return setError(result.error);
    return setMessage(holidayMessage({ name: form.name.trim(), from, to, classes, moves }));
  };

  const copy = async () => {
    await navigator.clipboard.writeText(message);
    setCopied(true);
  };

  if (message !== null) {
    return (
      <Modal isOpen onClose={onClose} title="Holiday added" subtitle="Send this message to the parents">
        <div className="space-y-4">
          <textarea aria-label="Message for parents" rows={Math.min(14, message.split('\n').length + 2)} value={message} onChange={(e) => { setMessage(e.target.value); setCopied(false); }} className={`${input} leading-relaxed font-medium`} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-[13px] font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Close</button>
            <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-[13px] font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer"><Copy className="w-3.5 h-3.5" /> {copied ? 'Copied' : 'Copy message'}</button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal isOpen onClose={onClose} title="Add Holiday" width="min(680px, calc(100vw - 32px))" maxWidth="max-w-[680px]">
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field name="Holiday Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={200} placeholder="Example: Pongal" className={input} /></Field>
          <Field name="Holiday Type">
            <AppSelect aria-label="Holiday Type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className={input}>
              {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </AppSelect>
          </Field>
          <Field name="From"><DateInput aria-label="From" required min={todayLocalIso()} value={from} onChange={(e) => change({ from: e.target.value, to: to < e.target.value ? e.target.value : to })} className={input} /></Field>
          <Field name="To"><DateInput aria-label="To" required min={from} value={to} onChange={(e) => change({ to: e.target.value })} className={input} /></Field>
          <Field name="Location" className={centerId ? '' : 'sm:col-span-2'}>
            <AppSelect aria-label="Location" value={centerId} onChange={(e) => change({ centerId: e.target.value, batchId: '' })} className={input}>
              <option value="">All Locations</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </AppSelect>
          </Field>
          {centerId && (
            <Field name="Batch">
              <AppSelect aria-label="Batch" value={batchId} onChange={(e) => change({ batchId: e.target.value })} className={input}>
                <option value="">All Batches</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </AppSelect>
            </Field>
          )}
        </div>

        <section>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h4 className="text-[13px] font-extrabold text-[#172B50]">Classes on {from === to ? 'this day' : 'these days'} ({classes.length})</h4>
            {classes.length > 1 && (
              <div className="flex items-center gap-2 text-xs font-bold text-[#172B50]">
                <span>Move all to</span>
                <span className="w-40"><DateInput aria-label="Move all to" min={todayLocalIso()} value="" onChange={(e) => e.target.value && allOn(e.target.value)} className={input} /></span>
              </div>
            )}
          </div>
          {sessionsQuery.isLoading ? (
            <p className="py-4 text-center text-[13px] text-[#172B50]/60">Loading classes...</p>
          ) : sessionsQuery.error ? (
            <p className="text-[13px] font-bold text-rose-700">{sessionsQuery.error.message}</p>
          ) : classes.length === 0 ? (
            <p className="p-3 rounded-xl bg-[#FFF4E8] text-[13px] text-[#172B50]">No classes to change on {from === to ? 'this day' : 'these days'}. Plans that run over the holiday get their class at the end.</p>
          ) : (
            <ul className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {classes.map((s) => {
                const move = moves[s.id];
                return (
                  <li key={s.id} className="px-3 py-2 rounded-xl border border-[#172B501A]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[13px] font-extrabold text-[#172B50]">{s.batch.name}</span>
                        <div className="flex flex-wrap gap-1 mt-1">
                          <Tag>{formatDay(s.sessionDate)}</Tag>
                          <Tag tone="border-[#F4510B66] text-[#F4510B]">{clockLabel(istTime(s.startAt))}</Tag>
                          <Tag tone="border-emerald-300 text-emerald-700">{s.center.name}</Tag>
                        </div>
                      </div>
                      <div className="flex rounded-lg border border-[#172B501A] p-0.5" role="group" aria-label={`${s.batch.name}: what happens to the class`}>
                        {[['Add at the end', !move, () => toEnd(s)], ['New date', Boolean(move), () => setMove(s, {})]].map(([text, on, pick]) => (
                          <button key={text} type="button" aria-pressed={on} onClick={pick} className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${on ? 'bg-[#F4510B] text-white' : 'text-[#172B50] hover:text-[#F4510B]'}`}>{text}</button>
                        ))}
                      </div>
                    </div>
                    {move && (
                      <div className="grid grid-cols-2 gap-2 mt-2">
                        <DateInput aria-label={`New date: ${s.batch.name}`} min={todayLocalIso()} value={move.date} onChange={(e) => setMove(s, { date: e.target.value })} className={input} />
                        <TimeInput aria-label={`New time: ${s.batch.name}`} value={move.startTime} onChange={(e) => setMove(s, { startTime: e.target.value })} className={input} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {error && <p role="alert" className="text-[13px] font-bold text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-[13px] font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy || sessionsQuery.isLoading} className="px-5 py-2 rounded-xl text-[13px] font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50">Save Holiday</button>
        </div>
      </form>
    </Modal>
  );
}
