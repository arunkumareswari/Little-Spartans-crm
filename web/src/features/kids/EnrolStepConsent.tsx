import { Field } from '../../components/ui/Field';
import { formatDateMedium } from '../../lib/dates';
import { formatPhone, formatAge } from './format';
import { ageAt, type EnrolForm } from './enrolForm';
import { todayIst } from '../../lib/dates';

interface Props {
  form: EnrolForm;
  set: <K extends keyof EnrolForm>(key: K, value: EnrolForm[K]) => void;
}

function Check({ id, label, hint, checked, onChange, required }: { id: string; label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; required?: boolean }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer gap-3 rounded-xl border border-slate-300 p-3">
      <input id={id} type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-brand-600" checked={checked} required={required} onChange={(e) => onChange(e.target.checked)} />
      <span><span className="font-medium text-navy-900">{label}</span>{hint && <span className="block text-sm text-slate-600">{hint}</span>}</span>
    </label>
  );
}

/** Step 4: consent (DPDP Act 2023) and a last look. Photo/video and WhatsApp are optional and start unticked. */
export function EnrolStepConsent({ form, set }: Props) {
  const main = form.guardians[form.primaryIndex] ?? form.guardians[0]!;
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-xl bg-slate-50 p-4 text-sm">
        <dt className="text-slate-600">Kid</dt><dd className="font-medium text-navy-900">{form.firstName} {form.lastName} · {formatAge(ageAt(form.dob, todayIst()))}</dd>
        <dt className="text-slate-600">Parent</dt><dd className="font-medium text-navy-900">{main.fullName} · {formatPhone(`+91${main.phone.replace(/\D/g, '').slice(-10)}`)}</dd>
        <dt className="text-slate-600">Starts</dt><dd className="font-medium text-navy-900">{formatDateMedium(form.startDate)}</dd>
      </dl>
      <Check
        id="consent-data" required checked={form.dataProcessing} onChange={(v) => set('dataProcessing', v)}
        label="The parent has signed the consent form"
        hint="Needed to store the child’s details (Digital Personal Data Protection Act 2023). Enrolment cannot continue without it."
      />
      <Check id="consent-photo" checked={form.photoVideo} onChange={(v) => set('photoVideo', v)} label="Photos and videos of the child in class are allowed" hint="Optional. Leave unticked if the parent did not agree." />
      <Check id="consent-wa" checked={form.whatsapp} onChange={(v) => set('whatsapp', v)} label="Send class updates on WhatsApp" hint="Optional. Session changes, holidays and renewal reminders." />
      <Field label="Where is the signed form? (optional)" name="evidenceNote" autoComplete="off" placeholder="For example: KK Nagar desk, file 12" value={form.evidenceNote} onChange={(e) => set('evidenceNote', e.target.value)} />
      <Field label="Payment note (optional)" name="paymentNote" autoComplete="off" hint="Only a reminder, for example “UPI 12 Dec, ref 4581”. This is not accounts." value={form.paymentNote} onChange={(e) => set('paymentNote', e.target.value)} />
    </div>
  );
}
