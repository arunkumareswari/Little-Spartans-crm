import { Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDateMedium } from '../../lib/dates';
import type { KidRow } from './api';
import { KidFlags } from './KidFlags';
import { formatAge, formatPhone, fullName, PHASE_LABEL } from './format';

/** Column layout shared by the header row and every row on large screens. */
export const KID_GRID = 'lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)] lg:items-center lg:gap-4';

export function KidsListHeader() {
  return (
    <div className={`hidden px-5 pb-2 text-sm font-semibold text-slate-600 ${KID_GRID}`} role="row">
      <span>Kid</span><span>Program and batch</span><span>Sessions left</span><span>Ends</span><span>Parent</span>
    </div>
  );
}

/** One kid: a card on phones, a row on large screens. The whole card opens the kid; the phone number stays a separate tap target. */
export function KidCard({ kid }: { kid: KidRow }) {
  const e = kid.current;
  const g = kid.primaryGuardian;
  return (
    <li className={`relative rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-600 sm:p-5 ${KID_GRID}`}>
      <div className="min-w-0">
        <Link to={kid.id} className="text-lg font-bold text-navy-900 after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-2xl">
          {fullName(kid)}
        </Link>
        <p className="text-sm text-slate-600">{kid.code} · {formatAge(kid.ageMonths)}</p>
        <div className="mt-1.5 empty:hidden"><KidFlags flags={kid.flags} termNo={e?.termNo} /></div>
      </div>

      <div className="mt-3 min-w-0 lg:mt-0">
        {e ? (
          <>
            <p className="font-medium text-slate-900">{e.program.name}</p>
            <p className="text-sm text-slate-600">{e.center.name} · {e.batch.name}</p>
          </>
        ) : (
          <p className="text-slate-600">Not enrolled</p>
        )}
      </div>

      <div className="mt-3 flex items-end justify-between gap-4 lg:mt-0 lg:contents">
        <div>
          {e && (
            <p className="text-slate-900">
              {e.sessionsLeft === null ? <span className="text-slate-600">{PHASE_LABEL[e.phase]}</span> : <><strong className="text-lg">{e.sessionsLeft}</strong> <span className="text-sm text-slate-600">of {e.sessionsTotal} left</span></>}
            </p>
          )}
          {e && e.sessionsLeft !== null && <p className="text-sm text-slate-600 lg:hidden">{PHASE_LABEL[e.phase]}</p>}
        </div>
        <div className="text-right lg:text-left">
          {e && (
            <>
              <p className={`font-medium ${e.endingSoon ? 'text-red-800' : 'text-slate-900'}`}>{formatDateMedium(e.endDate)}</p>
              <p className="text-sm text-slate-600 lg:hidden">{e.phase === 'UPCOMING' ? `Starts ${formatDateMedium(e.firstSessionDate)}` : 'Ends'}</p>
            </>
          )}
        </div>
      </div>

      <div className="mt-3 border-t border-slate-100 pt-3 lg:mt-0 lg:border-0 lg:pt-0">
        {g ? (
          <>
            <p className="text-slate-900">{g.name}</p>
            <a href={`tel:${g.phoneE164}`} className="relative z-10 inline-flex min-h-tap items-center gap-1.5 font-medium text-brand-700 underline-offset-2 hover:underline lg:min-h-0">
              <Phone className="h-4 w-4" aria-hidden="true" /> {formatPhone(g.phoneE164)}
            </a>
          </>
        ) : (
          <p className="text-slate-600">No parent on file</p>
        )}
      </div>
    </li>
  );
}
