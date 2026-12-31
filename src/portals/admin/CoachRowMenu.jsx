import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';

/** The three dots of a table row. The list opens on the page body, so the table cannot cut it off. */
export default function CoachRowMenu({ label, items }) {
  const [at, setAt] = useState(null);
  useEffect(() => {
    if (!at) return undefined;
    const close = () => setAt(null);
    const onKey = (e) => e.key === 'Escape' && close();
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [at]);
  const toggle = (e) => {
    e.stopPropagation();
    const box = e.currentTarget.getBoundingClientRect();
    const height = items.length * 36 + 12;
    const up = box.bottom + height > window.innerHeight;
    setAt(at ? null : { top: up ? box.top - height : box.bottom + 4, right: window.innerWidth - box.right });
  };
  return (
    <>
      <button type="button" onClick={toggle} aria-label={label} aria-haspopup="menu" aria-expanded={Boolean(at)} className="p-1.5 text-[#172B50] hover:text-[#F4510B] cursor-pointer">
        <MoreVertical className="w-4 h-4" />
      </button>
      {at && createPortal(
        <div role="menu" style={at} className="fixed z-[70] min-w-40 bg-white rounded-xl border border-[#172B501A] shadow-xl py-1.5">
          {items.map(({ text, icon: Icon, onClick, danger }) => (
            <button key={text} type="button" role="menuitem" onClick={onClick} className={`w-full h-9 px-3.5 flex items-center gap-2.5 text-xs font-bold text-left cursor-pointer ${danger ? 'text-red-600 hover:bg-red-50' : 'text-[#172B50] hover:bg-[#FFF4E8]'}`}>
              <Icon className="w-3.5 h-3.5" />
              <span>{text}</span>
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
