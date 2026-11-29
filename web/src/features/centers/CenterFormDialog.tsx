import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field, inputClass } from '../../components/ui/Field';
import { SelectField } from '../../components/ui/SelectField';
import { FormError } from '../auth/AuthLayout';
import { authErrorMessage, fieldErrorFor } from '../auth/errors';
import { useCreateCenter, useUpdateCenter, type Center, type CenterInput, type VenueType } from './api';

interface FormState {
  name: string;
  address: string;
  venueType: VenueType;
  spaceDetails: string;
  venueManagerName: string;
  venueManagerPhone: string;
}

const blank = (): FormState => ({ name: '', address: '', venueType: 'INDOOR', spaceDetails: '', venueManagerName: '', venueManagerPhone: '' });
const fromCenter = (c: Center): FormState => ({
  name: c.name, address: c.address, venueType: c.venueType, spaceDetails: c.spaceDetails ?? '', venueManagerName: c.venueManagerName ?? '', venueManagerPhone: c.venueManagerPhone ?? '',
});

/** Add a centre (branch), or edit one (CLS-01). Errors are shown next to the field that caused them. */
export function CenterFormDialog({ open, center, onClose }: { open: boolean; center: Center | null; onClose: () => void }) {
  const editing = center !== null;
  const [form, setForm] = useState<FormState>(blank);
  const create = useCreateCenter();
  const update = useUpdateCenter();
  const mutation = editing ? update : create;

  useEffect(() => {
    if (!open) return;
    setForm(center ? fromCenter(center) : blank());
    create.reset();
    update.reset();
  }, [open, center]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const err = (path: string) => fieldErrorFor(mutation.error, path);
  const fieldPaths = ['name', 'address', 'venueType', 'venueManagerName', 'venueManagerPhone', 'spaceDetails'];
  const general = mutation.isError && !fieldPaths.some((p) => err(p)) ? authErrorMessage(mutation.error) : null;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const blankToNull = (v: string) => (v.trim() ? v.trim() : null);
    const input: CenterInput = {
      name: form.name, address: form.address, venueType: form.venueType,
      spaceDetails: blankToNull(form.spaceDetails), venueManagerName: blankToNull(form.venueManagerName), venueManagerPhone: blankToNull(form.venueManagerPhone),
    };
    if (editing) update.mutate({ id: center.id, ...input }, { onSuccess: onClose });
    else create.mutate(input, { onSuccess: onClose });
  };

  return (
    <Dialog open={open} onClose={onClose} title={editing ? 'Edit Centre' : 'Add Centre'}>
      <form className="space-y-4" onSubmit={onSubmit} noValidate>
        <Field label="Centre name" name="name" autoComplete="off" required value={form.name} error={err('name')} onChange={(e) => set('name', e.target.value)} />
        <div>
          <label htmlFor="centre-address" className="mb-1 block font-medium text-navy-900">Address</label>
          <textarea id="centre-address" name="address" autoComplete="off" rows={3} required className={`${inputClass} py-2`} value={form.address} aria-invalid={!!err('address')} onChange={(e) => set('address', e.target.value)} />
          {err('address') && <p role="alert" className="mt-1 text-sm font-medium text-red-700">{err('address')}</p>}
        </div>
        <SelectField label="Venue type" name="venueType" value={form.venueType} onChange={(e) => set('venueType', e.target.value as VenueType)}>
          <option value="INDOOR">Indoor</option>
          <option value="OUTDOOR">Outdoor</option>
          <option value="MIXED">Indoor + outdoor</option>
        </SelectField>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Venue manager (optional)" name="venueManagerName" autoComplete="off" value={form.venueManagerName} error={err('venueManagerName')} onChange={(e) => set('venueManagerName', e.target.value)} />
          <Field label="Manager phone (optional)" name="venueManagerPhone" type="tel" inputMode="tel" autoComplete="off" value={form.venueManagerPhone} error={err('venueManagerPhone')} onChange={(e) => set('venueManagerPhone', e.target.value)} />
        </div>
        <FormError message={general} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={mutation.isPending}>{editing ? 'Save Changes' : 'Save Centre'}</Button>
        </div>
      </form>
    </Dialog>
  );
}
