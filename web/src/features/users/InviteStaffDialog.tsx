import { Check, Copy } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Field } from '../../components/ui/Field';
import { FormError } from '../auth/AuthLayout';
import { authErrorMessage, fieldErrorFor } from '../auth/errors';
import { ROLE_LABEL, useInviteStaff, type StaffRole } from './api';

const ROLES: StaffRole[] = ['COACH', 'SUPER_COACH', 'ADMIN'];

/** Invite a staff member. The link is shown once so the admin can also share it by hand. */
export function InviteStaffDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const invite = useInviteStaff();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '' });
  const [role, setRole] = useState<StaffRole>('COACH');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({ fullName: '', email: '', phone: '' });
      setRole('COACH');
      setCopied(false);
      invite.reset();
    }
  }, [open]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    invite.mutate({ fullName: form.fullName, email: form.email, phone: form.phone.trim() || null, roles: [role] });
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      /* the link is visible and can be selected by hand */
    }
  };

  const result = invite.data;
  return (
    <Dialog open={open} onClose={onClose} title={result ? 'Invite sent' : 'Invite Staff'}>
      {result ? (
        <div className="space-y-4">
          <p className="text-slate-700">
            An email with a setup link was prepared for <strong>{result.user.email}</strong>. You can also share this link yourself. It works once and lasts 72 hours.
          </p>
          <div className="rounded-xl bg-slate-50 p-3">
            <code className="block break-all text-sm text-navy-900">{result.inviteUrl}</code>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onClose}>Done</Button>
            <Button onClick={() => void copy(result.inviteUrl)}>
              {copied ? <Check className="h-5 w-5" aria-hidden="true" /> : <Copy className="h-5 w-5" aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy Link'}
            </Button>
          </div>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          <Field label="Full name" name="fullName" autoComplete="off" required value={form.fullName} error={fieldErrorFor(invite.error, 'fullName')} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          <Field label="Email" name="email" type="email" inputMode="email" autoComplete="off" spellCheck={false} required value={form.email} error={fieldErrorFor(invite.error, 'email')} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Field label="Mobile (optional)" name="phone" type="tel" inputMode="tel" autoComplete="off" placeholder="98765 43210" value={form.phone} error={fieldErrorFor(invite.error, 'phone')} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <fieldset>
            <legend className="mb-1 font-medium text-navy-900">Role</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {ROLES.map((r) => (
                <label key={r} className={`flex min-h-tap cursor-pointer items-center gap-2 rounded-xl border px-3 ${role === r ? 'border-brand-600 bg-brand-50' : 'border-slate-300'}`}>
                  <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="h-4 w-4 accent-brand-600" />
                  {ROLE_LABEL[r]}
                </label>
              ))}
            </div>
          </fieldset>
          <FormError message={invite.isError && !fieldErrorFor(invite.error, 'email') && !fieldErrorFor(invite.error, 'fullName') && !fieldErrorFor(invite.error, 'phone') ? authErrorMessage(invite.error) : null} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={invite.isPending} disabled={!form.fullName || !form.email}>Send Invite</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
