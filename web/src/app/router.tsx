import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { Spinner } from '../components/ui/Spinner';
import { fullPath, NAVIGATION, type NavItem, type RoleNavigation } from '../config/navigation';
import { HomeRedirect, RequireAuth, RequireRole } from '../features/auth/guards';
import { LoginPage } from '../features/auth/LoginPage';

const PlaceholderPage = lazy(() => import('../pages/PlaceholderPage'));
const AcceptInvitePage = lazy(() => import('../features/auth/AcceptInvitePage'));
const ForgotPasswordPage = lazy(() => import('../features/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('../features/auth/ResetPasswordPage'));
const NotFoundPage = lazy(() => import('../pages/NotFoundPage'));

/**
 * Built pages, keyed by full path. Everything else in the navigation renders a
 * placeholder, so adding a module = add one entry here (open/closed).
 * Each page is lazy-loaded so a parent never downloads admin code.
 */
const PAGES: Record<string, LazyExoticComponent<ComponentType>> = {
  '/admin': lazy(() => import('../features/today/TodayPage')),
  '/admin/kids': lazy(() => import('../features/kids/KidsPage')),
  '/admin/classes': lazy(() => import('../features/centers/ClassesPage')),
  '/admin/setup/staff': lazy(() => import('../features/users/StaffPage')),
  '/admin/setup/settings': lazy(() => import('../features/legal/LegalSettingsPage')),
};

function withSuspense(node: React.ReactNode) {
  return <Suspense fallback={<div className="py-10"><Spinner /></div>}>{node}</Suspense>;
}

function routeFor(nav: RoleNavigation, item: NavItem): RouteObject {
  const Page = PAGES[fullPath(nav, item)];
  const element = withSuspense(Page ? <Page /> : <PlaceholderPage item={item} />);
  // Built pages own their sub-routes (e.g. /admin/classes/centres).
  return item.path === '' ? { index: true, element } : { path: Page ? `${item.path}/*` : item.path, element };
}

export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/accept-invite', element: withSuspense(<AcceptInvitePage />) },
  { path: '/forgot-password', element: withSuspense(<ForgotPasswordPage />) },
  { path: '/reset-password', element: withSuspense(<ResetPasswordPage />) },
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <HomeRedirect /> },
      ...Object.values(NAVIGATION).map((nav) => ({
        path: nav.basePath,
        element: <RequireRole role={nav.role} />,
        children: [...nav.items, ...nav.secondary].map((item) => routeFor(nav, item)),
      })),
      { path: '*', element: withSuspense(<NotFoundPage />) },
    ],
  },
];

export const createAppRouter = () => createBrowserRouter(routes);
