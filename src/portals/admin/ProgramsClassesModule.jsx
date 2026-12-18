import React, { useEffect, useState } from 'react';
import { useCrm } from '../../context/CrmContext';
import PageHeader from '../../components/common/PageHeader';
import SportsProgramsPage from './programs/SportsProgramsPage';
import TrainingBatchesPage from './programs/TrainingBatchesPage';
import ClassSchedulesPage from './programs/ClassSchedulesPage';

// The sidebar switches between these pages (no tab bar here). Enrollment Requests (from parents) is hidden:
// the server has no such requests and the Parent portal comes later.
const MODULE_TABS = [{ id: 'programs' }, { id: 'batches' }, { id: 'schedules' }];

export default function ProgramsClassesModule() {
  const { currentView, activeSubTab, setActiveSubTab } = useCrm();
  // A program's Batches button opens Batches showing only that program.
  const [batchProgram, setBatchProgram] = useState('All');

  const resolvedTab = MODULE_TABS.some((t) => t.id === activeSubTab)
    ? activeSubTab
    : currentView === 'batches'
    ? 'batches'
    : currentView === 'schedules'
    ? 'schedules'
    : 'programs';

  useEffect(() => {
    if (activeSubTab !== resolvedTab && setActiveSubTab) {
      setActiveSubTab(resolvedTab);
    }
  }, [activeSubTab, resolvedTab, setActiveSubTab]);

  // Leaving Batches clears the program chosen from a card, so the sidebar's Batches shows all again.
  useEffect(() => {
    if (resolvedTab !== 'batches') setBatchProgram('All');
  }, [resolvedTab]);

  return (
    <div className="space-y-5">
      {/* Class Schedules draws this header itself, with its Schedule button. */}
      {/* Programs and Class Schedule put their own button in the header. */}
      {resolvedTab === 'batches' && <PageHeader />}

      {/* Dedicated Management Page per Module */}
      {resolvedTab === 'programs' && (
        <SportsProgramsPage
          onNavigateModule={(targetTab, program) => {
            setBatchProgram(program || 'All');
            setActiveSubTab(targetTab);
          }}
        />
      )}
      {resolvedTab === 'batches' && (
        <TrainingBatchesPage key={batchProgram} initialProgram={batchProgram} onNavigateModule={(targetTab) => setActiveSubTab(targetTab)} />
      )}
      {resolvedTab === 'schedules' && <ClassSchedulesPage />}
    </div>
  );
}
