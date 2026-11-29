import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ErrorState } from '../../components/ui/States';
import { FullPageSpinner } from '../../components/ui/Spinner';
import { homePathFor } from '../../config/navigation';
import { AppShell } from '../../layouts/AppShell';
import { TermsGate } from '../legal/TermsGate';
import { useCurrentUser, type Role } from './api';
import { MfaSetupGate } from './MfaSetupGate';

/** Renders the portal shell for signed-in users; sends everyone else to /login. */
export function RequireAuth() {
  const { data: user, isLoading, isError, error, refetch } = useCurrentUser();
  const location = useLocation();

  if (isLoading) return <FullPageSpinner />;
  if (isError) return <div className="p-6"><ErrorState error={error} onRetry={() => void refetch()} /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  // Gates are enforced by the server too; showing them here just explains what to do next.
  if (user.gates.includes('MFA_SETUP_REQUIRED')) return <MfaSetupGate />;
  if (user.gates.includes('TERMS_PENDING')) return <TermsGate />;
  return <AppShell user={user} />;
}

/**
 * Keeps each user inside their own portal. This is a UX guard only:
 * the API enforces permissions on every request.
 */
export function RequireRole({ role }: { role: Role }) {
  const { data: user } = useCurrentUser();
  if (user && user.activeRole !== role) return <Navigate to={homePathFor(user.activeRole)} replace />;
  return <Outlet />;
}

/** `/` → the signed-in user's home, or the login page. */
export function HomeRedirect() {
  const { data: user, isLoading } = useCurrentUser();
  if (isLoading) return <FullPageSpinner />;
  return <Navigate to={user ? homePathFor(user.activeRole) : '/login'} replace />;
}
