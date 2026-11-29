import { Plus } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { Spinner } from '../../components/ui/Spinner';
import { EmptyState, ErrorState } from '../../components/ui/States';
import { hasPermission, useCurrentUser } from '../auth/api';
import { useKids, useKidSummary, type KidFilters, type KidFlag, type Phase } from './api';
import { EnrolKidDialog } from './EnrolKidDialog';
import { KidCard, KidsListHeader } from './KidCard';
import { KidsFilters } from './KidsFilters';
import { KidsKpis } from './KidsKpis';

const KEYS = ['centerId', 'programId', 'phase', 'flag'] as const;

/** Filters live in the URL, so a filtered view can be shared and Back works. */
function useUrlFilters() {
  const [params, setParams] = useSearchParams();
  const filters: KidFilters = {
    ...(params.get('centerId') ? { centerId: params.get('centerId')! } : {}),
    ...(params.get('programId') ? { programId: params.get('programId')! } : {}),
    ...(params.get('phase') ? { phase: params.get('phase') as Phase } : {}),
    ...(params.get('flag') ? { flag: params.get('flag') as KidFlag } : {}),
    page: Number(params.get('page')) || 1,
  };
  const change = (patch: Partial<KidFilters>) => {
    const next = new URLSearchParams(params);
    for (const key of KEYS) if (key in patch) (patch[key] ? next.set(key, patch[key]!) : next.delete(key));
    if (patch.page) next.set('page', String(patch.page)); else next.delete('page');
    setParams(next, { replace: true });
  };
  return { filters, change };
}

export function KidsListPage() {
  const { filters, change } = useUrlFilters();
  const [search, setSearch] = useState('');
  const deferred = useDeferredValue(search.trim());
  const [enrolOpen, setEnrolOpen] = useState(false);
  const { data: user } = useCurrentUser();
  const query = { ...filters, ...(deferred ? { search: deferred } : {}) };
  const kids = useKids(query);
  const summary = useKidSummary({ search: query.search, centerId: filters.centerId, programId: filters.programId });
  const canEnrol = hasPermission(user, 'enrolment:write');
  const pages = kids.data ? Math.max(1, Math.ceil(kids.data.total / kids.data.limit)) : 1;
  const filtered = Boolean(deferred || filters.centerId || filters.programId || filters.phase || filters.flag);

  return (
    <>
      <PageHeader
        title="Kids"
        description="Every kid with their parents and enrolments. Find a kid, check sessions left and the end date, renew or withdraw."
        actions={canEnrol && <Button onClick={() => setEnrolOpen(true)}><Plus className="h-5 w-5" aria-hidden="true" /> Enrol New Kid</Button>}
      />
      <KidsKpis summary={summary.data} filters={filters} onChange={change} />
      <KidsFilters filters={filters} search={search} onSearch={setSearch} onChange={change} />

      {kids.isLoading && <Spinner />}
      {kids.isError && <ErrorState error={kids.error} onRetry={() => void kids.refetch()} />}
      {kids.data && kids.data.items.length === 0 && (
        <EmptyState title={filtered ? 'No kids match these filters' : 'No kids yet'}>
          {!filtered && canEnrol ? 'Use Enrol New Kid when a parent has signed the consent form.' : null}
        </EmptyState>
      )}
      {kids.data && kids.data.items.length > 0 && (
        <>
          <p className="mb-2 text-sm text-slate-600" role="status">{kids.data.total} {kids.data.total === 1 ? 'kid' : 'kids'}</p>
          <KidsListHeader />
          <ul className="space-y-3">{kids.data.items.map((k) => <KidCard key={k.id} kid={k} />)}</ul>
          {pages > 1 && (
            <nav className="mt-5 flex items-center justify-between" aria-label="Pages">
              <Button variant="secondary" disabled={kids.data.page <= 1} onClick={() => change({ ...filters, page: kids.data.page - 1 })}>Previous</Button>
              <span className="text-slate-700">Page {kids.data.page} of {pages}</span>
              <Button variant="secondary" disabled={kids.data.page >= pages} onClick={() => change({ ...filters, page: kids.data.page + 1 })}>Next</Button>
            </nav>
          )}
        </>
      )}
      <EnrolKidDialog open={enrolOpen} onClose={() => setEnrolOpen(false)} />
    </>
  );
}
