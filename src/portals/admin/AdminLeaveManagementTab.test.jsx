// Leave Requests tab: coach leave only. Student leave has no server module yet, so there is no sub-tab for it
// and nothing on this screen reads or writes CrmContext mock data.
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminLeaveManagementTab from './AdminLeaveManagementTab';

vi.mock('../common/CoachLeaveRequestsManager', () => ({ default: ({ mode }) => <div>coach-leaves:{mode}</div> }));

afterEach(cleanup);

describe('AdminLeaveManagementTab', () => {
  it('shows the coach leave approvals straight away, in admin mode', () => {
    render(<AdminLeaveManagementTab />);
    expect(screen.getByText('coach-leaves:admin')).toBeTruthy();
    expect(screen.queryByText(/Student Leave/i)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('has no student-leave mock data, hard-coded centres or CrmContext action', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/portals/admin/AdminLeaveManagementTab.jsx'), 'utf8');
    expect(src).not.toMatch(/useCrm|studentLeaveRequests|reviewStudentLeave|KK NAGAR/);
  });
});
