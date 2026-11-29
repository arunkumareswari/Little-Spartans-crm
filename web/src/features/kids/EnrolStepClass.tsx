import { AlertTriangle, CalendarCheck } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { Field } from '../../components/ui/Field';
import { SelectField } from '../../components/ui/SelectField';
import { Spinner } from '../../components/ui/Spinner';
import { addDays, daysLabel, formatClockRange, formatDateMedium, todayIst } from '../../lib/dates';
import { useBatches } from '../batches/api';
import { useCenters } from '../centers/api';
import { monthsToYears } from '../programs/api';
import { usePreviewEnrolment } from './api';
import { ageAt, kidFieldError, type EnrolForm } from './enrolForm';
import { formatAge } from './format';

interface Props {
  form: EnrolForm;
  set: <K extends keyof EnrolForm>(key: K, value: EnrolForm[K]) => void;
  error: unknown;
  /** Reports whether this step may continue (no blocking problem, reason given when outside the age band). */
  onReady: (ready: boolean) => void;
}

/** Step 3: branch, batch and start date, with a live preview so nothing surprises the admin after saving. */
export function EnrolStepClass({ form, set, error, onReady }: Props) {
  const centers = useCenters({});
  const batches = useBatches({ centerId: form.centerId || undefined, status: 'ACTIVE' });
  const preview = usePreviewEnrolment();
  const batchList = useMemo(() => (form.centerId ? (batches.data?.items ?? []) : []), [form.centerId, batches.data]);
  const sessions = form.sessionsTotal ? Number(form.sessionsTotal) : undefined;

  useEffect(() => {
    if (!form.batchId || !form.startDate || !form.dob) return;
    preview.mutate({ batchId: form.batchId, startDate: form.startDate, dob: form.dob, ...(sessions ? { sessionsTotal: sessions } : {}) });
  }, [form.batchId, form.startDate, form.dob, sessions]);

  const plan = preview.data;
  const blocking = plan?.problems.filter((p) => p.code !== 'OUTSIDE_AGE_BAND') ?? [];
  const needsReason = plan?.outsideAgeBand === true;
  useEffect(() => {
    onReady(Boolean(plan) && blocking.length === 0 && (!needsReason || form.ageBandOverrideReason.trim().length >= 3));
  }, [plan, blocking.length, needsReason, form.ageBandOverrideReason]);

  const err = (p: string) => kidFieldError(error, `enrolment/${p}`);
  const byProgram = new Map<string, typeof batchList>();
  for (const b of batchList) byProgram.set(b.program.name, [...(byProgram.get(b.program.name) ?? []), b]);

  return (
    <div className="space-y-4">
      <SelectField label="Branch" name="centerId" value={form.centerId} onChange={(e) => { set('centerId', e.target.value); set('batchId', ''); }}>
        <option value="">Choose a branch</option>
        {centers.data?.items.filter((c) => c.status === 'ACTIVE').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </SelectField>
      <SelectField label="Batch" name="batchId" disabled={!form.centerId} value={form.batchId} error={err('batchId')} onChange={(e) => set('batchId', e.target.value)}>
        <option value="">{form.centerId ? 'Choose a batch' : 'Choose a branch first'}</option>
        {[...byProgram].map(([program, list]) => (
          <optgroup key={program} label={`${program} (${monthsToYears(list[0]!.program.minAgeMonths)}–${monthsToYears(list[0]!.program.maxAgeMonths)} yrs)`}>
            {list.map((b) => {
              const outside = form.dob && (ageAt(form.dob, form.startDate) < b.program.minAgeMonths || ageAt(form.dob, form.startDate) >= b.program.maxAgeMonths);
              return <option key={b.id} value={b.id}>{b.name} · {daysLabel(b.daysOfWeek)} {formatClockRange(b.startTime, b.endTime)}{outside ? ' (outside age band)' : ''}</option>;
            })}
          </optgroup>
        ))}
      </SelectField>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Start date" name="startDate" type="date" min={addDays(todayIst(), -30)} max={addDays(todayIst(), 90)} value={form.startDate} error={err('startDate')} onChange={(e) => set('startDate', e.target.value)} />
        <Field label="Number of sessions" name="sessionsTotal" type="number" inputMode="numeric" min={1} max={200} placeholder="Program default" error={err('sessionsTotal')} value={form.sessionsTotal} onChange={(e) => set('sessionsTotal', e.target.value)} />
      </div>

      {preview.isPending && <Spinner />}
      {plan && (
        <div role="status" className="space-y-2 rounded-xl bg-slate-50 p-4">
          {plan.firstSessionDate && plan.endDate && (
            <p className="flex gap-2 text-navy-900"><CalendarCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" aria-hidden="true" />
              <span>First session <strong>{formatDateMedium(plan.firstSessionDate)}</strong>, last session <strong>{formatDateMedium(plan.endDate)}</strong> ({plan.sessionsTotal} sessions). Kid is {formatAge(plan.ageMonths)}. {plan.seatsLeft !== null && <>Seats left: <strong>{plan.seatsLeft}</strong>.</>}</span>
            </p>
          )}
          {plan.problems.map((p) => (
            <p key={p.code} className="flex gap-2 text-amber-950"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" /> {p.message}</p>
          ))}
        </div>
      )}
      {needsReason && (
        <Field label="Why enrol outside the age band?" name="ageBandOverrideReason" autoComplete="off" hint="Saved in the audit log and shown as a flag on the kid." error={err('ageBandOverrideReason')} value={form.ageBandOverrideReason} onChange={(e) => set('ageBandOverrideReason', e.target.value)} />
      )}
    </div>
  );
}
