import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { fieldErrorFor, authErrorMessage } from './errors';
import { useOtpRequest, useOtpVerify, type CurrentUser } from './api';
import { FormError } from './AuthLayout';

const RESEND_SECONDS = 60;

/** Parents sign in with their mobile number and a 6-digit code sent on WhatsApp. */
export function ParentSignIn({ onSignedIn, onUsePassword, initialPhone = '' }: { onSignedIn: (user: CurrentUser) => void; onUsePassword?: () => void; initialPhone?: string }) {
  const request = useOtpRequest();
  const verify = useOtpVerify();
  const [phone, setPhone] = useState(initialPhone);
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const sendCode = (e?: FormEvent) => {
    e?.preventDefault();
    request.mutate(phone, {
      onSuccess: () => {
        setSent(true);
        setCooldown(RESEND_SECONDS);
      },
    });
  };

  // A number typed on the main sign-in form: send the code straight away.
  const autoSent = useRef(false);
  useEffect(() => {
    if (initialPhone && !autoSent.current && initialPhone.replace(/\D/g, '').length >= 10) {
      autoSent.current = true;
      sendCode();
    }
  }, []);

  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    verify.mutate({ phone, code }, { onSuccess: ({ user }) => onSignedIn(user) });
  };

  if (!sent) {
    return (
      <form className="space-y-4" onSubmit={sendCode} noValidate>
        <Field
          label="Mobile number"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="98765 43210"
          hint="Use the number you gave the academy. We will send a code on WhatsApp."
          error={fieldErrorFor(request.error, 'phone')}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <FormError message={request.isError && !fieldErrorFor(request.error, 'phone') ? authErrorMessage(request.error) : null} />
        <Button type="submit" fullWidth loading={request.isPending} disabled={phone.replace(/\D/g, '').length < 10}>
          Send Code
        </Button>
        {onUsePassword && (
          <p className="text-center text-sm text-slate-700">
            Prefer a password?{' '}
            <button type="button" onClick={onUsePassword} className="min-h-tap font-medium text-brand-600 underline-offset-2 hover:underline">Sign in with email and password</button>
          </p>
        )}
      </form>
    );
  }

  return (
    <form className="space-y-4" onSubmit={submitCode} noValidate>
      <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900">
        If this number is registered with us, a code is on its way on WhatsApp.
      </p>
      <Field
        label="6-digit code"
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
      <Button type="submit" fullWidth loading={verify.isPending} disabled={code.length !== 6}>
        Sign In
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={() => { setSent(false); setCode(''); verify.reset(); }} className="min-h-tap font-medium text-brand-600 underline-offset-2 hover:underline">
          Change number
        </button>
        <button
          type="button"
          onClick={() => sendCode()}
          disabled={cooldown > 0 || request.isPending}
          className="min-h-tap font-medium text-brand-600 underline-offset-2 hover:underline disabled:text-slate-500 disabled:no-underline"
        >
          {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
        </button>
      </div>
    </form>
  );
}
