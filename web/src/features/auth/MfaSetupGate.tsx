import { Copy } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Spinner } from '../../components/ui/Spinner';
import { useMfaEnable, useMfaSetup } from './api';
import { FormError } from './AuthLayout';
import { authErrorMessage } from './errors';

/** Blocking full-page step for admins and super coaches until an authenticator app is set up. */
export function MfaSetupGate() {
  const setup = useMfaSetup();
  const enable = useMfaEnable();
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    // StrictMode runs effects twice in dev; starting setup twice would replace the secret.
    if (started.current) return;
    started.current = true;
    setup.mutate(undefined, { onSuccess: (data) => void QRCode.toDataURL(data.otpauthUri, { width: 192, margin: 1 }).then(setQr) });
  }, []);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    enable.mutate(code);
  };

  const copySecret = async () => {
    if (!setup.data) return;
    try {
      await navigator.clipboard.writeText(setup.data.secret);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard may be blocked; the secret is visible to type in */
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-50 px-4 py-10">
      <main className="w-full max-w-md rounded-3xl border border-brand-100 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold">Set up two-step verification</h1>
        <p className="mt-1 text-slate-600">
          Admin and super coach accounts keep children’s data, so we ask for a code from your phone every time you sign in.
        </p>

        <ol className="mt-6 space-y-5">
          <li>
            <p className="font-semibold text-navy-900">1. Install an authenticator app</p>
            <p className="text-slate-700">Google Authenticator, Microsoft Authenticator or Authy all work.</p>
          </li>
          <li>
            <p className="font-semibold text-navy-900">2. Scan this code with the app</p>
            <div className="mt-3 flex flex-col items-center gap-3 rounded-2xl bg-slate-50 p-4">
              {qr ? <img src={qr} alt="QR code for your authenticator app" width={192} height={192} /> : <div className="flex h-48 items-center"><Spinner /></div>}
              {setup.data && (
                <div className="w-full text-center text-sm text-slate-700">
                  Cannot scan? Enter this key instead:
                  <div className="mt-1 flex items-center justify-center gap-2">
                    <code className="break-all rounded-lg bg-white px-2 py-1 font-mono text-sm tracking-wider text-navy-900">{setup.data.secret}</code>
                    <button type="button" onClick={copySecret} aria-label="Copy key" className="flex h-11 w-11 items-center justify-center rounded-xl text-navy-900 hover:bg-slate-100">
                      <Copy className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>
                  <span role="status" className="block h-5 text-emerald-800">{copied ? 'Copied' : ''}</span>
                </div>
              )}
            </div>
          </li>
          <li>
            <p className="font-semibold text-navy-900">3. Enter the 6-digit code it shows</p>
            <form className="mt-3 space-y-4" onSubmit={onSubmit} noValidate>
              <Field label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} spellCheck={false} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
              <FormError message={setup.isError ? authErrorMessage(setup.error) : enable.isError ? authErrorMessage(enable.error) : null} />
              <Button type="submit" fullWidth loading={enable.isPending} disabled={code.length !== 6 || !setup.data}>
                Turn On Two-Step Verification
              </Button>
            </form>
          </li>
        </ol>
      </main>
    </div>
  );
}
