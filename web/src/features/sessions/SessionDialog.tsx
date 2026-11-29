import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field } from '../../components/ui/Field';
import { Spinner } from '../../components/ui/Spinner';
import { ErrorState } from '../../components/ui/States';
import { formatDateLong, formatDateShort, formatTimeRange, todayIst } from '../../lib/dates';
import { FormError } from '../auth/AuthLayout';
import { authErrorMessage, fieldErrorFor } from '../auth/errors';
import { useCancelSession, useRescheduleSession, useSessionDetail, type SessionLink } from './api';
import { statusInfo } from './sessionStatus';

type Mode = 'view' | 'cancel' | 'reschedule';

const link = (l: SessionLink) => `${formatDateShort(l.sessionDate)}, ${formatTimeRange(l.startAt, l.endAt)}`;

/** Session details with admin actions: cancel (optional comp credit) and reschedule. */
export function SessionDialog({ sessionId, canChange, onClose }: { sessionId: string | null; canChange: boolean; onClose: () => void }) {
  const detail = useSessionDetail(sessionId);
  const cancel = useCancelSession();
  const reschedule = useRescheduleSession();
  const [mode, setMode] = useState<Mode>('view');
  const [reason, setReason] = useState('');
  const [grant, setGrant] = useState(false);
  const [target, setTarget] = useState({ date: '', startTime: '', endTime: '' });

  const session = detail.data;
  useEffect(() => {
    setMode('view');
    setReason('');
    setGrant(false);
    cancel.reset();
    reschedule.reset();
  }, [sessionId]);

  const info = session ? statusInfo(session) : null;
  const open = sessionId !== null;
  const canAct = canChange && session?.status === 'SCHEDULED';

  const submitCancel = (e: FormEvent) => {
    e.preventDefault();
    if (session) cancel.mutate({ id: session.id, reason: reason.trim(), grantCompCredit: grant }, { onSuccess: onClose });
  };
  const submitReschedule = (e: FormEvent) => {
    e.preventDefault();
    if (session) reschedule.mutate({ id: session.id, reason: reason.trim(), date: target.date, startTime: target.startTime, ...(target.endTime ? { endTime: target.endTime } : {}) }, { onSuccess: onClose });
  };
  const err = (path: string) => fieldErrorFor(reschedule.error, path);

  return (
    <Dialog open={open} onClose={onClose} title={mode === 'cancel' ? 'Cancel Session' : mode === 'reschedule' ? 'Reschedule Session' : 'Session'}>
      {detail.isLoading && <Spinner />}
      {detail.isError && <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />}
      {session && mode === 'view' && (
        <div className="space-y-4">
          <div>
            <p className="text-lg font-bold text-navy-900">{formatDateLong(session.sessionDate)}</p>
            <p className="text-slate-800">{formatTimeRange(session.startAt, session.endAt)}</p>
          </div>
          <dl className="space-y-1 text-slate-700">
            <div><dt className="inline font-medium">Batch: </dt><dd className="inline">{session.batch.name}</dd></div>
            <div><dt className="inline font-medium">Program: </dt><dd className="inline">{session.program.name}</dd></div>
            <div><dt className="inline font-medium">Centre: </dt><dd className="inline">{session.center.name}</dd></div>
          </dl>
          {info?.icon && (
            <p className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold ${info.surface}`}>
              <info.icon className="h-4 w-4" aria-hidden="true" /> {info.label}
            </p>
          )}
          {session.holiday?.note && <p className="text-slate-700">Note: {session.holiday.note}</p>}
          {session.status === 'CANCELLED' && (
            <p className="text-slate-700">
              Reason: {session.cancelReason}.{' '}
              {session.compCreditGranted ? 'Enrolled kids get a compensation credit.' : 'No compensation credit was given.'}
            </p>
          )}
          {session.rescheduledTo && <p className="text-slate-700">Moved to {link(session.rescheduledTo)}.</p>}
          {session.rescheduledFrom && <p className="text-slate-700">Moved from {link(session.rescheduledFrom)}.</p>}
          {canAct && (
            <div className="flex flex-col gap-2 pt-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => { setTarget({ date: session.sessionDate < todayIst() ? todayIst() : session.sessionDate, startTime: '', endTime: '' }); setMode('reschedule'); }}>Reschedule</Button>
              <Button variant="danger" onClick={() => setMode('cancel')}>Cancel Session</Button>
            </div>
          )}
        </div>
      )}

      {session && mode === 'cancel' && (
        <form className="space-y-4" onSubmit={submitCancel} noValidate>
          <p className="text-slate-700">{formatDateShort(session.sessionDate)}, {formatTimeRange(session.startAt, session.endAt)} · {session.batch.name}</p>
          <Field label="Reason" name="reason" autoComplete="off" hint="Parents will see this. Also saved in the audit log." value={reason} onChange={(e) => setReason(e.target.value)} />
          <label className="flex min-h-tap cursor-pointer items-start gap-3 rounded-xl border border-slate-300 p-3">
            <input type="checkbox" checked={grant} onChange={(e) => setGrant(e.target.checked)} className="mt-1 h-5 w-5 accent-brand-600" />
            <span>
              <span className="block font-medium text-navy-900">Give a compensation credit to enrolled kids</span>
              <span className="block text-sm text-slate-600">Use this when the academy cancels (for example rain or coach unavailable).</span>
            </span>
          </label>
          <FormError message={cancel.isError ? authErrorMessage(cancel.error) : null} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setMode('view')}>Back</Button>
            <Button type="submit" variant="danger" loading={cancel.isPending} disabled={reason.trim().length < 3}>Cancel Session</Button>
          </div>
        </form>
      )}

      {session && mode === 'reschedule' && (
        <form className="space-y-4" onSubmit={submitReschedule} noValidate>
          <p className="text-slate-700">{formatDateShort(session.sessionDate)}, {formatTimeRange(session.startAt, session.endAt)} · {session.batch.name}</p>
          <Field label="New date" name="date" type="date" min={todayIst()} value={target.date} error={err('date')} onChange={(e) => setTarget({ ...target, date: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts" name="startTime" type="time" value={target.startTime} error={err('startTime')} onChange={(e) => setTarget({ ...target, startTime: e.target.value })} />
            <Field label="Ends (optional)" name="endTime" type="time" value={target.endTime} error={err('endTime')} onChange={(e) => setTarget({ ...target, endTime: e.target.value })} hint="Leave empty to keep the usual length." />
          </div>
          <Field label="Reason" name="reason" autoComplete="off" hint="Saved in the audit log." value={reason} onChange={(e) => setReason(e.target.value)} />
          <FormError message={reschedule.isError && !err('date') && !err('startTime') && !err('endTime') ? authErrorMessage(reschedule.error) : null} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setMode('view')}>Back</Button>
            <Button type="submit" loading={reschedule.isPending} disabled={!target.date || !target.startTime || reason.trim().length < 3}>Move Session</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
