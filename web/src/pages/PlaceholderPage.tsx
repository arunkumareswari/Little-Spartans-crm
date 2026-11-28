import { Hammer } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import type { NavItem } from '../config/navigation';

/** Honest placeholder for modules not built yet: what is coming and which requirements it covers. */
export default function PlaceholderPage({ item }: { item: NavItem }) {
  return (
    <>
      <PageHeader title={item.label} description={item.summary} />
      <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-6">
        <Hammer className="h-8 w-8 text-brand-600" aria-hidden="true" />
        <p className="font-semibold text-navy-900">This module is being built.</p>
        <p className="text-slate-700">
          Requirements covered: <span className="font-mono text-sm">{item.requirements.join(', ')}</span>
        </p>
      </div>
    </>
  );
}
