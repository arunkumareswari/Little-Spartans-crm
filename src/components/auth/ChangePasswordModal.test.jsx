import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ChangePasswordModal from './ChangePasswordModal';
import { changePassword } from '../../services/authApi';

vi.mock('../../services/authApi', () => ({ changePassword: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const fill = (current, next, repeat) => {
  fireEvent.change(screen.getByLabelText('Current password'), { target: { value: current } });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: next } });
  fireEvent.change(screen.getByLabelText('Repeat new password'), { target: { value: repeat } });
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
};
const open = () => {
  const onChanged = vi.fn();
  render(<ChangePasswordModal isOpen onClose={() => {}} onChanged={onChanged} />);
  return onChanged;
};

describe('ChangePasswordModal', () => {
  it('does not send when the two new passwords differ', () => {
    open();
    fill('old', 'new-password-one', 'new-password-two');
    expect(screen.getByRole('alert').textContent).toContain('do not match');
    expect(changePassword).not.toHaveBeenCalled();
  });

  it('changes the password, then signs out', async () => {
    changePassword.mockResolvedValue();
    const onChanged = open();
    fill('old', 'new-password-one', 'new-password-one');
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(changePassword).toHaveBeenCalledWith('old', 'new-password-one');
  });

  it('shows the server message and stays signed in', async () => {
    changePassword.mockRejectedValue(new Error('Your current password is not right.'));
    const onChanged = open();
    fill('bad', 'new-password-one', 'new-password-one');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('current password'));
    expect(onChanged).not.toHaveBeenCalled();
  });
});
