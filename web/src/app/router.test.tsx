import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from './queryClient';
import { routes } from './router';

const baseUser = {
  id: '0190a1b2-0000-7000-8000-000000000001', email: 'coach@test.local', phoneE164: null, fullName: 'Coach Karthik',
  roles: ['COACH'], activeRole: 'COACH', permissions: ['attendance:mark'], mfaEnabled: false, gates: [] as string[],
};
const coach = baseUser;
const admin = { ...baseUser, email: 'admin@test.local', fullName: 'Dev Admin', roles: ['ADMIN'], activeRole: 'ADMIN', permissions: ['master:write', 'user:manage'] };

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
const unauthenticated = () => json(401, { code: 'UNAUTHENTICATED' });

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

/** Routes fetch calls by "METHOD /path" so tests read like the API conversation. */
function mockApi(handlers: Record<string, () => Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input).replace('/api/v1', '').split('?')[0]!;
    const handler = handlers[`${init?.method ?? 'GET'} ${url}`];
    if (!handler) throw new Error(`Unexpected request: ${init?.method ?? 'GET'} ${url}`);
    return handler();
  });
}

afterEach(() => vi.restoreAllMocks());

describe('routing and guards', () => {
  it('sends anonymous users to the sign-in page', async () => {
    mockApi({ 'GET /auth/me': unauthenticated });
    const router = renderAt('/admin/leads');
    expect(await screen.findByRole('heading', { name: 'Welcome to ZenConnect' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('keeps a coach out of the admin portal', async () => {
    mockApi({ 'GET /auth/me': () => json(200, coach) });
    const router = renderAt('/admin/classes');
    await waitFor(() => expect(router.state.location.pathname).toBe('/coach'));
    expect(screen.getByRole('navigation', { name: 'Quick navigation' })).toBeInTheDocument();
  });

  it('renders a placeholder for modules that are not built yet', async () => {
    mockApi({ 'GET /auth/me': () => json(200, coach) });
    renderAt('/coach/attendance');
    expect(await screen.findByText('This module is being built.')).toBeInTheDocument();
    expect(screen.getByText(/DEMO-05/)).toBeInTheDocument();
  });
});

describe('staff sign-in', () => {
  async function openSignIn() {
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Welcome to ZenConnect' });
    return user;
  }

  it('shows a friendly message for wrong credentials, then signs in', async () => {
    const login = vi.fn<() => Response>()
      .mockReturnValueOnce(json(401, { code: 'INVALID_CREDENTIALS', detail: 'Invalid email or password' }))
      .mockReturnValueOnce(json(200, { status: 'AUTHENTICATED', user: coach }));
    mockApi({ 'GET /auth/me': unauthenticated, 'POST /auth/login': login });
    const router = renderAt('/login');
    const user = await openSignIn();

    await user.type(screen.getByLabelText('Email or mobile number'), 'coach@test.local');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That email and password do not match');

    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/coach'));
  });

  it('asks for the authenticator code when the account uses 2FA', async () => {
    mockApi({
      'GET /auth/me': unauthenticated,
      'POST /auth/login': () => json(200, { status: 'MFA_REQUIRED' }),
      'POST /auth/mfa/verify': () => json(200, { status: 'AUTHENTICATED', user: admin }),
    });
    const router = renderAt('/login');
    const user = await openSignIn();
    await user.type(screen.getByLabelText('Email or mobile number'), 'admin@test.local');
    await user.type(screen.getByLabelText('Password'), 'a-long-password-here');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    const codeField = await screen.findByLabelText('Authenticator code');
    await user.type(codeField, '12ab34 56'); // non-digits are ignored
    expect(codeField).toHaveValue('123456');
    await user.click(screen.getByRole('button', { name: 'Verify and Sign In' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'));
  });
});

describe('parent sign-in with a WhatsApp code', () => {
  it('requests a code, then signs in with it', async () => {
    const parent = { ...baseUser, fullName: 'Priya', roles: ['PARENT'], activeRole: 'PARENT', permissions: [] };
    const request = vi.fn(() => json(202, { message: 'If this number is registered with us, a code is on its way on WhatsApp.' }));
    mockApi({
      'GET /auth/me': unauthenticated,
      'POST /auth/otp/request': request,
      'POST /auth/otp/verify': () => json(200, { status: 'AUTHENTICATED', user: parent }),
    });
    const router = renderAt('/login');
    const user = userEvent.setup();

    // A mobile number in the main form sends the person to the WhatsApp code, and the code is requested straight away.
    await user.type(await screen.findByLabelText('Email or mobile number'), '98765 43210');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    await waitFor(() => expect(request).toHaveBeenCalledOnce());

    expect(await screen.findByRole('status')).toHaveTextContent('code is on its way');
    await user.type(screen.getByLabelText('6-digit code'), '482913');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/parent'));
  });
});

describe('one sign-in card', () => {
  it('shows the ZenConnect card with show/hide password and the WhatsApp-code option', async () => {
    mockApi({ 'GET /auth/me': unauthenticated });
    renderAt('/login');
    const user = userEvent.setup();
    const password = await screen.findByLabelText('Password');
    expect(password).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveAttribute('type', 'text');
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute('href', '/forgot-password');
    expect(screen.getByRole('button', { name: 'Get a WhatsApp code' })).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });
});

describe('access gates', () => {
  afterEach(() => {
    for (const prop of ['scrollHeight', 'clientHeight', 'scrollTop']) delete (HTMLElement.prototype as unknown as Record<string, unknown>)[prop];
  });

  it('shows the two-step setup instead of the app until 2FA is on', async () => {
    mockApi({
      'GET /auth/me': () => json(200, { ...admin, gates: ['MFA_SETUP_REQUIRED'] }),
      'POST /auth/mfa/setup': () => json(200, { secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', otpauthUri: 'otpauth://totp/Little%20Spartans:admin?secret=JBSWY3DPEHPK3PXP' }),
    });
    renderAt('/admin');
    expect(await screen.findByRole('heading', { name: 'Set up two-step verification' })).toBeInTheDocument();
    expect(await screen.findByText('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
  });

  it('forces the terms to be scrolled to the end before Accept is enabled, with no way to close it', async () => {
    const doc = { id: '0190a1b2-0000-7000-8000-0000000000aa', type: 'TERMS', version: '2026.1', contentMd: '# Terms\n\nBe kind to the kids.', requiresAcceptance: true, publishedAt: '2026-11-28T00:00:00Z' };
    const accept = vi.fn(() => new Response(null, { status: 204 }));
    mockApi({
      'GET /auth/me': () => json(200, { ...coach, gates: ['TERMS_PENDING'] }),
      'GET /legal-documents/pending': () => json(200, { items: [doc] }),
      [`POST /legal-documents/${doc.id}/accept`]: accept,
    });
    // jsdom has no layout: pretend the text is taller than the viewport.
    const metrics = { scrollHeight: 1000, clientHeight: 300, scrollTop: 0 };
    for (const prop of Object.keys(metrics) as (keyof typeof metrics)[]) {
      Object.defineProperty(HTMLElement.prototype, prop, { configurable: true, get: () => metrics[prop], set: () => undefined });
    }
    renderAt('/coach');

    expect(await screen.findByText('Be kind to the kids.')).toBeInTheDocument();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.queryByRole('button', { name: /close/i })).not.toBeInTheDocument();
    const acceptButton = screen.getByRole('button', { name: 'I Have Read and Accept' });
    await waitFor(() => expect(acceptButton).toBeDisabled());

    metrics.scrollTop = 700; // reached the bottom
    screen.getByRole('region', { name: /Document text/ }).dispatchEvent(new Event('scroll'));
    await waitFor(() => expect(acceptButton).toBeEnabled());
  });
});

describe('invite and reset links', () => {
  it('shows an expired-link message when the token is missing', async () => {
    mockApi({});
    renderAt('/accept-invite');
    expect(await screen.findByRole('heading', { name: 'This link has expired' })).toBeInTheDocument();
  });
});
