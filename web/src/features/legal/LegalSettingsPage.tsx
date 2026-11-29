import { FilePlus2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Dialog } from '../../components/ui/Dialog';
import { Field, inputClass } from '../../components/ui/Field';
import { PageHeader } from '../../components/ui/PageHeader';
import { Spinner } from '../../components/ui/Spinner';
import { ErrorState } from '../../components/ui/States';
import { FormError } from '../auth/AuthLayout';
import { authErrorMessage, fieldErrorFor } from '../auth/errors';
import { LEGAL_LABEL, useLegalList, usePublishDocument, type LegalType } from './api';

const AUDIENCE: Record<LegalType, string> = {
  TERMS: 'Everyone',
  PRIVACY_NOTICE: 'Everyone',
  PARENT_DOS_DONTS: 'Parents',
  COACH_CODE: 'Coaches and super coaches',
};

/** Admin → Setup → Settings: publish Terms & Conditions and Do's & Don'ts (CUST-06). */
export default function LegalSettingsPage() {
  const docs = useLegalList();
  const publish = usePublishDocument();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<{ type: LegalType; version: string; contentMd: string }>({ type: 'TERMS', version: '', contentMd: '' });

  const latest = new Map<LegalType, (typeof docs.data extends { items: infer I } | undefined ? I : never)[number]>();
  for (const d of docs.data?.items ?? []) if (!latest.has(d.type)) latest.set(d.type, d);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    publish.mutate(form, { onSuccess: () => { setOpen(false); setForm({ ...form, version: '', contentMd: '' }); } });
  };

  return (
    <>
      <PageHeader
        title="Settings"
        description="Terms, Do’s & Don’ts and other documents people must accept. Publishing a new version asks everyone in its audience to accept it again."
        actions={<Button onClick={() => { publish.reset(); setOpen(true); }}><FilePlus2 className="h-5 w-5" aria-hidden="true" /> Publish Document</Button>}
      />

      {docs.isLoading && <Spinner />}
      {docs.isError && <ErrorState error={docs.error} onRetry={() => void docs.refetch()} />}
      {docs.data && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {(Object.keys(LEGAL_LABEL) as LegalType[]).map((type) => {
            const doc = latest.get(type);
            return (
              <li key={type}>
                <Card className="h-full">
                  <h2 className="text-lg font-bold">{LEGAL_LABEL[type]}</h2>
                  <p className="text-sm text-slate-600">For: {AUDIENCE[type]}</p>
                  {doc ? (
                    <p className="mt-3 text-slate-800">
                      Version <strong>{doc.version}</strong>
                      {doc.publishedAt && <> · published {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(doc.publishedAt))}</>}
                    </p>
                  ) : (
                    <p className="mt-3 font-medium text-amber-800">Not published yet. Nobody is asked to accept it.</p>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={open} onClose={() => setOpen(false)} title="Publish Document">
        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          <div>
            <label htmlFor="legal-type" className="mb-1 block font-medium text-navy-900">Document</label>
            <select id="legal-type" name="type" className={`${inputClass} bg-white text-navy-900`} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as LegalType })}>
              {(Object.keys(LEGAL_LABEL) as LegalType[]).map((t) => <option key={t} value={t}>{LEGAL_LABEL[t]}</option>)}
            </select>
          </div>
          <Field label="Version" name="version" autoComplete="off" placeholder="2026.1" hint="A new number each time, e.g. 2026.2" error={fieldErrorFor(publish.error, 'version')} value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} />
          <div>
            <label htmlFor="legal-content" className="mb-1 block font-medium text-navy-900">Text</label>
            <textarea id="legal-content" name="contentMd" rows={10} className={`${inputClass} py-2`} value={form.contentMd} onChange={(e) => setForm({ ...form, contentMd: e.target.value })} aria-invalid={!!fieldErrorFor(publish.error, 'contentMd')} />
            <p className="mt-1 text-sm text-slate-600">Use # for headings, - for bullet points and **bold**.</p>
            {fieldErrorFor(publish.error, 'contentMd') && <p role="alert" className="mt-1 text-sm font-medium text-red-700">{fieldErrorFor(publish.error, 'contentMd')}</p>}
          </div>
          <FormError message={publish.isError && !fieldErrorFor(publish.error, 'version') && !fieldErrorFor(publish.error, 'contentMd') ? authErrorMessage(publish.error) : null} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={publish.isPending} disabled={!form.version || !form.contentMd}>Publish</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
