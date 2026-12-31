import React from 'react';
import CoachLeaveRequestsManager from '../common/CoachLeaveRequestsManager';

// Student leave (planned absences and breaks) has no server module yet, so its sub-tab is hidden; this tab shows
// the coach leave approvals only.
export default function AdminLeaveManagementTab() {
  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <CoachLeaveRequestsManager mode="admin" />
    </div>
  );
}
