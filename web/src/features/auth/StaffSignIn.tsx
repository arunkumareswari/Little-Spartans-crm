import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { PasswordField } from '../../components/ui/PasswordField';
import { useLogin, useMfaVerify, type CurrentUser } from './api';
import { FormError } from './AuthLayout';
import { authErrorMessage } from './errors';

/** Email + password; admins and super coaches then enter a 6-digit authenticator code. */
export function StaffSignIn({ onSignedIn }: { onSignedIn: (user: CurrentUser) => void }) {
  const login = useLogin();
  const verify = useMfaVerify();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);

  const submitPassword = (e: FormEvent) => {
    e.preventDefault();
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
    <form className="space-y-4" onSubmit={submitPassword} noValidate>
      <Field label="Email" name="email" type="email" inputMode="email" autoComplete="username" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} />
      <PasswordField label="Password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      <FormError message={login.isError ? authErrorMessage(login.error) : null} />
      <Button type="submit" fullWidth loading={login.isPending}>
        Sign In
      </Button>
    </form>
  );
}
