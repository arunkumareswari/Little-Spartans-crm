import type { KidFilters, KidSummary } from './api';

interface Props {
  summary: KidSummary | undefined;
  filters: KidFilters;
  onChange: (patch: Partial<KidFilters>) => void;
}

/** Three real counts that each need a decision. A card is also a filter: tap to show those kids, tap again to clear. */
export function KidsKpis({ summary, filters, onChange }: Props) {
  const cards = [
    { label: 'Running', value: summary?.running, on: filters.phase === 'RUNNING' && !filters.flag, patch: { phase: 'RUNNING', flag: undefined } as Partial<KidFilters> },
    { label: 'Ending in 14 days', value: summary?.endingSoon, on: filters.flag === 'endingSoon', patch: { flag: 'endingSoon', phase: undefined } as Partial<KidFilters> },
    { label: 'Starting soon', value: summary?.upcoming, on: filters.phase === 'UPCOMING' && !filters.flag, patch: { phase: 'UPCOMING', flag: undefined } as Partial<KidFilters> },
  ];
  return (
    <div className="mb-5 grid grid-cols-3 gap-2 sm:gap-4">
      {cards.map((c) => (
        <button
          key={c.label} type="button" aria-pressed={c.on}
          onClick={() => onChange(c.on ? { phase: undefined, flag: undefined } : c.patch)}
          className={`rounded-2xl border p-3 text-left shadow-sm sm:p-4 ${c.on ? 'border-brand-600 bg-brand-50' : 'border-slate-200 bg-white hover:border-slate-300'}`}
        >
          <span className="block text-2xl font-bold text-navy-900 sm:text-3xl">{c.value ?? '–'}</span>
          <span className="block text-sm font-medium text-slate-700">{c.label}</span>
        </button>
      ))}
    </div>
  );
}
