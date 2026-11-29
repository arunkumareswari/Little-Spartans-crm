import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field } from '../../components/ui/Field';
import { SelectField } from '../../components/ui/SelectField';
import { todayIst } from '../../lib/dates';
import { FormError } from '../auth/AuthLayout';
import { authErrorMessage, fieldErrorFor } from '../auth/errors';
import { useUpdateKid, type Gender, type KidDetail } from './api';

/** Edit the kid's own details. Changing the date of birth can put a running enrolment outside its age band, which then needs a reason (K-60). */
export function EditKidDialog({ open, kid, onClose }: { open: boolean; kid: KidDetail; onClose: () => void }) {
  const [form, setForm] = useState({ firstName: '', lastName: '', dob: '', gender: '' as Gender | '', specialNeeds: false, reason: '' });
  const update = useUpdateKid();
  useEffect(() => {
    if (!open) return;
    setForm({ firstName: kid.firstName, lastName: kid.lastName ?? '', dob: kid.dob, gender: kid.gender ?? '', specialNeeds: kid.specialNeeds, reason: '' });
    update.reset();
  }, [open, kid.id]);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const needsReason = update.error && 'code' in update.error && (update.error as { code: string }).code === 'OUTSIDE_AGE_BAND';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    update.mutate(
      { id: kid.id, firstName: form.firstName.trim(), lastName: form.lastName.trim() || null, dob: form.dob, gender: form.gender || null, specialNeeds: form.specialNeeds, ...(form.reason.trim() ? { ageBandOverrideReason: form.reason.trim() } : {}) },
      { onSuccess: onClose },
    );
  };

  return (
    <Dialog open={open} onClose={onClose} title="Edit Kid">
      <form className="space-y-4" onSubmit={submit} noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name" name="firstName" autoComplete="off" required value={form.firstName} error={fieldErrorFor(update.error, 'firstName')} onChange={(e) => set({ firstName: e.target.value })} />
          <Field label="Last name (optional)" name="lastName" autoComplete="off" value={form.lastName} onChange={(e) => set({ lastName: e.target.value })} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date of birth" name="dob" type="date" max={todayIst()} value={form.dob} error={fieldErrorFor(update.error, 'dob')} onChange={(e) => set({ dob: e.target.value })} />
          <SelectField label="Gender (optional)" name="gender" value={form.gender} onChange={(e) => set({ gender: e.target.value as Gender | '' })}>
            <option value="">Prefer not to say</option><option value="FEMALE">Girl</option><option value="MALE">Boy</option><option value="OTHER">Other</option>
          </SelectField>
        </div>
        <label className="flex min-h-tap cursor-pointer items-center gap-3 rounded-xl border border-slate-300 px-3">
          <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={form.specialNeeds} onChange={(e) => set({ specialNeeds: e.target.checked })} />
          <span>Has special needs the coach should know about</span>
        </label>
        {needsReason && <Field label="Why keep the current class?" name="reason" autoComplete="off" hint="Saved in the audit log." value={form.reason} onChange={(e) => set({ reason: e.target.value })} />}
        <FormError message={update.isError && !fieldErrorFor(update.error, 'firstName') && !fieldErrorFor(update.error, 'dob') ? authErrorMessage(update.error) : null} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={update.isPending} disabled={!form.firstName.trim() || !form.dob}>Save Changes</Button>
        </div>
      </form>
    </Dialog>
  );
}
