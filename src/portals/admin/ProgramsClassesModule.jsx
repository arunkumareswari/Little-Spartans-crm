import React, { useEffect } from 'react';
import { 
  Users, 
  Calendar, 
  UserCheck, 
  Search, 
  Bell, 
  Upload, 
  CalendarDays,
  Award,
  ClipboardList
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import SportsProgramsPage from './programs/SportsProgramsPage';
import TrainingBatchesPage from './programs/TrainingBatchesPage';
import EnrollmentRequestsPage from './programs/EnrollmentRequestsPage';
import ClassSchedulesPage from './programs/ClassSchedulesPage';
import CoachAssignmentsPage from './programs/CoachAssignmentsPage';
import { ENROLLMENT_REQUEST_STATUSES } from '../../services/programCatalogService';

const MODULE_TABS = [
  { id: 'programs', label: 'Programs', icon: Award },
  { id: 'batches', label: 'Training Batches', icon: Users },
  { id: 'enrollment_requests', label: 'Enrollment Requests', icon: ClipboardList },
  { id: 'schedules', label: 'Class Schedules', icon: Calendar },
  { id: 'coach_assignments', label: 'Coach Assignments', icon: UserCheck },
];

export default function ProgramsClassesModule() {
  const { data, currentView, activeSubTab, setActiveSubTab } = useCrm();

  const pendingRequestsCount = (data.programEnrollmentRequests || []).filter(
    (req) => req.status === ENROLLMENT_REQUEST_STATUSES.PENDING || req.status === 'Pending'
  ).length;

  const resolvedTab = MODULE_TABS.some((t) => t.id === activeSubTab)
    ? activeSubTab
    : currentView === 'batches'
    ? 'batches'
    : currentView === 'enrollment_requests'
    ? 'enrollment_requests'
    : currentView === 'schedules'
    ? 'schedules'
    : currentView === 'coach_assignments'
    ? 'coach_assignments'
    : 'programs';

  useEffect(() => {
    if (activeSubTab !== resolvedTab && setActiveSubTab) {
      setActiveSubTab(resolvedTab);
    }
  }, [activeSubTab, resolvedTab, setActiveSubTab]);

  return (
    <div className="space-y-5">
      {/* Top Header Row matching Reference UI/UX */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-1">
        {/* Left: Heading & Subtitle */}
        <div className="shrink-0">
          <h1 className="text-2xl sm:text-3xl font-black text-[#172B50] tracking-tight flex items-center gap-2">
            Program &amp; Classes{' '}
            <span className="inline-block hover:rotate-12 transition-transform cursor-default select-none">
              👋
            </span>
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-[#172B50]/65 mt-0.5">
            Dashboard
          </p>
        </div>

        {/* Center: Navigation Tabs in the same header row */}
        <div className="flex items-center bg-white p-1 rounded-full border border-[#172B5018] shadow-2xs self-start xl:self-center overflow-x-auto max-w-full">
          {MODULE_TABS.map((tab, idx) => {
            const Icon = tab.icon;
            const isActive = resolvedTab === tab.id;
            return (
              <React.Fragment key={tab.id}>
                {idx > 0 && <span className="w-px h-4 bg-[#172B5018] mx-1 shrink-0" />}
                <button
                  type="button"
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-4 sm:px-5 py-2 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#F4510B] text-white shadow-xs'
                      : 'text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  {tab.id === 'enrollment_requests' && pendingRequestsCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${
                        isActive ? 'bg-white text-[#F4510B]' : 'bg-[#F4510B] text-white'
                      }`}
                    >
                      {pendingRequestsCount}
                    </span>
                  )}
                </button>
              </React.Fragment>
            );
          })}
        </div>

        {/* Right side: Action icons (Search, Notifications, Profile, Upload, Calendar) */}
        <div className="flex items-center gap-2.5 self-end xl:self-center shrink-0">
          {/* Search Icon */}
          <button
            type="button"
            title="Search"
            className="w-9 h-9 rounded-full bg-white border border-[#172B5018] flex items-center justify-center text-[#172B50] hover:bg-[#FFF4E8] hover:border-[#F4510B]/40 shadow-2xs transition-all cursor-pointer"
          >
            <Search className="w-4 h-4 text-[#172B50]" />
          </button>

          {/* Notifications Icon with Badge 17 */}
          <div className="relative">
            <button
              type="button"
              title="Notifications"
              className="w-9 h-9 rounded-full bg-white border border-[#172B5018] flex items-center justify-center text-[#172B50] hover:bg-[#FFF4E8] hover:border-[#F4510B]/40 shadow-2xs transition-all cursor-pointer"
            >
              <Bell className="w-4 h-4 text-[#172B50]" />
            </button>
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#F4510B] text-white text-[9px] font-black flex items-center justify-center shadow-xs pointer-events-none">
              17
            </span>
          </div>

          {/* Upload Icon */}
          <button
            type="button"
            title="Upload"
            className="w-9 h-9 rounded-full bg-white border border-[#172B5018] flex items-center justify-center text-[#172B50] hover:bg-[#FFF4E8] hover:border-[#F4510B]/40 shadow-2xs transition-all cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#172B50]" />
          </button>

          {/* Calendar Icon */}
          <button
            type="button"
            title="Calendar"
            className="w-9 h-9 rounded-full bg-white border border-[#172B5018] flex items-center justify-center text-[#172B50] hover:bg-[#FFF4E8] hover:border-[#F4510B]/40 shadow-2xs transition-all cursor-pointer"
          >
            <CalendarDays className="w-4 h-4 text-[#172B50]" />
          </button>
        </div>
      </div>

      {/* Dedicated Management Page per Module */}
      {resolvedTab === 'programs' && (
        <SportsProgramsPage onNavigateModule={(targetTab) => setActiveSubTab(targetTab)} />
      )}
      {resolvedTab === 'batches' && (
        <TrainingBatchesPage onNavigateModule={(targetTab) => setActiveSubTab(targetTab)} />
      )}
      {resolvedTab === 'enrollment_requests' && (
        <EnrollmentRequestsPage onNavigateModule={(targetTab) => setActiveSubTab(targetTab)} />
      )}
      {resolvedTab === 'schedules' && <ClassSchedulesPage />}
      {resolvedTab === 'coach_assignments' && <CoachAssignmentsPage />}
    </div>
  );
}
