import { useEffect, useRef } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { PageHeader } from '../../components/ui/PageHeader';
import { BatchesTab } from '../batches/BatchesTab';
import { HolidaysTab } from '../holidays/HolidaysTab';
import { ProgramsTab } from '../programs/ProgramsTab';
import { CalendarTab } from '../sessions/CalendarTab';
import { CentersTab } from './CentersTab';

const TABS = [
  { to: 'centres', label: 'Centres' },
  { to: 'programs', label: 'Programs' },
  { to: 'batches', label: 'Batches' },
  { to: 'calendar', label: 'Calendar' },
  { to: 'holidays', label: 'Holidays' },
];

/** Admin → Classes: centres, programs, batches, calendar and holidays (CLS-01..03, MSG-02). Each tab has its own URL. */
export default function ClassesPage() {
  const { pathname } = useLocation();
  const tabs = useRef<HTMLElement>(null);
  // On phones the five tabs scroll sideways: keep the current one in view.
  useEffect(() => {
    tabs.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, [pathname]);

  return (
    <>
      <PageHeader title="Classes" description="Centres, programs, batches, calendar and holidays. Coaches are assigned by the super coach." />
      <nav ref={tabs} aria-label="Classes sections" className="mb-6 flex gap-1 overflow-x-auto rounded-2xl bg-white p-1 shadow-sm">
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
        <Route path="batches" element={<BatchesTab />} />
        <Route path="calendar" element={<CalendarTab />} />
        <Route path="holidays" element={<HolidaysTab />} />
      </Routes>
    </>
  );
}
