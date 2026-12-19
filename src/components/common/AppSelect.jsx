// The app's dropdown (the Enquiries filter style), used in place of the browser's <select>. It takes the same props
// and <option> children as a select (value, onChange(event), className, disabled, required, id, name, aria-label),
// so it drops in where a select was. The list opens in a rounded popup with the chosen option ticked. A hidden
// native select keeps the form's "required" check and lets labels and tests reach the value.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

/** The <option> children as [{ value, label, disabled }], through fragments and arrays. */
function readOptions(children) {
  const out = [];
  const walk = (nodes) =>
    React.Children.forEach(nodes, (node) => {
      if (!React.isValidElement(node)) return;
      if (node.type === React.Fragment) return walk(node.props.children);
      if (node.type === 'option') {
        const label = React.Children.toArray(node.props.children).join('');
        out.push({ value: String(node.props.value ?? label), label, disabled: Boolean(node.props.disabled) });
      }
    });
  walk(children);
  return out;
}

const textOf = (className = '') =>
  className
    .split(/\s+/)
    .filter((c) => /^(text-(xs|sm|base|\[\d)|font-)/.test(c))
    .join(' ');

export default function AppSelect({
  value,
  defaultValue,
  onChange,
  children,
  className = '',
  disabled = false,
  required = false,
  id,
  name,
  title,
  'aria-label': ariaLabel,
  onBlur,
}) {
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState(defaultValue ?? '');
  const [pos, setPos] = useState(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const options = readOptions(children);
  const current = String(value !== undefined ? value ?? '' : own);
  const picked = options.find((o) => o.value === current) || (current === '' ? options[0] : null);

  useLayoutEffect(() => {
    if (!open) return;
    const r = buttonRef.current?.getBoundingClientRect();
    if (!r) return;
    const height = Math.min(288, options.length * 30 + 10);
    const below = r.bottom + 6 + height <= window.innerHeight;
    setPos({
      top: below ? r.bottom + 6 : Math.max(8, r.top - 6 - height),
      left: Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, 160) - 8)),
      minWidth: r.width,
    });
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => {
      if (!listRef.current?.contains(e.target) && !buttonRef.current?.contains(e.target)) setOpen(false);
    };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    const scroll = (e) => !listRef.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    window.addEventListener('resize', esc);
    window.addEventListener('scroll', scroll, true);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('resize', esc);
      window.removeEventListener('scroll', scroll, true);
    };
  }, [open]);

  const pick = (next) => {
    setOpen(false);
    if (value === undefined) setOwn(next);
    const target = { value: next, name, id };
    onChange?.({ target, currentTarget: target, preventDefault() {}, stopPropagation() {} });
    onBlur?.({ target });
  };

  const customArrow = /\bappearance-none\b/.test(className); // the page draws its own chevron next to it
  const textCls = textOf(className);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        title={title}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel ? `${ariaLabel}: ${picked?.label ?? ''}` : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`${className} ${/(^|\s)(w-|flex-1)/.test(className) ? 'flex' : 'inline-flex'} items-center justify-between gap-2 text-left cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
          open ? '!border-[#F4510B] ring-2 ring-[#F4510B20]' : ''
        }`}
      >
        <span className="truncate">{picked?.label ?? ''}</span>
        {!customArrow && (
          <ChevronDown className={`w-3.5 h-3.5 shrink-0 text-[#172B50]/50 transition-transform ${open ? 'rotate-180' : ''}`} />
        )}
      </button>
      {/* Hidden select after the button: a click on the field's label lands on the button (our list), never on
          the browser's list. It keeps the form's "required" check and the options for tests. */}
      <select
        id={id}
        name={name}
        tabIndex={-1}
        aria-label={ariaLabel}
        required={required}
        disabled={disabled}
        value={current}
        onChange={(e) => pick(e.target.value)}
        className="sr-only"
      >
        {children}
      </select>
      {open &&
        createPortal(
          <ul
            ref={listRef}
            role="listbox"
            aria-label={ariaLabel}
            style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, minWidth: pos?.minWidth, zIndex: 90 }}
            className="w-max max-w-[320px] max-h-72 overflow-y-auto bg-white rounded-xl border border-[#172B5014] shadow-[0_12px_32px_rgba(23,43,80,0.14)] p-1 animate-in fade-in zoom-in-95 duration-100"
          >
            {options.map((o) => {
              const on = o.value === picked?.value;
              return (
                <li key={o.value}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={on}
                    disabled={o.disabled}
                    onClick={() => pick(o.value)}
                    className={`w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-left ${textCls || 'text-xs'} cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      on ? 'bg-[#FFF4E8] !text-[#F4510B] !font-bold' : 'text-[#172B50] font-semibold hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <span className="truncate">{o.label}</span>
                    {on && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                </li>
              );
            })}
          </ul>,
          document.body,
        )}
    </>
  );
}
