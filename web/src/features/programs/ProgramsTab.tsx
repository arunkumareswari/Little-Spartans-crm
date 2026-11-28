import { Card } from '../../components/ui/Card';
import { Spinner } from '../../components/ui/Spinner';
import { EmptyState, ErrorState } from '../../components/ui/States';
import { FAMILY_LABEL, monthsToYears, useProgramsList, type ProgramFamily } from './api';

const FAMILY_ACCENT: Record<ProgramFamily, string> = {
  MULTI_SPORTS: 'bg-brand-100 text-brand-700',
  GYMNASTICS: 'bg-violet-100 text-violet-800',
  YOGA: 'bg-emerald-100 text-emerald-800',
  JUDO: 'bg-sky-100 text-sky-800',
};

/** Program master (CLS-03): name, age band and term. Editing comes with the batches module. */
export function ProgramsTab() {
  const programs = useProgramsList();

  if (programs.isLoading) return <Spinner />;
  if (programs.isError) return <ErrorState error={programs.error} onRetry={() => void programs.refetch()} />;
  if (!programs.data?.items.length) return <EmptyState title="No programs yet" />;

  return (
    <section aria-labelledby="programs-heading">
      <h2 id="programs-heading" className="sr-only">Programs</h2>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {programs.data.items.map((p) => (
          <li key={p.id}>
            <Card className="h-full">
              <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${FAMILY_ACCENT[p.family]}`}>
                {FAMILY_LABEL[p.family]}
              </span>
              <h3 className="mt-2 text-lg font-bold">{p.name}</h3>
              <p className="mt-1 font-medium text-navy-800">
                Ages {monthsToYears(p.minAgeMonths)}–{monthsToYears(p.maxAgeMonths)} years
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {p.defaultSessionsTotal} sessions · {p.termWeeks} weeks
              </p>
              {p.descriptionMd && <p className="mt-3 text-slate-700">{p.descriptionMd}</p>}
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
