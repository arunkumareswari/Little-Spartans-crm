// Opens an invite or password reset link: /accept-invite#token=... or /reset-password#token=...
// The token sits after "#" so it never reaches server logs.
import { useEffect, useState } from 'react';
import { acceptInvite, inspectInvite, resetPassword } from '../../services/access';

const field = 'w-full px-3 py-2.5 rounded-xl border border-[#172B5025] text-sm text-[#172B50] outline-none focus:border-[#F4510B]';

export default function SetPasswordPage() {
  const invite = window.location.pathname === '/accept-invite';
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') || '');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState(token ? '' : 'This link is incomplete. Ask for a new one.');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!invite || !token) return;
    inspectInvite(token).then((person) => setName(person.fullName)).catch((e) => setError(e.message));
  }, [invite, token]);

  const submit = async (event) => {
    event.preventDefault();
    if (password !== repeat) {
      setError('The two passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await (invite ? acceptInvite : resetPassword)(token, password);
      setDone(true);
    } catch (e) {
      setError(e.errors?.[0]?.message || e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-[#FFF9F5]">
      <div className="w-full max-w-sm bg-white rounded-2xl border border-[#172B5014] shadow-sm p-6 space-y-4">
        <h1 className="text-lg font-black text-[#172B50]">{invite ? 'Set up your account' : 'Choose a new password'}</h1>
        {name && <p className="text-sm text-[#172B50]/70">Welcome, {name}.</p>}
        {done ? (
          <p className="text-sm font-bold text-emerald-700">
            Your password is saved. <a className="underline text-[#F4510B]" href="/">Sign in</a>
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <label className="block text-xs font-bold text-[#172B50]">
              New password
              <input type="password" autoComplete="new-password" required className={`${field} mt-1`} value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <label className="block text-xs font-bold text-[#172B50]">
              Repeat password
              <input type="password" autoComplete="new-password" required className={`${field} mt-1`} value={repeat} onChange={(e) => setRepeat(e.target.value)} />
            </label>
            <button type="submit" disabled={busy || !token} className="w-full py-2.5 rounded-xl bg-[#F4510B] text-white text-sm font-extrabold disabled:opacity-50 cursor-pointer">
              Save password
            </button>
          </form>
        )}
        {error && <p role="alert" className="text-xs font-bold text-rose-700">{error}</p>}
      </div>
    </main>
  );
}
