import { ArrowLeft, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Spinner } from '../../components/ui/Spinner';
import { ErrorState } from '../../components/ui/States';
import { formatDateMedium } from '../../lib/dates';
import { hasPermission, useCurrentUser } from '../auth/api';
import { useKid } from './api';
import { CareNotesSection } from './CareNotesSection';
import { ConsentsSection } from './ConsentsSection';
import { EditKidDialog } from './EditKidDialog';
import { EnrolmentsSection } from './EnrolmentsSection';
import { formatAge, fullName } from './format';
import { GuardiansSection } from './GuardiansSection';
import { KidFlags } from './KidFlags';

/** One kid: enrolments, parents, consents and care notes in a single record (there is no separate Parents page). */
export function KidDetailPage() {
  const { id } = useParams();
  const kid = useKid(id);
  const { data: user } = useCurrentUser();
  const [editing, setEditing] = useState(false);

  if (kid.isLoading) return <Spinner />;
  if (kid.isError || !kid.data) return <ErrorState error={kid.error} onRetry={() => void kid.refetch()} />;
  const k = kid.data;
  const canEnrol = hasPermission(user, 'enrolment:write');
  const canEdit = hasPermission(user, 'customer:write');
  const termNo = k.enrolments.find((e) => e.phase === 'RUNNING' || e.phase === 'UPCOMING')?.termNo ?? k.enrolments[0]?.termNo;

  return (
    <>
      <Link to=".." relative="path" className="mb-4 inline-flex min-h-tap items-center gap-2 font-medium text-brand-700 hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> All kids</Link>
      <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">{fullName(k)}</h1>
          <p className="mt-1 text-slate-600">{k.code} · {formatAge(k.ageMonths)} · Born {formatDateMedium(k.dob)}</p>
          <div className="mt-2"><KidFlags flags={k.flags} termNo={termNo} /></div>
        </div>
        {canEdit && <Button variant="secondary" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" aria-hidden="true" /> Edit</Button>}
      </header>
      <div className="space-y-8">
        <EnrolmentsSection kid={k} canWrite={canEnrol} />
        <GuardiansSection kid={k} canWrite={canEdit} />
        <ConsentsSection kid={k} canWrite={canEdit} />
        <CareNotesSection kid={k} canRead={hasPermission(user, 'child_sensitive:read')} canWrite={hasPermission(user, 'child_sensitive:write')} />
      </div>
      <EditKidDialog open={editing} kid={k} onClose={() => setEditing(false)} />
    </>
  );
}
