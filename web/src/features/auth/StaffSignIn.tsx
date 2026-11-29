import { ArrowRight, Lock, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { useLogin, useMfaVerify, type CurrentUser } from './api';
import { FormError } from './AuthLayout';
import { IconInput } from './IconInput';
import { authErrorMessage } from './errors';

/** A mobile number, not an email: 10+ digits and no @. */
export const looksLikeMobile = (value: string): boolean => !value.includes('@') && value.replace(/\D/g, '').length >= 10;

/**
 * One form for everyone: email + password (admins and super coaches then enter an authenticator code).
 * A mobile number sends the person to the WhatsApp code instead.
 */
export function StaffSignIn({ onSignedIn, onUseCode }: { onSignedIn: (user: CurrentUser) => void; onUseCode: (phone: string) => void }) {
  const login = useLogin();
  const verify = useMfaVerify();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);

  const submitPassword = (e: FormEvent) => {
    e.preventDefault();
    if (looksLikeMobile(email)) return onUseCode(email); // mobile numbers sign in with a code
    login.mutate(
      { email, password },
      {
        onSuccess: (response) => {
          if (response.status === 'MFA_REQUIRED') setNeedsCode(true);
          else onSignedIn(response.user);
        },
      },
    );
  };

  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    verify.mutate(code, { onSuccess: ({ user }) => onSignedIn(user) });
  };

  if (needsCode) {
    return (
      <form className="space-y-4" onSubmit={submitCode} noValidate>
        <p className="text-slate-700">Open your authenticator app and enter the 6-digit code for Little Spartans.</p>
        <Field
          label="Authenticator code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          spellCheck={false}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          focusOnMountDesktop
        />
        <FormError message={verify.isError ? authErrorMessage(verify.error) : null} />
        <Button type="submit" fullWidth loading={verify.isPending}>
          Verify and Sign In
        </Button>
        <Button variant="ghost" fullWidth onClick={() => { setNeedsCode(false); setCode(''); verify.reset(); }}>
          Back
        </Button>
      </form>
    );
  }

  return (
    <form className="space-y-3" onSubmit={submitPassword} noValidate>
      <IconInput label="Email or mobile number" icon={Mail} name="email" inputMode="email" autoComplete="username" spellCheck={false} autoCapitalize="none" placeholder="Enter your email or mobile number" value={email} onChange={(e) => setEmail(e.target.value)} />
      <IconInput label="Password" icon={Lock} secret name="password" autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <div className="flex justify-end">
        <Link to="/forgot-password" className="flex min-h-tap items-center py-1 text-sm font-bold text-brand-600 underline-offset-2 hover:underline">Forgot password?</Link>
      </div>
      <FormError message={login.isError ? authErrorMessage(login.error) : null} />
      <Button type="submit" fullWidth loading={login.isPending} className="!bg-brand-500 text-lg font-bold hover:!bg-brand-600 disabled:!bg-brand-500/60">
        Sign In <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Button>
      <p className="text-center text-sm text-slate-700">
        No password yet?{' '}
        <button type="button" onClick={() => onUseCode(looksLikeMobile(email) ? email : '')} className="min-h-tap font-semibold text-brand-600 underline-offset-2 hover:underline">Get a WhatsApp code</button>
      </p>
    </form>
  );
}
