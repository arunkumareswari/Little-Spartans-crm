import { Search } from 'lucide-react';
import { SelectField } from '../../components/ui/SelectField';
import { useCenters } from '../centers/api';
import { useProgramsList } from '../programs/api';
import type { KidFlag, KidFilters, Phase } from './api';
import { FLAG_LABEL, PHASE_LABEL } from './format';

const PHASES: Phase[] = ['RUNNING', 'UPCOMING', 'ENDED', 'WITHDRAWN'];
const FLAGS: KidFlag[] = ['endingSoon', 'specialNeeds', 'outsideAgeBand', 'reEnrolled'];

interface Props {
  filters: KidFilters;
  search: string;
  onSearch: (value: string) => void;
  onChange: (patch: Partial<KidFilters>) => void;
}

/** Search, branch and program selects, phase and flag chips. Branches come from the centres list, so a new branch appears here by itself. */
export function KidsFilters({ filters, search, onSearch, onChange }: Props) {
  const centers = useCenters({});
  const programs = useProgramsList();
  return (
    <div className="mb-5 space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
        <label htmlFor="kid-search" className="sr-only">Search kids</label>
        <input
          id="kid-search" type="search" placeholder="Search by name, kid ID or parent phone" value={search} onChange={(e) => onSearch(e.target.value)}
          className="min-h-tap w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-base"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="Branch" value={filters.centerId ?? ''} onChange={(e) => onChange({ centerId: e.target.value || undefined })}>
          <option value="">All branches</option>
          {centers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.name}{c.status === 'INACTIVE' ? ' (closed)' : ''}</option>)}
        </SelectField>
        <SelectField label="Program" value={filters.programId ?? ''} onChange={(e) => onChange({ programId: e.target.value || undefined })}>
          <option value="">All programs</option>
          {programs.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </SelectField>
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Quick filters">
        {PHASES.map((p) => <Chip key={p} on={filters.phase === p} onClick={() => onChange({ phase: filters.phase === p ? undefined : p })}>{PHASE_LABEL[p]}</Chip>)}
        <span className="mx-1 hidden w-px self-stretch bg-slate-300 sm:block" aria-hidden="true" />
        {FLAGS.map((f) => <Chip key={f} on={filters.flag === f} onClick={() => onChange({ flag: filters.flag === f ? undefined : f })}>{FLAG_LABEL[f]}</Chip>)}
      </div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button" aria-pressed={on} onClick={onClick}
      className={`min-h-tap shrink-0 whitespace-nowrap rounded-full border px-4 font-semibold ${on ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white text-navy-900 hover:bg-slate-50'}`}
    >
      {children}
    </button>
  );
}
