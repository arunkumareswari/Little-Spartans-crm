import React, { useEffect } from 'react';
import { GraduationCap, UserCheck } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import PageHeader from '../../components/common/PageHeader';
import { listAllKids } from '../../services/kids';
import { listAllCoaches } from '../../services/coaches';
import StudentManagement from './StudentManagement';
import CoachManagement from './CoachManagement';

export default function PeopleManagementModule() {
  const { 
    data, 
    currentView,
    setCurrentView,
    activeSubTab, 
    setActiveSubTab
  } = useCrm();

  // The same lists the Kids and Coaches pages show.
  const kidsQuery = useQuery({ queryKey: ['kids', 'all'], queryFn: listAllKids });
  const coachesQuery = useQuery({ queryKey: ['coaches'], queryFn: listAllCoaches });

  // Active tab: 'students' | 'coaches'. People Management is Kids and Coaches only (owner decision);
  // an old 'parents' link lands on Kids.
  const currentTab = currentView === 'coaches' || activeSubTab === 'coaches' ? 'coaches' : 'students';

  // Synchronize activeSubTab if it got desynchronized
  useEffect(() => {
    if (activeSubTab !== currentTab && setActiveSubTab) {
      setActiveSubTab(currentTab);
    }
  }, [currentTab, activeSubTab, setActiveSubTab]);

  const tabConfigs = {
    students: { count: kidsQuery.data?.length || 0 },
    coaches: { count: coachesQuery.data?.length || 0 },
  };

  const handleSelectTab = (tabKey) => {
    if (setActiveSubTab) {
      setActiveSubTab(tabKey);
    }
    setCurrentView('people', tabKey);
  };

  return (
    <div className="space-y-6">
      {/* Kids / Coaches switch kept on the right of the shared header. */}
      <PageHeader
        actions={
          <div className="flex items-center gap-2 overflow-x-auto max-w-full bg-white/80 p-1 rounded-full border border-[#172B5018] shadow-2xs">
            <button
              type="button"
              onClick={() => handleSelectTab('students')}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-full transition-all cursor-pointer shadow-2xs ${
                currentTab === 'students'
                  ? 'bg-[#F4510B] text-white shadow-xs'
                  : 'bg-transparent text-[#172B50] hover:bg-[#FFF4E8]'
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              <span>Kids ({tabConfigs.students.count})</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectTab('coaches')}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-full transition-all cursor-pointer shadow-2xs ${
                currentTab === 'coaches'
                  ? 'bg-[#F4510B] text-white shadow-xs'
                  : 'bg-transparent text-[#172B50] hover:bg-[#FFF4E8]'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>Coaches ({tabConfigs.coaches.count})</span>
            </button>
          </div>
        }
      />

      {/* Render Active Subtab Content */}
      {currentTab === 'students' && <StudentManagement />}
      {currentTab === 'coaches' && <CoachManagement />}
    </div>
  );
}
