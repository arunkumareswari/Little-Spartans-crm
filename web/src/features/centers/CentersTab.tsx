import { MapPin, Phone, Plus, Search } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Spinner } from '../../components/ui/Spinner';
import { EmptyState, ErrorState } from '../../components/ui/States';
import { hasPermission, useCurrentUser } from '../auth/api';
import { useCenters, type VenueType } from './api';
import { CenterFormDialog } from './CenterFormDialog';

const VENUE_LABEL: Record<VenueType, string> = { INDOOR: 'Indoor', OUTDOOR: 'Outdoor', MIXED: 'Indoor + outdoor' };

export function CentersTab() {
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search.trim());
  const [formOpen, setFormOpen] = useState(false);
  const { data: user } = useCurrentUser();
  const centers = useCenters({ search: deferredSearch || undefined });
  const canEdit = hasPermission(user, 'master:write');

  return (
    <section aria-labelledby="centres-heading">
      <h2 id="centres-heading" className="sr-only">Centres</h2>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
          <label htmlFor="centre-search" className="sr-only">Search centres</label>
          <input
            id="centre-search"
            type="search"
            placeholder="Search centres…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-h-tap w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-base"
          />
        </div>
        {canEdit && (
          <Button onClick={() => setFormOpen(true)}>
            <Plus className="h-5 w-5" aria-hidden="true" /> Add Centre
          </Button>
        )}
      </div>

      {centers.isLoading && <Spinner />}
      {centers.isError && <ErrorState error={centers.error} onRetry={() => void centers.refetch()} />}
      {centers.data && centers.data.items.length === 0 && (
        <EmptyState title={deferredSearch ? 'No centres match your search' : 'No centres yet'}>
          {canEdit && !deferredSearch ? 'Add your first centre to start creating batches.' : null}
        </EmptyState>
      )}

      {centers.data && centers.data.items.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {centers.data.items.map((c) => (
            <li key={c.id}>
              <Card className="h-full">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-lg font-bold">{c.name}</h3>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-navy-800">{VENUE_LABEL[c.venueType]}</span>
                </div>
                <p className="mt-2 flex gap-2 text-slate-700">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                  <span>{c.address}</span>
                </p>
                {c.venueManagerName && (
                  <p className="mt-2 flex gap-2 text-sm text-slate-700">
                    <Phone className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    <span>
                      {c.venueManagerName}
                      {c.venueManagerPhone && (
                        <> · <a className="font-medium text-brand-600 underline-offset-2 hover:underline" href={`tel:${c.venueManagerPhone}`}>{c.venueManagerPhone}</a></>
                      )}
                    </span>
                  </p>
                )}
                {c.status === 'INACTIVE' && <p className="mt-3 text-sm font-semibold text-slate-600">Inactive</p>}
              </Card>
            </li>
          ))}
        </ul>
      )}

      <CenterFormDialog open={formOpen} onClose={() => setFormOpen(false)} />
    </section>
  );
}
