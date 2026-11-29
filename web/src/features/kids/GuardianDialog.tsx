import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field } from '../../components/ui/Field';
import { SelectField } from '../../components/ui/SelectField';
import { FormError } from '../auth/AuthLayout';
import { authErrorMessage } from '../auth/errors';
import { useAddGuardian, useUpdateGuardian, type Guardian, type Relationship } from './api';
import { kidFieldError } from './enrolForm';
import { formatPhone, RELATIONSHIP_LABEL } from './format';

interface Props {
  open: boolean;
  kidId: string;
  /** null = add a second parent. */
  guardian: Guardian | null;
  onClose: () => void;
}

/** Add a second parent, or edit one. A new phone number changes how that parent signs in, so it needs a reason (K-08). */
export function GuardianDialog({ open, kidId, guardian, onClose }: Props) {
  const editing = guardian !== null;
  const [form, setForm] = useState({ phone: '', fullName: '', email: '', relationship: 'MOTHER' as Relationship, reason: '' });
  const add = useAddGuardian();
  const update = useUpdateGuardian();
  const mutation = editing ? update : add;

  useEffect(() => {
    if (!open) return;
    setForm({ phone: guardian ? formatPhone(guardian.phoneE164) : '', fullName: guardian?.fullName ?? '', email: guardian?.email ?? '', relationship: guardian?.relationship ?? 'MOTHER', reason: '' });
    add.reset();
    update.reset();
  }, [open, guardian?.id]);

  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const digits = (v: string) => v.replace(/\D/g, '').slice(-10);
  const phoneChanged = editing && digits(form.phone) !== digits(guardian.phoneE164);
  const err = (p: string) => kidFieldError(mutation.error, p) ?? kidFieldError(mutation.error, `guardians/0/${p}`);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const email = form.email.trim() || null;
    if (guardian) {
      update.mutate(
        { id: kidId, parentId: guardian.id, fullName: form.fullName.trim(), email, relationship: form.relationship, ...(phoneChanged ? { phone: { value: form.phone.trim(), confirm: true as const, reason: form.reason.trim() } } : {}) },
        { onSuccess: onClose },
      );
    } else {
      add.mutate({ id: kidId, phone: form.phone.trim(), fullName: form.fullName.trim(), relationship: form.relationship, email }, { onSuccess: onClose });
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={editing ? 'Edit Parent' : 'Add Second Parent'}>
      <form className="space-y-4" onSubmit={submit} noValidate>
        <Field label="Mobile number" name="phone" type="tel" inputMode="tel" autoComplete="off" required value={form.phone} error={err('phone')} hint="The parent signs in with an OTP sent here." onChange={(e) => set({ phone: e.target.value })} />
        {phoneChanged && <Field label="Why is the number changing?" name="reason" autoComplete="off" hint="Saved in the audit log. The parent is signed out everywhere." value={form.reason} onChange={(e) => set({ reason: e.target.value })} />}
        <Field label="Full name" name="fullName" autoComplete="off" required value={form.fullName} error={err('fullName')} onChange={(e) => set({ fullName: e.target.value })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Relationship" name="relationship" value={form.relationship} onChange={(e) => set({ relationship: e.target.value as Relationship })}>
            {(Object.keys(RELATIONSHIP_LABEL) as Relationship[]).map((r) => <option key={r} value={r}>{RELATIONSHIP_LABEL[r]}</option>)}
          </SelectField>
          <Field label="Email (optional)" name="email" type="email" autoComplete="off" value={form.email} error={err('email')} onChange={(e) => set({ email: e.target.value })} />
        </div>
        <FormError message={mutation.isError && !['phone', 'fullName', 'email'].some(err) ? authErrorMessage(mutation.error) : null} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={mutation.isPending} disabled={!form.fullName.trim() || !form.phone.trim() || (phoneChanged && form.reason.trim().length < 3)}>{editing ? 'Save Changes' : 'Add Parent'}</Button>
        </div>
      </form>
    </Dialog>
  );
}
