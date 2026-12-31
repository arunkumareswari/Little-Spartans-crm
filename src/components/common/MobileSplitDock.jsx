import React from 'react';
import {
  LayoutDashboard,
  MessageSquare,
  GraduationCap,
  ClipboardCheck,
  CalendarDays,
  Users,
  MoreHorizontal,
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';

const DOCK_CONFIG = {
  admin: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'enquiries', label: 'Enquiries', icon: MessageSquare },
    { id: 'students', label: 'Students', icon: GraduationCap },
    { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
  ],
  coach: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'classes', label: 'My Classes', icon: CalendarDays },
    { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
    { id: 'students', label: 'Students', icon: GraduationCap },
  ],
  super_coach: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'schedules', label: 'My Classes', icon: CalendarDays },
    { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
    { id: 'coaches', label: 'Coaches', icon: Users },
  ],
};

export default function MobileSplitDock() {
  const { currentPortal, currentView, setCurrentView, setSidebarOpen } = useCrm();

  if (currentPortal !== 'admin' && currentPortal !== 'coach' && currentPortal !== 'super_coach') {
    return null;
  }

  const items = DOCK_CONFIG[currentPortal] || [];

  return (
    <nav
      aria-label="Mobile Quick Navigation"
      className="lg:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.5rem)] max-w-md pointer-events-auto"
    >
      <div className="bg-white/85 backdrop-blur-md border border-[#172B501A] shadow-[0_10px_30px_rgba(23,43,80,0.14)] rounded-full px-2 py-1.5 flex items-center justify-between gap-1">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = currentView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setCurrentView(item.id);
                setSidebarOpen(false);
              }}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-full transition-all cursor-pointer min-w-0 ${
                isActive
                  ? 'bg-[#F4510B] text-white shadow-xs'
                  : 'text-[#172B50]/75 hover:bg-[#FFF4E8] hover:text-[#F4510B]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="text-[9.5px] tracking-tight font-bold leading-tight whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-full text-[#172B50]/75 hover:bg-[#FFF4E8] hover:text-[#F4510B] transition-all cursor-pointer min-w-0"
        >
          <MoreHorizontal className="w-4 h-4 shrink-0" />
          <span className="text-[10px] font-bold leading-tight">More</span>
        </button>
      </div>
    </nav>
  );
}
