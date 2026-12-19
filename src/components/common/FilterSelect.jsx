// A filter dropdown in the app's style, in place of the browser's own select: an icon, the chosen label and a
// rounded list with the chosen option ticked. Closes on a pick, a click outside or Escape.
import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

/** `options`: [{ value, label }]. `onChange(value)` reports a pick. */
export default function FilterSelect({ value, onChange, options, icon: Icon, ariaLabel }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const current = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => !boxRef.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div ref={boxRef} className="relative inline-flex">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-2 pl-3 pr-2.5 py-2 text-xs font-bold bg-[#F8FAFC] text-[#172B50] border rounded-xl cursor-pointer transition-colors ${
          open ? 'border-[#F4510B] ring-2 ring-[#F4510B20]' : 'border-[#172B5018] hover:border-[#F4510B50]'
        }`}
      >
        {Icon && <Icon className="w-3.5 h-3.5 text-[#F4510B] shrink-0" />}
        <span className="whitespace-nowrap">{current?.label}</span>
        <ChevronDown className={`w-3 h-3 text-[#172B50]/50 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 top-full mt-1.5 z-50 min-w-full w-max max-w-[280px] max-h-72 overflow-y-auto bg-white rounded-xl border border-[#172B5014] shadow-[0_12px_32px_rgba(23,43,80,0.14)] p-1 animate-in fade-in zoom-in-95 duration-100"
        >
          {options.map((o) => {
            const picked = o.value === current?.value;
            return (
              <li key={o.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={picked}
                  onClick={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-left text-xs cursor-pointer transition-colors ${
                    picked ? 'bg-[#FFF4E8] text-[#F4510B] font-bold' : 'text-[#172B50] font-semibold hover:bg-[#F8FAFC]'
                  }`}
                >
                  <span className="truncate">{o.label}</span>
                  {picked && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
