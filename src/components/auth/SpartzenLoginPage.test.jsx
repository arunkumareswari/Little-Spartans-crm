// The login screen signs in only through the real API (src/services/authApi.js): no account matching,
// role aliases or demo passwords in the browser.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SpartzenLoginPage, { SIGN_IN_FAILED } from './SpartzenLoginPage';
import { ApiError } from '../../services/http';

const login = vi.fn();
const addToast = vi.fn();
vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ login, addToast }) }));

const api = vi.hoisted(() => ({ loginWithPassword: vi.fn(), verifyMfa: vi.fn(), forgotPassword: vi.fn() }));
vi.mock('../../services/authApi', async (importOriginal) => ({ ...(await importOriginal()), ...api }));

const user = { id: 'u1', fullName: 'Asha Admin', email: 'asha@academy.test', phoneE164: null, activeRole: 'ADMIN', roles: ['ADMIN'], permissions: [], mfaEnabled: false, gates: {} };
const unauthorized = () => new ApiError(401, { code: 'UNAUTHENTICATED', detail: 'Email or password is incorrect' });

const fill = (identifier, password) => {
  fireEvent.change(screen.getByPlaceholderText('Enter your email or mobile number'), { target: { value: identifier } });
  fireEvent.change(screen.getByPlaceholderText('Enter your password'), { target: { value: password } });
};
const submit = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: /sign in/i })); });

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  render(<SpartzenLoginPage />);
});

describe('SpartzenLoginPage', () => {
  it('a wrong password shows the generic error and sends exactly one login request', async () => {
    api.loginWithPassword.mockRejectedValue(unauthorized());
    fill('asha@academy.test', 'not-the-password');
    await submit();
    expect(api.loginWithPassword).toHaveBeenCalledTimes(1);
    expect(screen.getByText(SIGN_IN_FAILED)).toBeTruthy();
    expect(login).not.toHaveBeenCalled();
  });

  it('an unknown account shows the same generic error', async () => {
    api.loginWithPassword.mockRejectedValue(unauthorized());
    fill('nobody@academy.test', 'whatever-123');
    await submit();
    expect(screen.getByText(SIGN_IN_FAILED)).toBeTruthy();
  });

  it.each(['admin', 'director', 'coach', 'supercoach', 'parent'])('the input "%s" does not sign in without a successful API answer', async (word) => {
    api.loginWithPassword.mockRejectedValue(unauthorized());
    for (const identifier of [word, `${word}@academy.test`]) {
      fill(identifier, word);
      await submit();
    }
    expect(login).not.toHaveBeenCalled();
    // Only the email form reaches the API; the bare word is refused before any request.
    expect(api.loginWithPassword).toHaveBeenCalledTimes(1);
  });

  it('signs in with the user the API returns', async () => {
    api.loginWithPassword.mockResolvedValue({ status: 'AUTHENTICATED', user });
    fill('Asha@Academy.test', 'right-password');
    await submit();
    expect(api.loginWithPassword).toHaveBeenCalledWith('asha@academy.test', 'right-password');
    expect(login).toHaveBeenCalledWith('admin', expect.objectContaining({ id: 'u1', role: 'admin' }));
  });

  it('shows the authenticator code step when the API asks for it, then signs in with the code', async () => {
    api.loginWithPassword.mockResolvedValue({ status: 'MFA_REQUIRED' });
    api.verifyMfa.mockResolvedValue({ status: 'AUTHENTICATED', user });
    fill('asha@academy.test', 'right-password');
    await submit();
    expect(login).not.toHaveBeenCalled();
    const code = screen.getByPlaceholderText(/6-digit code/i);
    fireEvent.change(code, { target: { value: '123456' } });
    await submit();
    expect(api.verifyMfa).toHaveBeenCalledWith('123456');
    expect(login).toHaveBeenCalledTimes(1);
  });

  it('a wrong code shows the server message and does not sign in', async () => {
    api.loginWithPassword.mockResolvedValue({ status: 'MFA_REQUIRED' });
    api.verifyMfa.mockRejectedValue(new ApiError(401, { detail: 'That code is not right.' }));
    fill('asha@academy.test', 'right-password');
    await submit();
    fireEvent.change(screen.getByPlaceholderText(/6-digit code/i), { target: { value: '000000' } });
    await submit();
    expect(screen.getByText('That code is not right.')).toBeTruthy();
    expect(login).not.toHaveBeenCalled();
  });

  it('forgot password calls the real endpoint and shows its message', async () => {
    api.forgotPassword.mockResolvedValue({ message: 'If an account exists for this email, a reset link is on its way.' });
    fireEvent.click(screen.getByRole('button', { name: /forgot password/i }));
    fireEvent.change(screen.getByPlaceholderText(/^e\.g\./), { target: { value: 'Asha@Academy.test' } });
    await act(async () => { fireEvent.submit(screen.getByPlaceholderText(/^e\.g\./).closest('form')); });
    expect(api.forgotPassword).toHaveBeenCalledWith('asha@academy.test');
    expect(addToast).toHaveBeenCalledWith('If an account exists for this email, a reset link is on its way.');
  });
});
