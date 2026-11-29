import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { PasswordField } from '../../components/ui/PasswordField';
import { takeTokenFromHash, useResetPassword } from './api';
import { AuthLayout, FormError } from './AuthLayout';
import { authErrorMessage, fieldErrorFor } from './errors';

/** Landing page for password reset links: /reset-password#token=… */
export default function ResetPasswordPage() {
  const [token] = useState(() => takeTokenFromHash());
  const reset = useResetPassword();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const mismatch = confirm.length > 0 && confirm !== password ? 'The two passwords do not match' : undefined;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (token && !mismatch) reset.mutate({ token, password });
  };

  if (reset.isSuccess) {
    return (
      <AuthLayout title="Password changed" subtitle="You have been signed out everywhere for safety.">
        <Link to="/login" className="inline-flex min-h-tap w-full items-center justify-center rounded-xl bg-brand-600 px-4 font-semibold text-white hover:bg-brand-700">
          Sign In
        </Link>
      </AuthLayout>
    );
  }

  const linkProblem = !token || (reset.isError && ['INVALID_TOKEN'].includes((reset.error as { code?: string }).code ?? ''));
  if (linkProblem) {
    return (
      <AuthLayout title="This link has expired" subtitle="Reset links work once and last 30 minutes.">
        <Link to="/forgot-password" className="font-medium text-brand-600 underline-offset-2 hover:underline">Get a new reset link</Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Choose a new password">
      <form className="space-y-4" onSubmit={onSubmit} noValidate>
        <PasswordField
          label="New password"
          name="new-password"
          autoComplete="new-password"
          hint="Parents: at least 8 characters. Staff: at least 12. Avoid easy ones like 12345678."
          error={fieldErrorFor(reset.error, 'password')}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <PasswordField label="Confirm password" name="confirm-password" autoComplete="new-password" error={mismatch} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <FormError message={reset.isError && !fieldErrorFor(reset.error, 'password') ? authErrorMessage(reset.error) : null} />
        <Button type="submit" fullWidth loading={reset.isPending} disabled={!password || !confirm || !!mismatch}>
          Change Password
        </Button>
      </form>
    </AuthLayout>
  );
}
