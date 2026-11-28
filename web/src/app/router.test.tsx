import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from './queryClient';
import { routes } from './router';

const coach = {
  id: '0190a1b2-0000-7000-8000-000000000001', email: 'coach@test.local', fullName: 'Coach Karthik',
  roles: ['COACH'], activeRole: 'COACH', permissions: ['attendance:mark'], mustResetPassword: false,
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

afterEach(() => vi.restoreAllMocks());

describe('routing and guards', () => {
  it('sends anonymous users to the login page', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(401, { code: 'UNAUTHENTICATED' }));
    const router = renderAt('/admin/leads');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('keeps a coach out of the admin portal', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, coach));
    const router = renderAt('/admin/classes');
    await waitFor(() => expect(router.state.location.pathname).toBe('/coach'));
    expect(screen.getByRole('navigation', { name: 'Quick navigation' })).toBeInTheDocument();
  });

  it('shows a friendly message for wrong credentials and signs in on success', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(401, { code: 'UNAUTHENTICATED' })) // GET /auth/me
      .mockResolvedValueOnce(json(401, { code: 'INVALID_CREDENTIALS', detail: 'Invalid email or password' }))
      .mockResolvedValueOnce(json(200, { user: coach }));
    const router = renderAt('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'coach@test.local');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That email and password do not match');

    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/coach'));
    expect(fetchMock).toHaveBeenLastCalledWith('/api/v1/auth/login', expect.objectContaining({ method: 'POST' }));
  });

  it('renders a placeholder for modules that are not built yet', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, coach));
    renderAt('/coach/attendance');
    expect(await screen.findByText('This module is being built.')).toBeInTheDocument();
    expect(screen.getByText(/DEMO-05/)).toBeInTheDocument();
  });
});
