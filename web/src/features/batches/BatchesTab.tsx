import { CalendarDays, Clock, Pencil, Plus, Users } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { SelectField } from '../../components/ui/SelectField';
import { Spinner } from '../../components/ui/Spinner';
import { EmptyState, ErrorState } from '../../components/ui/States';
import { daysLabel, formatClockRange, formatDateMedium } from '../../lib/dates';
import { hasPermission, useCurrentUser } from '../auth/api';
import { useCenters } from '../centers/api';
import { ConfirmChangeDialog } from '../users/ConfirmChangeDialog';
import { monthsToYears } from '../programs/api';
import { useBatches, useCloseBatch, type Batch, type BatchStatus } from './api';
import { BatchFormDialog } from './BatchFormDialog';
import { groupBatchesByCentre } from './grouping';

function BatchCard({ batch, canEdit, onEdit, onClose }: { batch: Batch; canEdit: boolean; onEdit: () => void; onClose: () => void }) {
  const closed = batch.status === 'CLOSED';
  return (
    <Card className={closed ? 'bg-slate-50' : ''}>
      <div className="flex items-start justify-between gap-2">
        <h4 className="min-w-0 text-lg font-bold text-navy-900">{batch.name}</h4>
        {closed && <span className="shrink-0 rounded-full bg-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-800">Closed</span>}
      </div>
      <p className="mt-1 font-medium text-navy-800">
        {batch.program.name} · {monthsToYears(batch.program.minAgeMonths)}–{monthsToYears(batch.program.maxAgeMonths)} years
      </p>
      <dl className="mt-3 space-y-1.5 text-slate-700">
        <div className="flex items-center gap-2"><CalendarDays className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" /><dt className="sr-only">Days</dt><dd>{daysLabel(batch.daysOfWeek)}</dd></div>
        <div className="flex items-center gap-2"><Clock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" /><dt className="sr-only">Time</dt><dd>{formatClockRange(batch.startTime, batch.endTime)}</dd></div>
        <div className="flex items-center gap-2"><Users className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" /><dt className="sr-only">Capacity</dt><dd>{batch.capacity} kids per session</dd></div>
      </dl>
      <p className="mt-3 text-sm text-slate-600">
        {closed ? 'No upcoming sessions' : `${batch.upcomingSessions} upcoming sessions`} · {batch.validTo ? `${formatDateMedium(batch.validFrom)} to ${formatDateMedium(batch.validTo)}` : `from ${formatDateMedium(batch.validFrom)}`}
      </p>
      {canEdit && !closed && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={onEdit}><Pencil className="h-4 w-4" aria-hidden="true" /> Edit</Button>
          <Button variant="ghost" onClick={onClose}>Close Batch</Button>
        </div>
      )}
    </Card>
  );
}

/** Admin → Classes → Batches (CLS-02). */
export function BatchesTab() {
  const [centerId, setCenterId] = useState('');
  const [view, setView] = useState<Extract<BatchStatus, 'ACTIVE' | 'CLOSED'>>('ACTIVE');
  const [form, setForm] = useState<{ open: boolean; batch: Batch | null }>({ open: false, batch: null });
  const [closing, setClosing] = useState<Batch | null>(null);
  const { data: user } = useCurrentUser();
  const canEdit = hasPermission(user, 'master:write');
  const centers = useCenters({});
  const batches = useBatches({ ...(centerId ? { centerId } : {}), ...(view === 'CLOSED' ? { status: 'CLOSED' as const } : {}) });
  const close = useCloseBatch();
  const groups = groupBatchesByCentre(batches.data?.items ?? []);

  return (
    <section aria-labelledby="batches-heading">
      <h2 id="batches-heading" className="sr-only">Batches</h2>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="sm:w-56">
            <SelectField label="Centre" name="centre" value={centerId} onChange={(e) => setCenterId(e.target.value)}>
              <option value="">All centres</option>
              {centers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </SelectField>
          </div>
          <div role="group" aria-label="Show" className="flex gap-1 rounded-2xl bg-white p-1 shadow-sm">
            {(['ACTIVE', 'CLOSED'] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
                className={`min-h-tap rounded-xl px-4 font-semibold ${view === v ? 'bg-navy-900 text-white' : 'text-navy-800 hover:bg-slate-100'}`}>
                {v === 'ACTIVE' ? 'Open' : 'Closed'}
              </button>
            ))}
          </div>
        </div>
        {canEdit && <Button onClick={() => setForm({ open: true, batch: null })}><Plus className="h-5 w-5" aria-hidden="true" /> Add Batch</Button>}
      </div>

      {batches.isLoading && <Spinner />}
      {batches.isError && <ErrorState error={batches.error} onRetry={() => void batches.refetch()} />}
      {batches.data && groups.length === 0 && (
        <EmptyState title={view === 'CLOSED' ? 'No closed batches' : 'No batches yet'}>
          {canEdit && view === 'ACTIVE' ? 'Add a batch to create its weekly sessions.' : null}
        </EmptyState>
      )}

      <div className="space-y-8">
        {groups.map((group) => (
          <div key={group.centerId}>
            <h3 className="mb-3 text-xl font-bold">{group.centerName}</h3>
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {group.batches.map((b) => (
                <li key={b.id}><BatchCard batch={b} canEdit={canEdit} onEdit={() => setForm({ open: true, batch: b })} onClose={() => { close.reset(); setClosing(b); }} /></li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <BatchFormDialog open={form.open} batch={form.batch} onClose={() => setForm({ open: false, batch: null })} />
      {closing && (
        <ConfirmChangeDialog
          open
          title="Close batch"
          description={`${closing.name} will stop running. Its future sessions are removed; today’s session stays. This cannot be undone.`}
          confirmLabel="Close Batch"
          danger
          pending={close.isPending}
          error={close.error}
          onConfirm={(reason) => close.mutate({ id: closing.id, reason }, { onSuccess: () => setClosing(null) })}
          onClose={() => setClosing(null)}
        />
      )}
    </section>
  );
}
