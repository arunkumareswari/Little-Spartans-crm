import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { FormError } from '../auth/AuthLayout';
import { authErrorMessage } from '../auth/errors';
import { useEnrolKid } from './api';
import { blankEnrolForm, STEP_TITLES, stepOfError, toEnrolInput, type EnrolForm, type SetField, type Step } from './enrolForm';
import { EnrolStepClass } from './EnrolStepClass';
import { EnrolStepConsent } from './EnrolStepConsent';
import { EnrolStepKid } from './EnrolStepKid';
import { EnrolStepParents } from './EnrolStepParents';

/** Enrol New Kid in four steps. Nothing is saved until the last one (CUST-01, manual enrolment). */
export function EnrolKidDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form, setForm] = useState<EnrolForm>(blankEnrolForm);
  const [step, setStep] = useState<Step>(1);
  const [classReady, setClassReady] = useState(false);
  const enrol = useEnrolKid();
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    setForm(blankEnrolForm());
    setStep(1);
    enrol.reset();
  }, [open]);

  const set: SetField = (key, value) => setForm((f) => ({ ...f, [key]: typeof value === 'function' ? (value as (p: typeof f[typeof key]) => typeof f[typeof key])(f[key]) : value }));
  const stepOk: Record<Step, boolean> = {
    1: form.firstName.trim().length > 0 && form.dob !== '',
    2: form.guardians.every((g) => g.phone.trim().length >= 5 && g.fullName.trim().length > 0 && !g.phoneProblem),
    3: classReady,
    4: form.dataProcessing,
  };

  const submit = () =>
    enrol.mutate(toEnrolInput(form), {
      onSuccess: (kid) => {
        onClose();
        navigate(kid.id);
      },
      onError: (error) => {
        const target = stepOfError(error);
        if (target) setStep(target);
      },
    });

  const message = enrol.isError && !stepOfError(enrol.error) ? authErrorMessage(enrol.error) : null;

  return (
    <Dialog open={open} onClose={onClose} title="Enrol New Kid">
      <ol className="mb-5 flex gap-1" aria-label="Steps">
        {([1, 2, 3, 4] as Step[]).map((s) => (
          <li key={s} aria-current={s === step ? 'step' : undefined} className={`flex-1 rounded-lg px-1 py-1.5 text-center text-sm font-semibold ${s === step ? 'bg-navy-900 text-white' : s < step ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-600'}`}>
            {s}. {STEP_TITLES[s]}
          </li>
        ))}
      </ol>

      {step === 1 && <EnrolStepKid form={form} set={set} error={enrol.error} />}
      {step === 2 && <EnrolStepParents form={form} set={set} error={enrol.error} />}
      {step === 3 && <EnrolStepClass form={form} set={set} error={enrol.error} onReady={setClassReady} />}
      {step === 4 && <EnrolStepConsent form={form} set={set} />}

      <div className="mt-5"><FormError message={message} /></div>
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button variant="secondary" onClick={step === 1 ? onClose : () => setStep((step - 1) as Step)}>{step === 1 ? 'Cancel' : 'Back'}</Button>
        {step < 4 ? (
          <Button disabled={!stepOk[step]} onClick={() => setStep((step + 1) as Step)}>Next</Button>
        ) : (
          <Button loading={enrol.isPending} disabled={!stepOk[4]} onClick={submit}>Enrol Kid</Button>
        )}
      </div>
    </Dialog>
  );
}
