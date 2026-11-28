import { LogOut } from 'lucide-react';
import type { RoleNavigation } from '../config/navigation';
import type { CurrentUser } from '../features/auth/api';
import { NavList } from './NavList';

interface SideNavProps {
  nav: RoleNavigation;
  user: CurrentUser;
  tone: 'dark' | 'light';
  onSignOut: () => void;
  signingOut: boolean;
  onNavigate?: () => void;
}

/** Sidebar content shared by the desktop sidebar and the mobile drawer. */
export function SideNav({ nav, user, tone, onSignOut, signingOut, onNavigate }: SideNavProps) {
  const dark = tone === 'dark';
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-4 py-5">
        <img src="/logo.png" alt="Little Spartans" width={120} height={40} className={`h-10 w-auto ${dark ? 'rounded-lg bg-white p-1' : ''}`} />
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${dark ? 'bg-white/10 text-white' : 'bg-brand-100 text-brand-700'}`}>
          {nav.label}
        </span>
      </div>

      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-4">
        <NavList nav={nav} items={nav.items} tone={tone} onNavigate={onNavigate} />
        {nav.secondary.length > 0 && (
          <>
            <p className={`mb-2 mt-6 px-3 text-xs font-semibold uppercase tracking-wide ${dark ? 'text-slate-300' : 'text-navy-600'}`}>
              {nav.role === 'ADMIN' ? 'Setup' : 'More'}
            </p>
            <NavList nav={nav} items={nav.secondary} tone={tone} onNavigate={onNavigate} />
          </>
        )}
      </nav>

      <div className={`border-t px-4 py-4 ${dark ? 'border-white/10' : 'border-slate-200'}`}>
        <p className={`truncate font-semibold ${dark ? 'text-white' : 'text-navy-900'}`}>{user.fullName}</p>
        {user.email && <p className={`truncate text-sm ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{user.email}</p>}
        <button
          type="button"
          onClick={onSignOut}
          disabled={signingOut}
          className={`mt-3 flex min-h-tap w-full items-center gap-2 rounded-xl px-3 font-medium ${dark ? 'text-slate-200 hover:bg-white/10' : 'text-navy-800 hover:bg-slate-100'}`}
        >
          <LogOut className="h-5 w-5" aria-hidden="true" />
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    </div>
  );
}
