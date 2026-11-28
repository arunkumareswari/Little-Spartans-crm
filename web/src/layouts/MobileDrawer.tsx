import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
  tone: 'dark' | 'light';
  children: ReactNode;
}

/** Accessible slide-in menu for small screens: modal dialog, Escape to close, focus moved inside. */
export function MobileDrawer({ open, onClose, tone, children }: MobileDrawerProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      previous?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 overscroll-contain lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <div className="absolute inset-0 bg-navy-900/50" onClick={onClose} aria-hidden="true" />
      <div className={`absolute inset-y-0 left-0 w-[85%] max-w-xs overflow-y-auto overscroll-contain shadow-xl ${tone === 'dark' ? 'bg-navy-900' : 'bg-white'}`}>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close menu"
          className={`absolute right-2 top-3 flex h-11 w-11 items-center justify-center rounded-xl ${tone === 'dark' ? 'text-white hover:bg-white/10' : 'text-navy-900 hover:bg-slate-100'}`}
        >
          <X className="h-6 w-6" aria-hidden="true" />
        </button>
        {children}
      </div>
    </div>
  );
}
