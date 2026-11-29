import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { Field } from './Field';

type Props = Omit<React.ComponentProps<typeof Field>, 'type' | 'trailing'>;

/** Password input with a show/hide toggle (paste is allowed so password managers work). */
export function PasswordField(props: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <Field
      {...props}
      type={visible ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="flex h-11 w-12 items-center justify-center rounded-r-xl text-slate-600 hover:text-navy-900"
        >
          {visible ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
        </button>
      }
    />
  );
}
