// Small pieces shared by the Settings tabs.
import React, { useEffect, useRef, useState } from 'react';
import { MoreVertical } from 'lucide-react';
import { createPortal } from 'react-dom';
import Modal from '../../../components/common/Modal';

export const inputClass = 'w-full px-3 py-2 rounded-xl border border-[#172B5022] bg-white text-[13px] font-semibold text-[#172B50] outline-none focus:border-[#F4510B]';
export const primaryButton = 'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F4510B] text-white text-[13px] font-extrabold hover:bg-[#d84306] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const plainButton = 'px-4 py-2 rounded-xl text-[13px] font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer';
export const rowButton = 'px-3 py-1.5 rounded-lg border border-[#172B5022] bg-white text-xs font-bold text-[#172B50] hover:border-[#F4510B] hover:text-[#F4510B] cursor-pointer';

export const Field = ({ name, className = '', children }) => (
  <label className={`block ${className}`}>
    <span className="block text-xs font-bold text-[#172B50] mb-1">{name}</span>
    {children}
  </label>
);

export const ErrorNote = ({ children }) => (
  <div role="alert" className="px-4 py-3 rounded-xl border text-xs font-bold bg-rose-50 border-rose-200 text-rose-800">{children}</div>
);

/** One white card: a title, the page's button on the right, then the content. */
export const Card = ({ title, actions, children }) => (
  <section className="bg-white rounded-2xl border border-[#172B5014] shadow-xs overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[#172B5010]">
      <h2 className="text-base font-extrabold text-[#172B50]">{title}</h2>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
    {children}
  </section>
);

/** The three dots at the end of a row. `items`: [label, onClick]. The menu sits in <body> so the table cannot cut it off. */
export function RowMenu({ label, items }) {
  const [place, setPlace] = useState(null);
  const button = useRef(null);
  const menu = useRef(null);
  useEffect(() => {
    if (!place) return undefined;
    const close = () => setPlace(null);
    const onDown = (e) => { if (!button.current?.contains(e.target) && !menu.current?.contains(e.target)) close(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [place]);
  const toggle = () => {
    const r = button.current.getBoundingClientRect();
    setPlace(place ? null : { top: Math.min(r.bottom + 4, window.innerHeight - items.length * 38 - 8), right: window.innerWidth - r.right });
  };
  return (
    <>
      <button ref={button} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={Boolean(place)} onClick={toggle} className="p-1.5 rounded-lg text-[#172B50]/70 hover:bg-[#FFF4E8] hover:text-[#F4510B] cursor-pointer">
        <MoreVertical className="w-4 h-4" />
      </button>
      {place && createPortal(
        <div ref={menu} role="menu" style={place} className="fixed z-50 w-36 bg-white border border-[#172B5018] rounded-xl shadow-lg overflow-hidden">
          {items.map(([name, onClick]) => (
            <button key={name} type="button" role="menuitem" onClick={() => { setPlace(null); onClick(); }} className="w-full px-4 py-2.5 text-left text-[13px] font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] cursor-pointer">{name}</button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

/** Asks for a reason before a change the server only accepts with one. `onConfirm(reason)` returns { success, error }. */
export function ReasonModal({ title, message, confirmLabel, onConfirm, onClose }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (reason.trim().length < 3) return setError('Please give a reason (at least 3 characters).');
    setBusy(true);
    const result = await onConfirm(reason);
    setBusy(false);
    if (result?.success) return onClose();
    return setError(result?.error || 'The change could not be saved.');
  };
  return (
    <Modal isOpen onClose={onClose} title={title} width="min(460px, calc(100vw - 32px))" maxWidth="max-w-[460px]">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-[13px] text-[#172B50]/80 leading-relaxed">{message}</p>
        <Field name="Reason">
          <textarea rows={2} maxLength={500} value={reason} onChange={(e) => { setReason(e.target.value); setError(''); }} className={inputClass} />
        </Field>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={plainButton}>Cancel</button>
          <button type="submit" disabled={busy} className={primaryButton}>{confirmLabel}</button>
        </div>
      </form>
    </Modal>
  );
}
