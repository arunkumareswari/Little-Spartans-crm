// Signed-in password change. The server ends every session afterwards, so we sign out and ask for the new one.
import React, { useState } from 'react';
import Modal from '../common/Modal';
import { changePassword } from '../../services/authApi';

const field = 'w-full mt-1 px-3 py-2.5 rounded-xl border border-[#172B5025] text-sm text-[#172B50] outline-none focus:border-[#F4510B]';
const FIELDS = [
  ['current', 'Current password', 'current-password'],
  ['next', 'New password', 'new-password'],
  ['repeat', 'Repeat new password', 'new-password'],
];
const EMPTY = { current: '', next: '', repeat: '' };

export default function ChangePasswordModal({ isOpen, onClose, onChanged }) {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const close = () => {
    setForm(EMPTY);
    setError('');
    onClose();
  };

  const submit = async (event) => {
    event.preventDefault();
    if (form.next !== form.repeat) {
      setError('The two new passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await changePassword(form.current, form.next);
      close();
      onChanged();
    } catch (e) {
      setError(e.errors?.[0]?.message || e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={close} title="Change Password" maxWidth="max-w-[420px]" width="min(420px, calc(100vw - 32px))">
      <form onSubmit={submit} className="space-y-3">
        {FIELDS.map(([key, label, autoComplete]) => (
          <label key={key} className="block text-xs font-bold text-[#172B50]">
            {label}
            <input type="password" autoComplete={autoComplete} required className={field} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
          </label>
        ))}
        {error && <p role="alert" className="text-xs font-bold text-rose-700">{error}</p>}
        <button type="submit" disabled={busy} className="w-full py-2.5 rounded-xl bg-[#F4510B] text-white text-sm font-extrabold disabled:opacity-50 cursor-pointer">
          {busy ? 'Saving...' : 'Change password'}
        </button>
      </form>
    </Modal>
  );
}
