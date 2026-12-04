import React from 'react';
import { AlertCircle } from 'lucide-react';
import SuperCoachDashboardView from './SuperCoachDashboardView';
import { useSuperCoachDashboardApi } from '../../features/scheduling/useSuperCoachDashboardApi';

// Feeds the dashboard cards with real centres, coaches and today's classes.
export default function SuperCoachDashboard({ selectedLocation, setSelectedLocation, setActiveTab }) {
  const data = useSuperCoachDashboardApi(selectedLocation);
  const toTimetable = () => setActiveTab('schedules');

  return (
    <div className="space-y-3">
      {data.loadError && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Could not load the dashboard. {data.loadError.message}</span>
        </div>
      )}
      <SuperCoachDashboardView
        kpis={{ assignedLocationsCount: data.centers.length, totalClasses: data.weekSessions, equipmentHealth: null }}
        scopedLocations={data.centers}
        scopedStudents={[]}
        scopedCoaches={[]}
        locationFilteredCoaches={data.coaches}
        todayClasses={data.todayClasses}
        assignedLocations={data.centers.map((c) => c.name)}
        setSelectedLocation={setSelectedLocation}
        setActiveTab={setActiveTab}
        setIsCreateScheduleModalOpen={toTimetable}
        handleOpenIssueModal={() => {}}
        handleOpenReassign={toTimetable}
      />
    </div>
  );
}
