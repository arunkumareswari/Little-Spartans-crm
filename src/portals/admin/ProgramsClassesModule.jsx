import React, { useEffect } from 'react';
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

  return (
    <div className="space-y-5">
      {/* Class Schedules draws this header itself, with its Schedule button. */}
      {resolvedTab !== 'schedules' && <PageHeader />}

      {/* Dedicated Management Page per Module */}
      {resolvedTab === 'programs' && (
        <SportsProgramsPage onNavigateModule={(targetTab) => setActiveSubTab(targetTab)} />
      )}
      {resolvedTab === 'batches' && (
        <TrainingBatchesPage onNavigateModule={(targetTab) => setActiveSubTab(targetTab)} />
      )}
      {resolvedTab === 'schedules' && <ClassSchedulesPage />}
    </div>
  );
}
