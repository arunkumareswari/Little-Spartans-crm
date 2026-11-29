import { useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode } from 'react';

export const inputClass =
  'min-h-tap w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 placeholder:text-slate-500 focus-visible:border-brand-600 aria-[invalid=true]:border-red-700';

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  /** Rendered inside the input box on the right (e.g. a show-password button). */
  trailing?: ReactNode;
  /** Focus on mount, but only with a mouse/trackpad: on phones it would pop the keyboard unasked. */
  focusOnMountDesktop?: boolean;
}

/** Label + input + hint + inline error, wired together for screen readers. */
export function Field({ label, error, hint, trailing, focusOnMountDesktop, className = '', ...input }: FieldProps) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusOnMountDesktop && window.matchMedia?.('(pointer: fine)').matches) ref.current?.focus();
  }, [focusOnMountDesktop]);
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium text-navy-900">
        {label}
      </label>
      <div className="relative">
        <input
          ref={ref}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`${inputClass} ${trailing ? 'pr-12' : ''} ${className}`}
          {...input}
        />
        {trailing && <div className="absolute inset-y-0 right-0 flex items-center">{trailing}</div>}
      </div>
      {hint && !error && <p id={`${id}-hint`} className="mt-1 text-sm text-slate-600">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="mt-1 text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}
