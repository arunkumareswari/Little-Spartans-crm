import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field } from '../../components/ui/Field';
import { SelectField } from '../../components/ui/SelectField';
import { defaultBatchName, formatDateMedium, todayIst } from '../../lib/dates';
import { FormError } from '../auth/AuthLayout';
import { authErrorMessage, fieldErrorFor } from '../auth/errors';
import { useCenters } from '../centers/api';
import { monthsToYears, useProgramsList } from '../programs/api';
import { useCreateBatch, useUpdateBatch, type Batch } from './api';
import { DayChips } from './DayChips';

interface FormState {
  programId: string;
  centerId: string;
  name: string;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  capacity: string;
  validFrom: string;
  validTo: string;
  reason: string;
}

const blank = (): FormState => ({
  programId: '', centerId: '', name: '', daysOfWeek: [], startTime: '16:00', endTime: '17:00', capacity: '12', validFrom: todayIst(), validTo: '', reason: '',
});

const fromBatch = (b: Batch): FormState => ({
  programId: b.programId, centerId: b.centerId, name: b.name, daysOfWeek: b.daysOfWeek, startTime: b.startTime, endTime: b.endTime,
  capacity: String(b.capacity), validFrom: b.validFrom, validTo: b.validTo ?? '', reason: '',
});

/** Add a batch, or edit one. Editing needs a reason (audited) and shows how many sessions changed. */
export function BatchFormDialog({ open, batch, onClose }: { open: boolean; batch: Batch | null; onClose: () => void }) {
  const editing = batch !== null;
  const [form, setForm] = useState<FormState>(blank);
  const create = useCreateBatch();
  const update = useUpdateBatch();
  const centers = useCenters({});
  const programs = useProgramsList();
  const mutation = editing ? update : create;

  useEffect(() => {
    if (!open) return;
    setForm(batch ? fromBatch(batch) : blank());
    create.reset();
    update.reset();
  }, [open, batch]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const err = (path: string) => fieldErrorFor(mutation.error, path);
  const program = programs.data?.items.find((p) => p.id === form.programId);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const shape = {
      daysOfWeek: form.daysOfWeek, startTime: form.startTime, endTime: form.endTime, capacity: Number(form.capacity),
      validFrom: form.validFrom, validTo: form.validTo || null,
    };
    // Send the name only when the admin changed it, so an auto-generated name can follow the new schedule.
    const renamed = editing && form.name.trim() !== batch.name && form.name.trim() !== '';
    if (editing) update.mutate({ id: batch.id, ...shape, ...(renamed ? { name: form.name.trim() } : {}), reason: form.reason.trim() });
    else create.mutate({ ...shape, programId: form.programId, centerId: form.centerId, ...(form.name.trim() ? { name: form.name.trim() } : {}) });
  };

  const done = create.data ?? update.data;
  const fieldPaths = ['programId', 'centerId', 'name', 'daysOfWeek', 'startTime', 'endTime', 'capacity', 'validFrom', 'validTo'];
  const general = mutation.isError && !fieldPaths.some((p) => err(p)) ? authErrorMessage(mutation.error) : null;
  const preview = program && form.daysOfWeek.length > 0 ? defaultBatchName(program.name, form.daysOfWeek, form.startTime) : 'Program · Days Time';

  return (
    <Dialog open={open} onClose={onClose} title={done ? 'Saved' : editing ? 'Edit Batch' : 'Add Batch'}>
      {done ? (
        <div className="space-y-4">
          <p role="status" className="rounded-xl bg-emerald-50 px-3 py-3 font-medium text-emerald-900">
            {create.data && `${create.data.generatedSessions} sessions were created for the next 8 weeks.`}
            {update.data && (update.data.addedSessions + update.data.removedSessions === 0
              ? 'Saved. No sessions needed to change.'
              : `Saved. ${update.data.addedSessions} sessions added, ${update.data.removedSessions} removed.`)}
          </p>
          <div className="flex justify-end"><Button onClick={onClose}>Done</Button></div>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          <SelectField label="Program" name="programId" value={form.programId} disabled={editing} error={err('programId')} onChange={(e) => set('programId', e.target.value)}
            hint={editing ? 'To use another program or centre, close this batch and add a new one.' : undefined}>
            <option value="">Choose a program</option>
            {programs.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name} ({monthsToYears(p.minAgeMonths)}–{monthsToYears(p.maxAgeMonths)} yrs)</option>)}
          </SelectField>
          <SelectField label="Centre" name="centerId" value={form.centerId} disabled={editing} error={err('centerId')} onChange={(e) => set('centerId', e.target.value)}>
            <option value="">Choose a centre</option>
            {centers.data?.items.filter((c) => c.status === 'ACTIVE' || c.id === form.centerId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
          <DayChips value={form.daysOfWeek} onChange={(d) => set('daysOfWeek', d)} error={err('daysOfWeek')} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts" name="startTime" type="time" value={form.startTime} error={err('startTime')} onChange={(e) => set('startTime', e.target.value)} />
            <Field label="Ends" name="endTime" type="time" value={form.endTime} error={err('endTime')} onChange={(e) => set('endTime', e.target.value)} />
          </div>
          <Field label="Capacity" name="capacity" type="number" inputMode="numeric" min={1} max={40} value={form.capacity} error={err('capacity')} onChange={(e) => set('capacity', e.target.value)} hint="Kids per session, up to 40." />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Runs from" name="validFrom" type="date" value={form.validFrom} error={err('validFrom')} onChange={(e) => set('validFrom', e.target.value)} />
            <Field label="Runs until (optional)" name="validTo" type="date" value={form.validTo} error={err('validTo')} onChange={(e) => set('validTo', e.target.value)} />
          </div>
          <Field label="Name (optional)" name="name" autoComplete="off" placeholder={preview} value={form.name} error={err('name')} onChange={(e) => set('name', e.target.value)} />
          {editing && (
            <Field label="Reason for the change" name="reason" autoComplete="off" hint={`Saved in the audit log. Today's session is never changed. Starts ${formatDateMedium(todayIst())}.`}
              value={form.reason} onChange={(e) => set('reason', e.target.value)} />
          )}
          <FormError message={general} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={mutation.isPending} disabled={!form.programId || !form.centerId || form.daysOfWeek.length === 0 || (editing && form.reason.trim().length < 3)}>
              {editing ? 'Save Changes' : 'Create Batch'}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
