import { CalendarOff, CloudRain, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Spinner } from '../../components/ui/Spinner';
import { EmptyState, ErrorState } from '../../components/ui/States';
import { addDays, formatDateMedium, formatDateShort, todayIst } from '../../lib/dates';
import { hasPermission, useCurrentUser } from '../auth/api';
import { ConfirmChangeDialog } from '../users/ConfirmChangeDialog';
import { REASON_LABEL, useHolidays, useRemoveHoliday, type Holiday } from './api';
import { DeclareHolidayDialog } from './DeclareHolidayDialog';

const scopeLabel = (h: Holiday) => (h.scope === 'GLOBAL' ? 'All centres' : h.scope === 'CENTER' ? (h.center?.name ?? 'One centre') : `${h.batch?.name ?? 'One batch'}`);

/** Admin → Classes → Holidays: upcoming holidays; declare and remove (MSG-02). */
export function HolidaysTab() {
  const today = todayIst();
  const { data: user } = useCurrentUser();
  const canEdit = hasPermission(user, 'master:write');
  const holidays = useHolidays({ from: today, to: addDays(today, 365) });
  const remove = useRemoveHoliday();
  const [declareOpen, setDeclareOpen] = useState(false);
  const [removing, setRemoving] = useState<Holiday | null>(null);

  return (
    <section aria-labelledby="holidays-heading">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="holidays-heading" className="text-xl font-bold">Upcoming holidays</h2>
        {canEdit && <Button onClick={() => setDeclareOpen(true)}><Plus className="h-5 w-5" aria-hidden="true" /> Declare Holiday</Button>}
      </div>

      {holidays.isLoading && <Spinner />}
      {holidays.isError && <ErrorState error={holidays.error} onRetry={() => void holidays.refetch()} />}
      {holidays.data && holidays.data.items.length === 0 && (
        <EmptyState title="No upcoming holidays">{canEdit ? 'Declare a holiday and the sessions on those days are marked automatically.' : null}</EmptyState>
      )}

      {holidays.data && holidays.data.items.length > 0 && (
        <ul className="space-y-3">
          {holidays.data.items.map((h) => {
            const Icon = h.reason === 'RAIN' ? CloudRain : CalendarOff;
            return (
              <li key={h.id}>
                <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-lg font-bold text-navy-900">
                      <Icon className="h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                      {h.dateFrom === h.dateTo ? formatDateShort(h.dateFrom) : `${formatDateShort(h.dateFrom)} to ${formatDateShort(h.dateTo)}`}
                    </p>
                    <p className="text-slate-700">{REASON_LABEL[h.reason]} · {scopeLabel(h)}{h.note ? ` · ${h.note}` : ''}</p>
                    <p className="text-sm text-slate-600">{formatDateMedium(h.dateFrom)}</p>
                  </div>
                  {canEdit && <Button variant="secondary" onClick={() => { remove.reset(); setRemoving(h); }}>Remove</Button>}
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <DeclareHolidayDialog open={declareOpen} onClose={() => setDeclareOpen(false)} />
      {removing && (
        <ConfirmChangeDialog
          open
          title="Remove holiday"
          description={`Sessions marked for ${formatDateShort(removing.dateFrom)} return to normal, unless another holiday still covers them.`}
          confirmLabel="Remove Holiday"
          danger
          pending={remove.isPending}
          error={remove.error}
          onConfirm={(reason) => remove.mutate({ id: removing.id, reason }, { onSuccess: () => setRemoving(null) })}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}
