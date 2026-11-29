import { dayLabel } from '../../lib/dates';

/** Toggle chips for Mon–Sun. 44px targets; selection is shown by shape (check mark) as well as colour. */
export function DayChips({ value, onChange, error }: { value: number[]; onChange: (days: number[]) => void; error?: string | undefined }) {
  const toggle = (day: number) => onChange(value.includes(day) ? value.filter((d) => d !== day) : [...value, day].sort((a, b) => a - b));
  return (
    <fieldset>
      <legend className="mb-1 font-medium text-navy-900">Days</legend>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Days of the week">
        {[1, 2, 3, 4, 5, 6, 7].map((day) => {
          const on = value.includes(day);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(day)}
              className={`min-h-tap min-w-[3.25rem] rounded-xl border px-3 text-sm font-semibold transition-colors duration-150 ${on ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white text-navy-900 hover:bg-slate-50'}`}
            >
              {on && <span aria-hidden="true">✓ </span>}
              {dayLabel(day)}
            </button>
          );
        })}
      </div>
      {error && <p role="alert" className="mt-1 text-sm font-medium text-red-700">{error}</p>}
    </fieldset>
  );
}
