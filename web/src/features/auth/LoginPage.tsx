import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { FullPageSpinner } from '../../components/ui/Spinner';
import { homePathFor } from '../../config/navigation';
import { useCurrentUser, type CurrentUser } from './api';
import { ParentSignIn } from './ParentSignIn';
import { SignInShell } from './SignInShell';
import { StaffSignIn } from './StaffSignIn';

/** Where to go after signing in: gated users go to their gate screen, others back where they were. */
export function destinationAfterSignIn(user: CurrentUser, from?: string): string {
  const home = homePathFor(user.activeRole);
  return from?.startsWith(home) ? from : home;
}

export function LoginPage() {
  const { data: user, isLoading } = useCurrentUser();
  const navigate = useNavigate();
  const location = useLocation();
  // 'password' = email or mobile + password. 'code' = a 6-digit code sent on WhatsApp (parents without a password).
  const [method, setMethod] = useState<{ kind: 'password' } | { kind: 'code'; phone: string }>({ kind: 'password' });

  if (isLoading) return <FullPageSpinner />;
  if (user) return <Navigate to={homePathFor(user.activeRole)} replace />;

  const from = (location.state as { from?: string } | null)?.from;
  const onSignedIn = (signedIn: CurrentUser) => navigate(destinationAfterSignIn(signedIn, from), { replace: true });

  return (
    <SignInShell>
      {method.kind === 'password' ? (
        <StaffSignIn onSignedIn={onSignedIn} onUseCode={(phone) => setMethod({ kind: 'code', phone })} />
      ) : (
        <ParentSignIn onSignedIn={onSignedIn} initialPhone={method.phone} onUsePassword={() => setMethod({ kind: 'password' })} />
      )}
    </SignInShell>
  );
}
