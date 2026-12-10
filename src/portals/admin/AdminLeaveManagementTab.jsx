import React from 'react';
import { Calendar } from 'lucide-react';
import CoachLeaveRequestsManager from '../common/CoachLeaveRequestsManager';

// Student leave (planned absences and breaks) has no server module yet, so its sub-tab is hidden; this tab shows
// the coach leave approvals only.
export default function AdminLeaveManagementTab() {
  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-[#172B50] tracking-tight flex items-center gap-2.5">
            <Calendar className="w-6 h-6 text-[#F4510B]" />
            <span>Centralized Leave Requests Management</span>
          </h2>
          <p className="text-xs sm:text-sm text-[#172B50]/70 mt-0.5">
            Review and authorize faculty leave approvals
          </p>
        </div>
      </div>

      <CoachLeaveRequestsManager mode="admin" />
    </div>
  );
}
