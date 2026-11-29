import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field } from '../../components/ui/Field';
import { addDays, todayIst } from '../../lib/dates';
import { FormError } from '../auth/AuthLayout';
import { authErrorMessage } from '../auth/errors';
import { useWithdrawEnrolment, type EnrolmentView } from './api';

/** Withdraw an enrolment (K-50): effective date, a reason for the audit log, and a confirmation. The seat is freed from that date. */
export function WithdrawDialog({ enrolment, onClose }: { enrolment: EnrolmentView | null; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(todayIst());
  const withdraw = useWithdrawEnrolment();
  useEffect(() => {
    if (!enrolment) return;
    setReason('');
    setDate(todayIst() > enrolment.endDate ? enrolment.endDate : todayIst());
    withdraw.reset();
  }, [enrolment?.id]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (enrolment) withdraw.mutate({ id: enrolment.id, reason: reason.trim(), effectiveDate: date, version: enrolment.version }, { onSuccess: onClose });
  };

  return (
    <Dialog open={enrolment !== null} onClose={onClose} title="Withdraw Enrolment" size="sm">
      <form className="space-y-4" onSubmit={submit} noValidate>
        <p className="text-slate-700">{enrolment?.program.name} will stop on the date below and the seat is given up. This cannot be undone: enrol the kid again if they come back.</p>
        <Field label="Last day" name="effectiveDate" type="date" min={addDays(todayIst(), -7)} max={enrolment?.endDate} value={date} onChange={(e) => setDate(e.target.value)} />
        <Field label="Reason" name="reason" autoComplete="off" hint="Saved in the audit log." value={reason} onChange={(e) => setReason(e.target.value)} />
        <FormError message={withdraw.isError ? authErrorMessage(withdraw.error) : null} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="danger" loading={withdraw.isPending} disabled={reason.trim().length < 3 || !date}>Withdraw</Button>
        </div>
      </form>
    </Dialog>
  );
}
