import { X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { ApiError } from '../../lib/api';
import { useCreateCenter, type CenterInput, type VenueType } from './api';

const EMPTY: CenterInput = { name: '', address: '', venueType: 'INDOOR', venueManagerName: '', venueManagerPhone: '', spaceDetails: '' };

function fieldError(error: unknown, field: string): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  return error.fieldErrors.find((f) => f.path?.replace(/^\//, '') === field)?.message;
}

const inputClass = 'min-h-tap w-full rounded-xl border border-slate-300 px-3 text-base focus-visible:border-brand-600';

/** Add-centre form (CLS-01). Errors are shown next to the field that caused them. */
export function CenterFormDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form, setForm] = useState<CenterInput>(EMPTY);
  const create = useCreateCenter();
  const firstFieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setForm(EMPTY);
    create.reset();
    firstFieldRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  const set = <K extends keyof CenterInput>(key: K, value: CenterInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const blankToNull = (v?: string | null) => (v && v.trim() ? v.trim() : null);
    create.mutate(
      { ...form, spaceDetails: blankToNull(form.spaceDetails), venueManagerName: blankToNull(form.venueManagerName), venueManagerPhone: blankToNull(form.venueManagerPhone) },
      { onSuccess: onClose },
    );
  };
  const err = (field: string) => fieldError(create.error, field);
  const generalError = create.isError && !(create.error instanceof ApiError && create.error.fieldErrors.length) ? create.error.message : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="center-form-title">
      <div className="absolute inset-0 bg-navy-900/50" onClick={onClose} aria-hidden="true" />
      <form onSubmit={onSubmit} noValidate className="relative max-h-[90vh] w-full overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-6 sm:max-w-lg sm:rounded-3xl">
        <div className="mb-4 flex items-start justify-between">
          <h2 id="center-form-title" className="text-xl font-bold">Add Centre</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-2 flex h-11 w-11 items-center justify-center rounded-xl hover:bg-slate-100">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4">
          <Field id="c-name" label="Centre name" error={err('name')}>
            <input ref={firstFieldRef} id="c-name" name="name" autoComplete="off" className={inputClass} value={form.name} onChange={(e) => set('name', e.target.value)} required aria-invalid={!!err('name')} />
          </Field>
          <Field id="c-address" label="Address" error={err('address')}>
            <textarea id="c-address" name="address" autoComplete="off" rows={3} className={`${inputClass} py-2`} value={form.address} onChange={(e) => set('address', e.target.value)} required aria-invalid={!!err('address')} />
          </Field>
          <Field id="c-venue" label="Venue type">
            <select id="c-venue" name="venueType" className={`${inputClass} bg-white text-navy-900`} value={form.venueType} onChange={(e) => set('venueType', e.target.value as VenueType)}>
              <option value="INDOOR">Indoor</option>
              <option value="OUTDOOR">Outdoor</option>
              <option value="MIXED">Indoor + outdoor</option>
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="c-mgr" label="Venue manager (optional)" error={err('venueManagerName')}>
              <input id="c-mgr" name="venueManagerName" autoComplete="off" className={inputClass} value={form.venueManagerName ?? ''} onChange={(e) => set('venueManagerName', e.target.value)} />
            </Field>
            <Field id="c-phone" label="Manager phone (optional)" error={err('venueManagerPhone')}>
              <input id="c-phone" name="venueManagerPhone" autoComplete="off" type="tel" inputMode="tel" className={inputClass} value={form.venueManagerPhone ?? ''} onChange={(e) => set('venueManagerPhone', e.target.value)} aria-invalid={!!err('venueManagerPhone')} />
            </Field>
          </div>
        </div>

        {generalError && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-800">{generalError}</p>}

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={create.isPending}>Save Centre</Button>
        </div>
      </form>
    </div>
  );
}

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium text-navy-900">{label}</label>
      {children}
      {error && <p className="mt-1 text-sm text-red-700">{error}</p>}
    </div>
  );
}
