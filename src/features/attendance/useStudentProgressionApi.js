// Super Coach > Attendance > Student Progression: attendance and confirmed ratings from the server.
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listEvaluations } from '../../services/evaluations';
import { todayLocalIso } from '../scheduling/batchAdapter';
import { useAttendanceApi } from './useAttendanceApi';

const pct = (present, absent) => (present + absent > 0 ? Math.round((present / (present + absent)) * 1000) / 10 : null);
const nowHhMm = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Marks cover the last six weeks (the attendance screens' window); ratings are each kid's latest confirmed evaluation. */
export function useStudentProgressionApi(enabled) {
  const { data, loadError } = useAttendanceApi(enabled, { viewOnly: true });
  const evaluationsQuery = useQuery({ queryKey: ['evaluations', { status: 'CONFIRMED' }], queryFn: () => listEvaluations({ status: 'CONFIRMED' }), enabled });

  return useMemo(() => {
    const records = data.attendanceRecords || [];
    const present = records.filter((r) => r.status === 'Present').length;
    const absent = records.filter((r) => r.status === 'Absent').length;

    // Registers due today: classes that have started and were not cancelled.
    const today = todayLocalIso();
    const now = nowHhMm();
    const due = (data.classSchedules || []).filter((s) => s.date === today && s.status !== 'Cancelled' && s.startTime <= now);
    const marked = new Set(records.filter((r) => r.date === today).map((r) => r.sessionId));
    const missedToday = due.filter((s) => !marked.has(s.id)).length;

    const latestRating = new Map();
    [...(evaluationsQuery.data || [])]
      .sort((a, b) => String(b.reviewedAt).localeCompare(String(a.reviewedAt)))
      .forEach((e) => {
        if (!latestRating.has(e.child.id) && e.overall !== null) latestRating.set(e.child.id, e.overall);
      });

    const students = (data.students || []).map((s) => {
      const own = records.filter((r) => r.studentId === s.id);
      return {
        ...s,
        coachName: own[0]?.coachName && own[0].coachName !== 'Unassigned' ? own[0].coachName : '',
        attendancePct: pct(own.filter((r) => r.status === 'Present').length, own.filter((r) => r.status === 'Absent').length),
        rating: latestRating.get(s.uuid) ?? null,
      };
    });

    return {
      loadError: loadError || evaluationsQuery.error || null,
      averageRate: pct(present, absent),
      compliancePct: due.length ? Math.round(((due.length - missedToday) / due.length) * 100) : null,
      missedToday,
      students,
      centerCount: new Set(students.map((s) => s.center)).size,
    };
  }, [data, loadError, evaluationsQuery.data, evaluationsQuery.error]);
}
