import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { formatDateMedium } from '../../lib/dates';
import { ConfirmChangeDialog } from '../users/ConfirmChangeDialog';
import { useRecordConsent, useWithdrawConsent, type ConsentPurpose, type ConsentView, type KidDetail } from './api';
import { CONSENT_LABEL } from './format';

const ALL: ConsentPurpose[] = ['DATA_PROCESSING', 'PHOTO_VIDEO_CAPTURE', 'WHATSAPP_UTILITY'];
const day = (iso: string) => iso.slice(0, 10);

/** Consents (DPDP Act 2023): recorded from the signed paper form, never deleted, only withdrawn. */
export function ConsentsSection({ kid, canWrite }: { kid: KidDetail; canWrite: boolean }) {
  const [withdrawing, setWithdrawing] = useState<ConsentView | null>(null);
  const withdraw = useWithdrawConsent();
  const record = useRecordConsent();
  const missing = ALL.filter((p) => !kid.consents.some((c) => c.purpose === p && !c.withdrawnAt));

  return (
    <section aria-labelledby="kid-consents">
      <h2 id="kid-consents" className="mb-3 flex items-center gap-2 text-xl font-bold"><ShieldCheck className="h-5 w-5" aria-hidden="true" /> Consents</h2>
      <Card>
        <ul className="divide-y divide-slate-100">
          {kid.consents.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0">
              <div>
                <p className="font-medium text-navy-900">{CONSENT_LABEL[c.purpose]}</p>
                <p className="text-sm text-slate-600">
                  {c.withdrawnAt ? `Withdrawn ${formatDateMedium(day(c.withdrawnAt))}` : `Given ${formatDateMedium(day(c.grantedAt))}`} · {c.method === 'PAPER' ? 'signed form' : 'portal'}{c.evidenceNote ? ` · ${c.evidenceNote}` : ''}
                </p>
              </div>
              {canWrite && !c.withdrawnAt && <Button variant="ghost" aria-label={`Withdraw consent: ${CONSENT_LABEL[c.purpose]}`} onClick={() => { withdraw.reset(); setWithdrawing(c); }}>Withdraw</Button>}
            </li>
          ))}
        </ul>
        {canWrite && missing.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            {missing.map((p) => <Button key={p} variant="secondary" loading={record.isPending && record.variables?.purpose === p} onClick={() => record.mutate({ id: kid.id, purpose: p })}>Record: {CONSENT_LABEL[p]}</Button>)}
          </div>
        )}
        {record.isError && <p role="alert" className="mt-2 text-sm font-medium text-red-700">{record.error.message}</p>}
      </Card>
      {withdrawing && (
        <ConfirmChangeDialog
          open title="Withdraw consent" description={`${CONSENT_LABEL[withdrawing.purpose]} will no longer be allowed for ${kid.firstName}. The record is kept.`} confirmLabel="Withdraw" danger
          pending={withdraw.isPending} error={withdraw.error}
          onConfirm={(reason) => withdraw.mutate({ id: kid.id, consentId: withdrawing.id, reason }, { onSuccess: () => setWithdrawing(null) })}
          onClose={() => setWithdrawing(null)}
        />
      )}
    </section>
  );
}
