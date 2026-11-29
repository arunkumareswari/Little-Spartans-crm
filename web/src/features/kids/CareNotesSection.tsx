import { Eye, HeartPulse, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { FormError } from '../auth/AuthLayout';
import { authErrorMessage } from '../auth/errors';
import { useReadCareNotes, useSaveCareNotes, type KidDetail } from './api';

/** Encrypted care notes. Hidden until asked for, because every view is written to the audit log. */
export function CareNotesSection({ kid, canRead, canWrite }: { kid: KidDetail; canRead: boolean; canWrite: boolean }) {
  const read = useReadCareNotes();
  const save = useSaveCareNotes();
  const [draft, setDraft] = useState<{ special: string; medical: string } | null>(null);
  const notes = read.data;
  if (!canRead) return null;

  return (
    <section aria-labelledby="kid-notes">
      <h2 id="kid-notes" className="mb-3 flex items-center gap-2 text-xl font-bold"><HeartPulse className="h-5 w-5" aria-hidden="true" /> Care notes</h2>
      <Card>
        {!notes && (
          <>
            <p className="text-slate-700">Special needs and medical notes are encrypted. Opening them is recorded in the audit log.</p>
            <Button className="mt-3" variant="secondary" loading={read.isPending} onClick={() => read.mutate(kid.id)}><Eye className="h-4 w-4" aria-hidden="true" /> Show notes</Button>
            <div className="mt-2"><FormError message={read.isError ? authErrorMessage(read.error) : null} /></div>
          </>
        )}
        {notes && !draft && (
          <>
            <dl className="space-y-3">
              <div><dt className="text-sm text-slate-600">Special needs</dt><dd className="whitespace-pre-wrap">{notes.specialNeedsNotes ?? 'No notes'}</dd></div>
              <div><dt className="text-sm text-slate-600">Medical</dt><dd className="whitespace-pre-wrap">{notes.medicalNotes ?? 'No notes'}</dd></div>
            </dl>
            <div className="mt-3 flex gap-2">
              {canWrite && <Button variant="secondary" onClick={() => setDraft({ special: notes.specialNeedsNotes ?? '', medical: notes.medicalNotes ?? '' })}><Pencil className="h-4 w-4" aria-hidden="true" /> Edit</Button>}
              <Button variant="ghost" onClick={() => read.reset()}>Hide</Button>
            </div>
          </>
        )}
        {draft && (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              save.mutate({ id: kid.id, specialNeedsNotes: draft.special, medicalNotes: draft.medical }, { onSuccess: () => { setDraft(null); read.mutate(kid.id); } });
            }}
          >
            <div><label htmlFor="cn-special" className="mb-1 block font-medium text-navy-900">Special needs</label><textarea id="cn-special" rows={3} maxLength={2000} value={draft.special} onChange={(e) => setDraft({ ...draft, special: e.target.value })} className="w-full rounded-xl border border-slate-300 bg-white p-3 text-base" /></div>
            <div><label htmlFor="cn-medical" className="mb-1 block font-medium text-navy-900">Medical</label><textarea id="cn-medical" rows={3} maxLength={2000} value={draft.medical} onChange={(e) => setDraft({ ...draft, medical: e.target.value })} className="w-full rounded-xl border border-slate-300 bg-white p-3 text-base" /></div>
            <FormError message={save.isError ? authErrorMessage(save.error) : null} />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button variant="secondary" onClick={() => setDraft(null)}>Cancel</Button><Button type="submit" loading={save.isPending}>Save Notes</Button></div>
          </form>
        )}
      </Card>
    </section>
  );
}
