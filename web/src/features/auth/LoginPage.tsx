import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { FullPageSpinner } from '../../components/ui/Spinner';
import { homePathFor } from '../../config/navigation';
import { useCurrentUser, type CurrentUser } from './api';
import { AuthLayout } from './AuthLayout';
import { ParentSignIn } from './ParentSignIn';
import { StaffSignIn } from './StaffSignIn';

type Mode = 'parent' | 'staff';

/** Where to go after signing in: gated users go to their gate screen, others back where they were. */
export function destinationAfterSignIn(user: CurrentUser, from?: string): string {
  const home = homePathFor(user.activeRole);
  return from?.startsWith(home) ? from : home;
}

export function LoginPage() {
  const { data: user, isLoading } = useCurrentUser();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState<Mode>('parent');

  if (isLoading) return <FullPageSpinner />;
  if (user) return <Navigate to={homePathFor(user.activeRole)} replace />;

  const from = (location.state as { from?: string } | null)?.from;
  const onSignedIn = (signedIn: CurrentUser) => navigate(destinationAfterSignIn(signedIn, from), { replace: true });

  return (
    <AuthLayout title="Sign in" subtitle="Welcome back to Little Spartans.">
      <div role="tablist" aria-label="Sign in as" className="mb-6 grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1">
        {(['parent', 'staff'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            id={`tab-${m}`}
            aria-selected={mode === m}
            aria-controls={`panel-${m}`}
            onClick={() => setMode(m)}
            className={`min-h-tap rounded-xl font-semibold transition-colors duration-150 ${mode === m ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-700 hover:text-navy-900'}`}
          >
            {m === 'parent' ? 'Parent' : 'Email & password'}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${mode}`} aria-labelledby={`tab-${mode}`}>
        {mode === 'parent' ? <ParentSignIn onSignedIn={onSignedIn} onUsePassword={() => setMode('staff')} /> : <StaffSignIn onSignedIn={onSignedIn} />}
      </div>

      {mode === 'staff' && (
        <p className="mt-4 text-center">
          <Link to="/forgot-password" className="font-medium text-brand-600 underline-offset-2 hover:underline">
            Forgot password?
          </Link>
        </p>
      )}
    </AuthLayout>
  );
}

export { Button };
