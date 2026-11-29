import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Narrower dialog for simple confirmations. */
  size?: 'sm' | 'md';
}

/**
 * Accessible modal: bottom sheet on phones, centered card on larger screens.
 * Escape closes it, focus moves inside and returns to the trigger on close.
 */
export function Dialog({ open, title, onClose, children, size = 'md' }: DialogProps) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>('input, select, textarea, button:not([data-close])')?.focus();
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
    <div className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-navy-900/50" onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        className={`relative max-h-[90vh] w-full overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-6 sm:rounded-3xl ${size === 'sm' ? 'sm:max-w-md' : 'sm:max-w-lg'}`}
      >
        <div className="mb-4 flex items-start justify-between gap-2">
          <h2 className="text-xl font-bold">{title}</h2>
          <button type="button" data-close onClick={onClose} aria-label="Close" className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-slate-100">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
