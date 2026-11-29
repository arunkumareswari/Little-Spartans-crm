import { UserPlus, UserRoundCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { SelectField } from '../../components/ui/SelectField';
import { authErrorMessage } from '../auth/errors';
import { ApiError } from '../../lib/api';
import { useParentLookup, type Relationship } from './api';
import { blankGuardian, kidFieldError, type EnrolForm, type SetField, type GuardianForm } from './enrolForm';
import { RELATIONSHIP_LABEL } from './format';

interface Props {
  form: EnrolForm;
  set: SetField;
  error: unknown;
}

/** Step 2: one or two parents. The phone comes first: if it belongs to a parent we already know, we link them instead of creating a second record. */
export function EnrolStepParents({ form, set, error }: Props) {
  const lookup = useParentLookup();
  // Functional update: the lookup finishes after the admin may have typed more, and must not wipe that.
  const update = (i: number, patch: Partial<GuardianForm>) => set('guardians', (list) => list.map((g, idx) => (idx === i ? { ...g, ...patch } : g)));

  const check = async (i: number) => {
    const g = form.guardians[i]!;
    if (g.phone.replace(/\D/g, '').length < 10) return;
    try {
      const result = await lookup.mutateAsync(g.phone);
      if (result.found) update(i, { existing: { fullName: result.fullName, kids: result.kids }, fullName: result.fullName, relationship: result.relationship, phoneProblem: null });
      else update(i, { existing: null, phoneProblem: null });
    } catch (e) {
      update(i, { existing: null, phoneProblem: e instanceof ApiError ? authErrorMessage(e) : 'Could not check this number' });
    }
  };

  return (
    <div className="space-y-6">
      {form.guardians.map((g, i) => (
        <fieldset key={i} className="space-y-4 rounded-2xl border border-slate-200 p-4">
          <legend className="px-1 font-semibold text-navy-900">{i === 0 ? 'Parent or guardian' : 'Second parent or guardian'}</legend>
          <Field
            label="Mobile number" name={`phone-${i}`} type="tel" inputMode="tel" autoComplete="off" required placeholder="98400 12345"
            hint="The parent signs in with an OTP sent to this number." value={g.phone}
            error={g.phoneProblem ?? kidFieldError(error, `guardians/${i}/phone`)}
            onChange={(e) => update(i, { phone: e.target.value, existing: null, phoneProblem: null })} onBlur={() => void check(i)}
          />
          {g.existing && (
            <p role="status" className="flex gap-2 rounded-xl bg-emerald-50 p-3 text-emerald-950">
              <UserRoundCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Existing parent: <strong>{g.existing.fullName}</strong>{g.existing.kids.length > 0 && <> (parent of {g.existing.kids.map((k) => `${k.firstName} ${k.code}`).join(', ')})</>}. This kid will be linked to them.</span>
            </p>
          )}
          <Field label="Full name" name={`name-${i}`} autoComplete="off" required disabled={g.existing !== null} value={g.fullName} error={kidFieldError(error, `guardians/${i}/fullName`)} onChange={(e) => update(i, { fullName: e.target.value })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Relationship" name={`rel-${i}`} disabled={g.existing !== null} value={g.relationship} onChange={(e) => update(i, { relationship: e.target.value as Relationship })}>
              {(Object.keys(RELATIONSHIP_LABEL) as Relationship[]).map((r) => <option key={r} value={r}>{RELATIONSHIP_LABEL[r]}</option>)}
            </SelectField>
            <Field label="Email (optional)" name={`email-${i}`} type="email" autoComplete="off" disabled={g.existing !== null} value={g.email} error={kidFieldError(error, `guardians/${i}/email`)} onChange={(e) => update(i, { email: e.target.value })} />
          </div>
          {form.guardians.length === 2 && (
            <label className="flex min-h-tap cursor-pointer items-center gap-3">
              <input type="radio" name="primary" className="h-5 w-5 accent-brand-600" checked={form.primaryIndex === i} onChange={() => set('primaryIndex', i)} />
              <span>Main contact (gets the messages and signs the consent)</span>
            </label>
          )}
        </fieldset>
      ))}
      {kidFieldError(error, 'guardians') && <p role="alert" className="text-sm font-medium text-red-700">{kidFieldError(error, 'guardians')}</p>}
      {form.guardians.length === 1 ? (
        <Button variant="secondary" onClick={() => set('guardians', [...form.guardians, blankGuardian()])}><UserPlus className="h-5 w-5" aria-hidden="true" /> Add second parent</Button>
      ) : (
        <Button variant="ghost" onClick={() => { set('guardians', [form.guardians[0]!]); set('primaryIndex', 0); }}>Remove second parent</Button>
      )}
    </div>
  );
}
