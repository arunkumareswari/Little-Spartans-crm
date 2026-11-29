import { MessageCircle, Phone, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmChangeDialog } from '../users/ConfirmChangeDialog';
import { useRemoveGuardian, useUpdateGuardian, type Guardian, type KidDetail } from './api';
import { formatPhone, RELATIONSHIP_LABEL } from './format';
import { GuardianDialog } from './GuardianDialog';

export function GuardiansSection({ kid, canWrite }: { kid: KidDetail; canWrite: boolean }) {
  const [dialog, setDialog] = useState<{ open: boolean; guardian: Guardian | null }>({ open: false, guardian: null });
  const [removing, setRemoving] = useState<Guardian | null>(null);
  const remove = useRemoveGuardian();
  const update = useUpdateGuardian();

  return (
    <section aria-labelledby="kid-parents">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="kid-parents" className="flex items-center gap-2 text-xl font-bold"><Users className="h-5 w-5" aria-hidden="true" /> Parents</h2>
        {canWrite && kid.guardians.length < 2 && <Button variant="secondary" onClick={() => setDialog({ open: true, guardian: null })}><UserPlus className="h-4 w-4" aria-hidden="true" /> Add Parent</Button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {kid.guardians.map((g) => (
          <Card key={g.id}>
            <p className="flex items-center gap-2 text-lg font-bold">{g.fullName}{g.isPrimary && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">Main contact</span>}</p>
            <p className="text-sm text-slate-600">{RELATIONSHIP_LABEL[g.relationship]}{g.email ? ` · ${g.email}` : ''}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={`tel:${g.phoneE164}`} className="inline-flex min-h-tap items-center gap-2 rounded-xl border border-slate-300 px-3 font-semibold text-navy-900 hover:bg-slate-50"><Phone className="h-4 w-4" aria-hidden="true" /> {formatPhone(g.phoneE164)}</a>
              <a href={`https://wa.me/${g.phoneE164.replace('+', '')}`} target="_blank" rel="noreferrer" className="inline-flex min-h-tap items-center gap-2 rounded-xl border border-slate-300 px-3 font-semibold text-navy-900 hover:bg-slate-50"><MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp</a>
            </div>
            {canWrite && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="ghost" onClick={() => setDialog({ open: true, guardian: g })}>Edit</Button>
                {!g.isPrimary && <Button variant="ghost" loading={update.isPending} onClick={() => update.mutate({ id: kid.id, parentId: g.id, isPrimary: true })}>Make main contact</Button>}
                {kid.guardians.length > 1 && <Button variant="ghost" onClick={() => { remove.reset(); setRemoving(g); }}>Remove</Button>}
              </div>
            )}
          </Card>
        ))}
      </div>
      <GuardianDialog open={dialog.open} kidId={kid.id} guardian={dialog.guardian} onClose={() => setDialog((d) => ({ ...d, open: false }))} />
      {removing && (
        <ConfirmChangeDialog
          open title="Remove parent" description={`${removing.fullName} will no longer be linked to ${kid.firstName}. Their account stays.`} confirmLabel="Remove" danger
          pending={remove.isPending} error={remove.error}
          onConfirm={(reason) => remove.mutate({ id: kid.id, parentId: removing.id, reason }, { onSuccess: () => setRemoving(null) })}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}
