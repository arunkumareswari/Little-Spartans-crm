import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { PageHeader } from '../../components/ui/PageHeader';
import { ProgramsTab } from '../programs/ProgramsTab';
import { CentersTab } from './CentersTab';

const TABS = [
  { to: 'centres', label: 'Centres' },
  { to: 'programs', label: 'Programs' },
  { to: 'batches', label: 'Batches' },
];

/** Admin → Classes: master data (CLS-01, CLS-02, CLS-03). Each tab has its own URL. */
export default function ClassesPage() {
  return (
    <>
      <PageHeader title="Classes" description="Centres, programs and batches. Coaches are assigned by the super coach." />
      <nav aria-label="Classes sections" className="mb-6 flex gap-1 overflow-x-auto rounded-2xl bg-white p-1 shadow-sm">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              `flex min-h-tap flex-1 items-center justify-center whitespace-nowrap rounded-xl px-4 font-semibold sm:flex-none ${isActive ? 'bg-navy-900 text-white' : 'text-navy-800 hover:bg-slate-100'}`
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<Navigate to="centres" replace />} />
        <Route path="centres" element={<CentersTab />} />
        <Route path="programs" element={<ProgramsTab />} />
        <Route
          path="batches"
          element={<p className="rounded-2xl bg-white p-6 text-slate-700">Batches and session timings are the next module to be built (CLS-02).</p>}
        />
      </Routes>
    </>
  );
}
