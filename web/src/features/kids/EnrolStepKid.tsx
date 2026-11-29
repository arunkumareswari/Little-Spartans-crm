import { Field } from '../../components/ui/Field';
import { SelectField } from '../../components/ui/SelectField';
import { todayIst } from '../../lib/dates';
import type { Gender } from './api';
import { kidFieldError, type EnrolForm } from './enrolForm';

interface Props {
  form: EnrolForm;
  set: <K extends keyof EnrolForm>(key: K, value: EnrolForm[K]) => void;
  error: unknown;
}

/** Step 1: the kid. Only what is needed: name, date of birth, and whether the coach needs to know about special needs. */
export function EnrolStepKid({ form, set, error }: Props) {
  const err = (p: string) => kidFieldError(error, `child/${p}`);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" name="firstName" autoComplete="off" required value={form.firstName} error={err('firstName')} onChange={(e) => set('firstName', e.target.value)} />
        <Field label="Last name (optional)" name="lastName" autoComplete="off" value={form.lastName} error={err('lastName')} onChange={(e) => set('lastName', e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date of birth" name="dob" type="date" max={todayIst()} required value={form.dob} error={err('dob')} onChange={(e) => set('dob', e.target.value)} />
        <SelectField label="Gender (optional)" name="gender" value={form.gender} onChange={(e) => set('gender', e.target.value as Gender | '')}>
          <option value="">Prefer not to say</option>
          <option value="FEMALE">Girl</option>
          <option value="MALE">Boy</option>
          <option value="OTHER">Other</option>
        </SelectField>
      </div>
      <label className="flex min-h-tap cursor-pointer items-center gap-3 rounded-xl border border-slate-300 px-3">
        <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={form.specialNeeds} onChange={(e) => set('specialNeeds', e.target.checked)} />
        <span>Has special needs the coach should know about</span>
      </label>
      {form.specialNeeds && (
        <div className="space-y-4 rounded-xl bg-violet-50 p-3">
          <p className="text-sm text-violet-950">Notes are encrypted and only admins can read them. Every time someone opens them it is logged.</p>
          <div>
            <label htmlFor="sn-notes" className="mb-1 block font-medium text-navy-900">Special needs notes (optional)</label>
            <textarea id="sn-notes" rows={2} maxLength={2000} value={form.specialNeedsNotes} onChange={(e) => set('specialNeedsNotes', e.target.value)} className="w-full rounded-xl border border-slate-300 bg-white p-3 text-base" />
          </div>
          <div>
            <label htmlFor="med-notes" className="mb-1 block font-medium text-navy-900">Medical notes (optional)</label>
            <textarea id="med-notes" rows={2} maxLength={2000} value={form.medicalNotes} onChange={(e) => set('medicalNotes', e.target.value)} className="w-full rounded-xl border border-slate-300 bg-white p-3 text-base" />
          </div>
        </div>
      )}
    </div>
  );
}
