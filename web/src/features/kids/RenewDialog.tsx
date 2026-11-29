import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { addDays, todayIst } from '../../lib/dates';
import { FormError } from '../auth/AuthLayout';
import { authErrorMessage } from '../auth/errors';
import { useAddEnrolment, type EnrolmentView, type KidDetail } from './api';
import { blankEnrolForm, type EnrolForm, type SetField } from './enrolForm';
import { EnrolStepClass } from './EnrolStepClass';

interface Props {
  open: boolean;
  kid: KidDetail;
  /** The term being renewed, or null to add another program. */
  renewing: EnrolmentView | null;
  onClose: () => void;
}

/** Renew a term (default start: the day after it ends) or add another program for a kid we already know (K-28). */
export function RenewDialog({ open, kid, renewing, onClose }: Props) {
  const [form, setForm] = useState<EnrolForm>(blankEnrolForm);
  const [ready, setReady] = useState(false);
  const add = useAddEnrolment();

  useEffect(() => {
    if (!open) return;
    setForm({ ...blankEnrolForm(), dob: kid.dob, centerId: renewing?.center.id ?? '', batchId: renewing?.batch.id ?? '', startDate: renewing ? addDays(renewing.endDate, 1) : todayIst() });
    add.reset();
  }, [open, renewing?.id]);

  const set: SetField = (key, value) => setForm((f) => ({ ...f, [key]: typeof value === 'function' ? (value as (p: typeof f[typeof key]) => typeof f[typeof key])(f[key]) : value }));
  const submit = () =>
    add.mutate(
      {
        id: kid.id, batchId: form.batchId, startDate: form.startDate, ...(form.sessionsTotal ? { sessionsTotal: Number(form.sessionsTotal) } : {}),
        ...(renewing ? { renewalOfId: renewing.id, renewalVersion: renewing.version } : {}), ageBandOverrideReason: form.ageBandOverrideReason.trim() || null,
      },
      { onSuccess: onClose },
    );

  return (
    <Dialog open={open} onClose={onClose} title={renewing ? `Renew ${renewing.program.name}` : 'Add Another Program'}>
      <p className="mb-4 text-slate-700">{renewing ? `Term ${renewing.termNo + 1} starts the day after the current one ends. Change the date if the parent wants a break.` : 'Enrol this kid in another program or batch.'}</p>
      <EnrolStepClass form={form} set={set} error={add.error} onReady={setReady} />
      <div className="mt-4"><FormError message={add.isError ? authErrorMessage(add.error) : null} /></div>
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button loading={add.isPending} disabled={!ready} onClick={submit}>{renewing ? 'Renew Enrolment' : 'Enrol'}</Button>
      </div>
    </Dialog>
  );
}
