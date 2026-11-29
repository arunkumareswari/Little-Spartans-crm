import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field } from '../../components/ui/Field';
import { FormError } from '../auth/AuthLayout';
import { authErrorMessage } from '../auth/errors';

interface Props {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  pending: boolean;
  error: unknown;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

/** Confirmation with a mandatory reason; the reason is stored in the audit log (PLAT-03). */
export function ConfirmChangeDialog({ open, title, description, confirmLabel, danger, pending, error, onConfirm, onClose }: Props) {
  const [reason, setReason] = useState('');
  useEffect(() => {
    if (open) setReason('');
  }, [open]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    onConfirm(reason.trim());
  };

  return (
    <Dialog open={open} onClose={onClose} title={title} size="sm">
      <form className="space-y-4" onSubmit={onSubmit} noValidate>
        <p className="text-slate-700">{description}</p>
        <Field label="Reason" name="reason" autoComplete="off" hint="Saved in the audit log." value={reason} onChange={(e) => setReason(e.target.value)} />
        <FormError message={error ? authErrorMessage(error) : null} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant={danger ? 'danger' : 'primary'} loading={pending} disabled={reason.trim().length < 3}>{confirmLabel}</Button>
        </div>
      </form>
    </Dialog>
  );
}
