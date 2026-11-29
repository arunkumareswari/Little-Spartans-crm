import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { useForgotPassword } from './api';
import { AuthLayout, FormError } from './AuthLayout';
import { authErrorMessage } from './errors';

export default function ForgotPasswordPage() {
  const forgot = useForgotPassword();
  const [email, setEmail] = useState('');
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    forgot.mutate(email);
  };

  return (
    <AuthLayout title="Forgot password?" subtitle="Enter your email and we will send you a reset link.">
      {forgot.isSuccess ? (
        <div className="space-y-4">
          <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 font-medium text-emerald-900">{forgot.data.message}</p>
          <p className="text-slate-700">The link works for 30 minutes. Check your spam folder if you do not see it.</p>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          <Field label="Email" name="email" type="email" inputMode="email" autoComplete="username" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} />
          <FormError message={forgot.isError ? authErrorMessage(forgot.error) : null} />
          <Button type="submit" fullWidth loading={forgot.isPending} disabled={!email}>
            Send Reset Link
          </Button>
        </form>
      )}
      <Link to="/login" className="mt-4 inline-block font-medium text-brand-600 underline-offset-2 hover:underline">Back to Sign In</Link>
    </AuthLayout>
  );
}
