import { Eye, EyeOff, type LucideIcon } from 'lucide-react';
import { useId, useState, type InputHTMLAttributes } from 'react';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type'> {
  label: string;
  icon: LucideIcon;
  /** Adds the show/hide eye. */
  secret?: boolean;
  type?: string;
  error?: string | undefined;
}

/** Input with a leading icon and a screen-reader label (the placeholder alone is not a label). 44px high for phones. */
export function IconInput({ label, icon: Icon, secret, type = 'text', error, className = '', ...input }: Props) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="sr-only">{label}</label>
      <div className={`flex min-h-tap items-center rounded-xl border bg-white px-3.5 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/40 ${error ? 'border-red-700' : 'border-slate-300'}`}>
        <Icon className="mr-2.5 h-4 w-4 shrink-0 text-navy-800" aria-hidden="true" />
        <input
          id={id} type={secret ? (shown ? 'text' : 'password') : type} aria-invalid={error ? true : undefined}
          className={`w-full bg-transparent py-2 text-base text-navy-900 placeholder:text-[13px] placeholder:text-[#7B8BA5] focus-visible:ring-0 focus-visible:ring-offset-0 ${className}`} {...input}
        />
        {secret && (
          <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} className="-mr-2 ml-1 flex h-11 w-11 shrink-0 items-center justify-center text-slate-600 hover:text-navy-900">
            {shown ? <EyeOff className="h-4 w-4 text-brand-600" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-1 text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}
