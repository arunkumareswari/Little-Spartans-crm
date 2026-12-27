// Settings: the academy's details, locations, holidays, parent terms, admin logins and activity history.
import React from 'react';
import { Calendar, FileText, History, Home, Key, MapPin } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import { useCrm } from '../../context/CrmContext';
import { useCenterCalendarApi } from '../../features/settings/useCenterCalendarApi';
import AccessManagementModule from './AccessManagementModule';
import AcademyTab from './settings/AcademyTab';
import ActivityTab from './settings/ActivityTab';
import HolidaysTab from './settings/HolidaysTab';
import LocationsTab from './settings/LocationsTab';
import { ErrorNote } from './settings/ui';
import TermsManagementModule from './TermsManagementModule';

const TABS = [
  { id: 'academy', label: 'Academy', icon: Home },
  { id: 'centers', label: 'Locations', icon: MapPin },
  { id: 'calendar', label: 'Holidays', icon: Calendar },
  { id: 'terms', label: 'Terms', icon: FileText },
  { id: 'staff', label: 'Staff Logins', icon: Key },
  { id: 'audit', label: 'Activity History', icon: History },
];

export default function AcademySettings() {
  const { activeSubTab, setActiveSubTab, currentView } = useCrm();
  const fallback = ['centers', 'locations'].includes(currentView) ? 'centers' : 'academy';
  const activeTab = TABS.some((t) => t.id === activeSubTab) ? activeSubTab : fallback;
  const calendar = useCenterCalendarApi();

  return (
    <div className="space-y-5 pb-10">
      <PageHeader />
      <div className="flex flex-wrap items-center gap-2">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={activeTab === id ? 'page' : undefined}
            onClick={() => setActiveSubTab(id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-[13px] font-bold whitespace-nowrap cursor-pointer ${
              activeTab === id ? 'bg-[#FFF4E8] border-[#F4510B] text-[#F4510B]' : 'bg-white border-[#172B5015] text-[#172B50] hover:text-[#F4510B]'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>
      {calendar.loadError && ['centers', 'calendar'].includes(activeTab) && <ErrorNote>Could not load: {calendar.loadError.message}</ErrorNote>}
      {activeTab === 'academy' && <AcademyTab />}
      {activeTab === 'centers' && <LocationsTab api={calendar} />}
      {activeTab === 'calendar' && <HolidaysTab api={calendar} />}
      {activeTab === 'terms' && <TermsManagementModule />}
      {activeTab === 'staff' && <AccessManagementModule />}
      {activeTab === 'audit' && <ActivityTab />}
    </div>
  );
}
