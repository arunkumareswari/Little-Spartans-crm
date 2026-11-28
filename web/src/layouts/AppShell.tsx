import { Menu } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { NAVIGATION } from '../config/navigation';
import { useLogout, type CurrentUser } from '../features/auth/api';
import { BottomNav } from './BottomNav';
import { MobileDrawer } from './MobileDrawer';
import { SideNav } from './SideNav';

/**
 * Authenticated layout for every portal.
 * - Staff (Admin, Super Coach): navy sidebar; mobile uses a drawer.
 * - Coach and Parent: mobile-first with a bottom bar; the parent portal uses a warm, friendly theme.
 */
export function AppShell({ user }: { user: CurrentUser }) {
  const nav = NAVIGATION[user.activeRole];
  const tone = user.activeRole === 'PARENT' ? 'light' : 'dark';
  const hasBottomNav = user.activeRole === 'COACH' || user.activeRole === 'PARENT';
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const logout = useLogout();

  useEffect(() => setDrawerOpen(false), [location.pathname]);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const signOut = () => logout.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) });
  const sideNavProps = { nav, user, tone, onSignOut: signOut, signingOut: logout.isPending } as const;

  return (
    <div className={`min-h-screen ${tone === 'light' ? 'bg-brand-50' : 'bg-slate-50'}`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">
        Skip to content
      </a>

      <aside className={`fixed inset-y-0 left-0 z-30 hidden w-64 lg:block ${tone === 'dark' ? 'bg-navy-900' : 'border-r border-brand-100 bg-white'}`}>
        <SideNav {...sideNavProps} />
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-slate-200 bg-white/95 px-2 backdrop-blur lg:hidden">
        {!hasBottomNav && (
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-navy-900 hover:bg-slate-100"
          >
            <Menu className="h-6 w-6" aria-hidden="true" />
          </button>
        )}
        <img src="/logo.png" alt="Little Spartans" width={96} height={32} className={`h-8 w-auto ${hasBottomNav ? 'ml-2' : ''}`} />
      </header>

      <MobileDrawer open={drawerOpen} onClose={closeDrawer} tone={tone}>
        <SideNav {...sideNavProps} onNavigate={closeDrawer} />
      </MobileDrawer>

      <main id="main" className={`px-4 py-6 sm:px-6 lg:ml-64 lg:px-10 lg:py-8 ${hasBottomNav ? 'pb-24 lg:pb-8' : ''}`}>
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>

      {hasBottomNav && <BottomNav nav={nav} onMore={() => setDrawerOpen(true)} />}
    </div>
  );
}
