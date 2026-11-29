import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field } from '../../components/ui/Field';
import { SelectField } from '../../components/ui/SelectField';
import { addDays, formatDateShort, todayIst } from '../../lib/dates';
import { FormError } from '../auth/AuthLayout';
import { authErrorMessage, fieldErrorFor } from '../auth/errors';
import { useBatches } from '../batches/api';
import { useCenters } from '../centers/api';
import { REASON_LABEL, useDeclareHoliday, useHolidayImpact, type HolidayInput, type HolidayReason, type HolidayScope } from './api';

const SCOPES: { value: HolidayScope; label: string }[] = [
  { value: 'GLOBAL', label: 'All centres' },
  { value: 'CENTER', label: 'One centre' },
  { value: 'BATCH', label: 'One batch' },
];

interface FormState {
  scope: HolidayScope;
  centerId: string;
  batchId: string;
  dateFrom: string;
  dateTo: string;
  reason: HolidayReason;
  note: string;
}

const blank = (): FormState => ({ scope: 'GLOBAL', centerId: '', batchId: '', dateFrom: addDays(todayIst(), 1), dateTo: addDays(todayIst(), 1), reason: 'PUBLIC', note: '' });

/** Declare a holiday in two steps: see how many sessions it affects, then confirm. Nothing is saved before step 2. */
export function DeclareHolidayDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form, setForm] = useState<FormState>(blank);
  const [step, setStep] = useState<'form' | 'review'>('form');
  const impact = useHolidayImpact();
  const declare = useDeclareHoliday();
  const centers = useCenters({});
  const batches = useBatches({});

  useEffect(() => {
    if (!open) return;
    setForm(blank());
    setStep('form');
    impact.reset();
    declare.reset();
  }, [open]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const input = (): HolidayInput => ({
    scope: form.scope,
    centerId: form.scope === 'CENTER' ? form.centerId : null,
    batchId: form.scope === 'BATCH' ? form.batchId : null,
    dateFrom: form.dateFrom,
    dateTo: form.dateTo,
    reason: form.reason,
    note: form.note.trim() || null,
  });
  const err = (path: string) => fieldErrorFor(impact.error, path);
  const targetMissing = (form.scope === 'CENTER' && !form.centerId) || (form.scope === 'BATCH' && !form.batchId);

  const check = (e: FormEvent) => {
    e.preventDefault();
    impact.mutate(input(), { onSuccess: () => setStep('review') });
  };

  const result = impact.data;
  const range = form.dateFrom === form.dateTo ? formatDateShort(form.dateFrom) : `${formatDateShort(form.dateFrom)} to ${formatDateShort(form.dateTo)}`;
  const fieldPaths = ['scope', 'centerId', 'batchId', 'dateFrom', 'dateTo', 'note'];

  return (
    <Dialog open={open} onClose={onClose} title={step === 'review' ? 'Confirm Holiday' : 'Declare Holiday'}>
      {step === 'form' ? (
        <form className="space-y-4" onSubmit={check} noValidate>
          <fieldset>
            <legend className="mb-1 font-medium text-navy-900">Applies to</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {SCOPES.map((s) => (
                <label key={s.value} className={`flex min-h-tap cursor-pointer items-center gap-2 rounded-xl border px-3 ${form.scope === s.value ? 'border-brand-600 bg-brand-50' : 'border-slate-300'}`}>
                  <input type="radio" name="scope" value={s.value} checked={form.scope === s.value} onChange={() => set('scope', s.value)} className="h-4 w-4 accent-brand-600" />
                  {s.label}
                </label>
              ))}
            </div>
          </fieldset>
          {form.scope === 'CENTER' && (
            <SelectField label="Centre" name="centerId" value={form.centerId} error={err('centerId')} onChange={(e) => set('centerId', e.target.value)}>
              <option value="">Choose a centre</option>
              {centers.data?.items.filter((c) => c.status === 'ACTIVE').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </SelectField>
          )}
          {form.scope === 'BATCH' && (
            <SelectField label="Batch" name="batchId" value={form.batchId} error={err('batchId')} onChange={(e) => set('batchId', e.target.value)}>
              <option value="">Choose a batch</option>
              {batches.data?.items.map((b) => <option key={b.id} value={b.id}>{b.center.name} · {b.name}</option>)}
            </SelectField>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="From" name="dateFrom" type="date" min={todayIst()} value={form.dateFrom} error={err('dateFrom')} onChange={(e) => set('dateFrom', e.target.value)} />
            <Field label="To" name="dateTo" type="date" min={form.dateFrom} value={form.dateTo} error={err('dateTo')} onChange={(e) => set('dateTo', e.target.value)} />
          </div>
          <SelectField label="Reason" name="reason" value={form.reason} onChange={(e) => set('reason', e.target.value as HolidayReason)}>
            {(Object.keys(REASON_LABEL) as HolidayReason[]).map((r) => <option key={r} value={r}>{REASON_LABEL[r]}</option>)}
          </SelectField>
          <Field label="Note (optional)" name="note" autoComplete="off" maxLength={200} placeholder="For example: Pongal" error={err('note')} value={form.note} onChange={(e) => set('note', e.target.value)} />
          <FormError message={impact.isError && !fieldPaths.some((p) => err(p)) ? authErrorMessage(impact.error) : null} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={impact.isPending} disabled={targetMissing || !form.dateFrom || !form.dateTo}>Check Impact</Button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <p className="text-slate-800"><strong>{REASON_LABEL[form.reason]}</strong> · {range}</p>
          <div role="status" className="rounded-xl bg-amber-50 px-4 py-3 text-amber-950">
            {result && result.affectedSessions > 0 ? (
              <>
                <p className="font-semibold">{result.affectedSessions} {result.affectedSessions === 1 ? 'session' : 'sessions'} at {result.byCenter.length} {result.byCenter.length === 1 ? 'centre' : 'centres'} will be marked as holiday.</p>
                <ul className="mt-1 list-disc pl-5 text-sm">{result.byCenter.map((c) => <li key={c.centerId}>{c.centerName}: {c.count}</li>)}</ul>
              </>
            ) : (
              <p className="font-semibold">No existing sessions are affected. Sessions created later for these dates will be marked as holiday too.</p>
            )}
          </div>
          <FormError message={declare.isError ? authErrorMessage(declare.error) : null} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setStep('form')}>Back</Button>
            <Button loading={declare.isPending} onClick={() => declare.mutate(input(), { onSuccess: onClose })}>Declare Holiday</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
