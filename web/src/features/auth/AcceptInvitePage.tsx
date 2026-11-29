import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { PasswordField } from '../../components/ui/PasswordField';
import { Spinner } from '../../components/ui/Spinner';
import { takeTokenFromHash, useInviteAccept, useInviteInspect } from './api';
import { AuthLayout, FormError } from './AuthLayout';
import { authErrorMessage, fieldErrorFor } from './errors';

/** Landing page for staff invite links: /accept-invite#token=… */
export default function AcceptInvitePage() {
  // The token is removed from the address bar immediately so it never ends up in history or screenshots.
  const [token] = useState(() => takeTokenFromHash());
  const invite = useInviteInspect(token);
  const accept = useInviteAccept();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');

  const mismatch = confirm.length > 0 && confirm !== password ? 'The two passwords do not match' : undefined;
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (token && !mismatch) accept.mutate({ token, password });
  };

  if (accept.isSuccess) {
    return (
      <AuthLayout title="You're all set" subtitle="Your password is saved.">
        <Link to="/login" className="inline-flex min-h-tap w-full items-center justify-center rounded-xl bg-brand-600 px-4 font-semibold text-white hover:bg-brand-700">
          Go to Sign In
        </Link>
      </AuthLayout>
    );
  }

  if (!token || invite.isError) {
    return (
      <AuthLayout title="This link has expired" subtitle="Invite links work once and last 72 hours.">
        <p className="text-slate-700">Ask the academy admin to send you a new invite.</p>
        <Link to="/login" className="mt-4 inline-block font-medium text-brand-600 underline-offset-2 hover:underline">Back to Sign In</Link>
      </AuthLayout>
    );
  }

  if (invite.isLoading) return <AuthLayout title="Checking your invite…"><Spinner /></AuthLayout>;

  return (
    <AuthLayout title={`Welcome, ${invite.data?.fullName.split(' ')[0] ?? ''}`} subtitle="Choose a password to finish setting up your account.">
      <form className="space-y-4" onSubmit={onSubmit} noValidate>
        {invite.data?.email && <input type="email" name="username" autoComplete="username" value={invite.data.email} readOnly hidden />}
        <PasswordField
          label="New password"
          name="new-password"
          autoComplete="new-password"
          hint="Parents: at least 8 characters. Staff: at least 12. Avoid easy ones like 12345678. A few random words works well."
          error={fieldErrorFor(accept.error, 'password')}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <PasswordField label="Confirm password" name="confirm-password" autoComplete="new-password" error={mismatch} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <FormError message={accept.isError && !fieldErrorFor(accept.error, 'password') ? authErrorMessage(accept.error) : null} />
        <Button type="submit" fullWidth loading={accept.isPending} disabled={!password || !confirm || !!mismatch}>
          Save Password
        </Button>
      </form>
    </AuthLayout>
  );
}
