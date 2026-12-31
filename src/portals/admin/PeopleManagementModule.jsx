import React, { useEffect, useState } from 'react';
import { useCrm } from '../../context/CrmContext';
import PageHeader from '../../components/common/PageHeader';
import { useOpenKidCode } from '../../features/people/useKidRoute';
import StudentManagement from './StudentManagement';
import CoachManagement from './CoachManagement';

export default function PeopleManagementModule() {
  const [coachOpen, setCoachOpen] = useState(false);
  const { currentView, activeSubTab, setActiveSubTab } = useCrm();
  const openKidCode = useOpenKidCode();

  // Active tab: 'students' | 'coaches'. People Management is Kids and Coaches only (owner decision);
  // an old 'parents' link lands on Kids.
  const currentTab = currentView === 'coaches' || activeSubTab === 'coaches' ? 'coaches' : 'students';

  // Synchronize activeSubTab if it got desynchronized
  useEffect(() => {
    if (activeSubTab !== currentTab && setActiveSubTab) {
      setActiveSubTab(currentTab);
    }
  }, [currentTab, activeSubTab, setActiveSubTab]);

  return (
    <div className="space-y-6">
      {/* An open kid profile has its own header, with the kid's name. */}
      {!(currentTab === 'students' && openKidCode) && !(currentTab === 'coaches' && coachOpen) && <PageHeader />}

      {currentTab === 'students' && <StudentManagement />}
      {currentTab === 'coaches' && <CoachManagement onProfileChange={setCoachOpen} />}
    </div>
  );
}
