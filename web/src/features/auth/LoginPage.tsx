import { Eye, EyeOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { FullPageSpinner } from '../../components/ui/Spinner';
import { homePathFor } from '../../config/navigation';
import { ApiError } from '../../lib/api';
import { useCurrentUser, useLogin } from './api';

function loginErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.';
  switch (error.code) {
    case 'INVALID_CREDENTIALS':
      return 'That email and password do not match. Please try again.';
    case 'ACCOUNT_LOCKED':
      return 'Too many attempts. Your account is locked for 15 minutes.';
    case 'RATE_LIMITED':
      return 'Too many attempts from this device. Please wait a minute.';
    default:
      return error.message;
  }
}

export function LoginPage() {
  const { data: user, isLoading } = useCurrentUser();
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  if (isLoading) return <FullPageSpinner />;
  if (user) return <Navigate to={homePathFor(user.activeRole)} replace />;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    login.mutate(
      { email, password },
      {
        onSuccess: ({ user: signedIn }) => {
          const from = (location.state as { from?: string } | null)?.from;
          const home = homePathFor(signedIn.activeRole);
          navigate(from?.startsWith(home) ? from : home, { replace: true });
        },
      },
    );
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-brand-50 px-4 py-10">
      <img src="/logo.png" alt="Little Spartans" width={240} height={80} fetchPriority="high" className="mb-8 h-20 w-auto" />
      <div className="w-full max-w-sm rounded-3xl border border-brand-100 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold">Sign in</h1>
        <p className="mt-1 text-slate-600">Parents, coaches and staff use the same sign-in.</p>

        <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
          <div>
            <label htmlFor="email" className="mb-1 block font-medium text-navy-900">
              Email
            </label>
            <input
              id="email"
              name="email"
              spellCheck={false}
              type="email"
              inputMode="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-tap w-full rounded-xl border border-slate-300 px-3 text-base focus-visible:border-brand-600"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1 block font-medium text-navy-900">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-tap w-full rounded-xl border border-slate-300 px-3 pr-12 text-base focus-visible:border-brand-600"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-slate-600 hover:text-navy-900"
              >
                {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
              </button>
            </div>
          </div>

          {login.isError && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
              {loginErrorMessage(login.error)}
            </p>
          )}

          <Button type="submit" fullWidth loading={login.isPending} >
            Sign In
          </Button>
        </form>
      </div>
      <p className="mt-6 text-sm text-slate-600">Trouble signing in? Contact the academy office.</p>
    </div>
  );
}
