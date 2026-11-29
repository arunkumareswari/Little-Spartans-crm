import { CalendarDays, Plus, RefreshCcw } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { formatDateMedium } from '../../lib/dates';
import type { EnrolmentView, KidDetail } from './api';
import { PHASE_LABEL } from './format';
import { RenewDialog } from './RenewDialog';
import { WithdrawDialog } from './WithdrawDialog';

const PHASE_STYLE = { RUNNING: 'bg-emerald-50 text-emerald-950', UPCOMING: 'bg-sky-50 text-sky-950', ENDED: 'bg-slate-100 text-slate-700', WITHDRAWN: 'bg-slate-100 text-slate-700' } as const;

function EnrolmentCard({ e, canWrite, onRenew, onWithdraw }: { e: EnrolmentView; canWrite: boolean; onRenew: () => void; onWithdraw: () => void }) {
  const live = e.phase === 'RUNNING' || e.phase === 'UPCOMING';
  const renewable = e.phase !== 'WITHDRAWN' && !e.renewedById;
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold">{e.program.name}</h3>
          <p className="text-sm text-slate-600">{e.center.name} · {e.batch.name} · Term {e.termNo}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${e.endingSoon ? 'bg-red-50 text-red-950' : PHASE_STYLE[e.phase]}`}>{e.endingSoon ? 'Ending soon' : PHASE_LABEL[e.phase]}</span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        <div><dt className="text-sm text-slate-600">Sessions left</dt><dd className="text-lg font-bold">{e.sessionsLeft === null ? '–' : `${e.sessionsLeft} of ${e.sessionsTotal}`}</dd></div>
        <div><dt className="text-sm text-slate-600">First session</dt><dd className="font-medium">{formatDateMedium(e.firstSessionDate)}</dd></div>
        <div><dt className="text-sm text-slate-600">{e.phase === 'WITHDRAWN' ? 'Withdrawn on' : 'Ends (re-enrol by)'}</dt><dd className={`font-medium ${e.endingSoon ? 'text-red-800' : ''}`}>{formatDateMedium(e.withdrawnOn ?? e.endDate)}</dd></div>
        {e.paymentNote && <div><dt className="text-sm text-slate-600">Payment note</dt><dd className="font-medium">{e.paymentNote}</dd></div>}
      </dl>
      {e.ageBandOverrideReason && <p className="mt-2 text-sm text-amber-900">Outside the age band: {e.ageBandOverrideReason}</p>}
      {e.withdrawReason && <p className="mt-2 text-sm text-slate-700">Reason: {e.withdrawReason}</p>}
      {canWrite && (live || renewable) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {renewable && <Button aria-label={`Renew ${e.program.name}`} onClick={onRenew}><RefreshCcw className="h-4 w-4" aria-hidden="true" /> Renew</Button>}
          {live && <Button variant="secondary" aria-label={`Withdraw ${e.program.name} enrolment`} onClick={onWithdraw}>Withdraw</Button>}
        </div>
      )}
    </Card>
  );
}

export function EnrolmentsSection({ kid, canWrite }: { kid: KidDetail; canWrite: boolean }) {
  const [renew, setRenew] = useState<{ open: boolean; from: EnrolmentView | null }>({ open: false, from: null });
  const [withdrawing, setWithdrawing] = useState<EnrolmentView | null>(null);
  return (
    <section aria-labelledby="kid-enrolments">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="kid-enrolments" className="flex items-center gap-2 text-xl font-bold"><CalendarDays className="h-5 w-5" aria-hidden="true" /> Enrolments</h2>
        {canWrite && <Button variant="secondary" onClick={() => setRenew({ open: true, from: null })}><Plus className="h-4 w-4" aria-hidden="true" /> Add Program</Button>}
      </div>
      <div className="space-y-3">
        {kid.enrolments.map((e) => <EnrolmentCard key={e.id} e={e} canWrite={canWrite} onRenew={() => setRenew({ open: true, from: e })} onWithdraw={() => setWithdrawing(e)} />)}
      </div>
      <RenewDialog open={renew.open} kid={kid} renewing={renew.from} onClose={() => setRenew((r) => ({ ...r, open: false }))} />
      <WithdrawDialog enrolment={withdrawing} onClose={() => setWithdrawing(null)} />
    </section>
  );
}
