import { useId, type ReactNode, type SelectHTMLAttributes } from 'react';
import { inputClass } from './Field';

interface Props extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  children: ReactNode;
}

/** Native select with a label, hint and inline error. Explicit colours keep it readable in dark OS themes. */
export function SelectField({ label, error, hint, className = '', children, ...select }: Props) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium text-navy-900">{label}</label>
      <select id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy} className={`${inputClass} bg-white text-navy-900 ${className}`} {...select}>
        {children}
      </select>
      {hint && !error && <p id={`${id}-hint`} className="mt-1 text-sm text-slate-600">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="mt-1 text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}
