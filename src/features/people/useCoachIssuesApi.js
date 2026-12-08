// Faculty issues (CI-01..CI-05) for the Admin's Faculty Issues tab: the list and resolving one.
import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { listCoachIssues, resolveCoachIssue } from '../../services/coachIssues';

export const ISSUE_TYPE_LABEL = {
  PUNCTUALITY: 'Punctuality & Attendance',
  CURRICULUM: 'Curriculum Non-Compliance',
  PARENT_INTERACTION: 'Parent Interaction Matter',
  EQUIPMENT: 'Equipment Mishandling',
  OTHER: 'Other Operational Incident',
};
export const PRIORITY_LABEL = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', CRITICAL: 'Critical' };

export function useCoachIssuesApi(enabled = true) {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const query = useQuery({ queryKey: ['coach-issues'], queryFn: () => listCoachIssues(), enabled });

  const issues = useMemo(
    () =>
      (query.data || []).map((i) => ({
        id: i.id,
        coachName: i.coach.name,
        coachCode: i.coach.code,
        center: i.center?.name || '',
        type: ISSUE_TYPE_LABEL[i.type] || i.type,
        priority: PRIORITY_LABEL[i.priority] || i.priority,
        priorityCode: i.priority,
        description: i.description,
        status: i.status === 'OPEN' ? 'Open' : 'Resolved',
        reportedBy: i.reportedByName,
        reportedAt: i.createdAt,
        resolvedBy: i.resolvedByName || '',
        resolvedAt: i.resolvedAt,
        resolutionNote: i.resolutionNote || '',
      })),
    [query.data],
  );

  /** Resolves to true on success; shows its own toast. */
  const resolve = async (issue, note) => {
    try {
      await resolveCoachIssue(issue.id, { note: note.trim() });
    } catch (error) {
      addToast(error.message, 'error');
      return false;
    }
    await qc.invalidateQueries({ queryKey: ['coach-issues'] });
    addToast(`Issue about ${issue.coachName} resolved.`, 'success');
    return true;
  };

  return { issues, loading: query.isLoading, loadError: query.error || null, openCount: issues.filter((i) => i.status === 'Open').length, resolve };
}
