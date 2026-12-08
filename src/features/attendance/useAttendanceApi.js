// API data for the Student Attendance screen, in the shapes and under the names the screen already uses.
import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { listAttendance, markAttendance, reviewAttendance } from '../../services/attendance';
import { listAllBatches } from '../../services/batches';
import { listAllKids } from '../../services/kids';
import { listAllCenters, listAllPrograms } from '../../services/masterData';
import { listSessions } from '../../services/sessions';
import { todayLocalIso } from '../scheduling/batchAdapter';
import { addDaysIso, istTime } from '../scheduling/sessionAdapter';
import { toUiBatch } from '../programs/batchPageAdapter';
import { toLocation, toProgram } from '../programs/programAdapter';
import { toUiSchedule } from '../programs/scheduleAdapter';

const APPROVAL = { PENDING: 'Pending Admin Approval', APPROVED: 'Approved', REJECTED: 'Rejected' };
const MARK = { PRESENT: 'Present', ABSENT: 'Absent' };

/**
 * `viewOnly` (Super Coach): no kid list (it carries parent contacts and needs `customer:list`); the students come
 * from the marks themselves, and approve, return and edit stay with the Admin.
 */
export function useAttendanceApi(enabled = true, { viewOnly = false } = {}) {
  const qc = useQueryClient();
  const crm = useCrm();
  const { addToast } = crm;
  // The server serves at most 62 days of classes at once: mostly the past, plus two weeks ahead.
  const from = addDaysIso(todayLocalIso(), -46);
  const to = addDaysIso(from, 62);

  const marksQuery = useQuery({ queryKey: ['attendance', 'marks', from, to], queryFn: () => listAttendance({ from, to }), enabled });
  const sessionsQuery = useQuery({ queryKey: ['sessions', from, to], queryFn: () => listSessions(from, to), enabled });
  const batchesQuery = useQuery({ queryKey: ['batches', 'all'], queryFn: listAllBatches, enabled });
  const kidsQuery = useQuery({ queryKey: ['kids', 'all'], queryFn: listAllKids, enabled: enabled && !viewOnly });
  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters, enabled });
  const programsQuery = useQuery({ queryKey: ['programs', 'all'], queryFn: listAllPrograms, enabled });

  const data = useMemo(() => {
    const centers = centersQuery.data || [];
    const batches = (batchesQuery.data || []).filter((b) => b.status !== 'CLOSED');
    const batchOf = new Map(batches.map((b) => [b.id, b]));
    const kidOf = new Map((kidsQuery.data || []).map((k) => [k.id, k]));
    const students = (kidsQuery.data || [])
      .filter((k) => k.current)
      .map((k) => ({
        id: k.code,
        uuid: k.id,
        name: [k.firstName, k.lastName].filter(Boolean).join(' '),
        center: k.current.center.name,
        age: Math.floor(k.ageMonths / 12),
        gender: k.gender === 'MALE' ? 'Male' : k.gender === 'FEMALE' ? 'Female' : '',
        program: k.current.program.name,
        batch: k.current.batch.name,
        batchId: k.current.batch.id,
        enrolledClasses: [k.current.batch.id],
        parentName: k.primaryGuardian?.name || '',
        parentPhone: k.primaryGuardian?.phoneE164 || '',
        status: 'Active',
      }));
    if (viewOnly) {
      // Newest mark first, so each kid shows their current batch.
      const seen = new Map();
      (marksQuery.data || []).forEach((a) => {
        if (seen.has(a.child.id)) return;
        seen.set(a.child.id, {
          id: a.child.code,
          uuid: a.child.id,
          name: a.child.name,
          center: a.session.center.name,
          age: Math.floor(a.child.ageMonths / 12),
          gender: a.child.gender === 'MALE' ? 'Male' : a.child.gender === 'FEMALE' ? 'Female' : '',
          program: a.session.program.name,
          batch: a.session.batch.name,
          batchId: a.session.batch.id,
          enrolledClasses: [a.session.batch.id],
          parentName: '',
          parentPhone: '',
          status: 'Active',
        });
      });
      students.push(...seen.values());
    }
    const studentOf = new Map(students.map((s) => [s.uuid, s]));
    const attendanceRecords = (marksQuery.data || []).map((a) => {
      const student = studentOf.get(a.child.id);
      const batch = batchOf.get(a.session.batch.id);
      return {
        id: a.id,
        studentId: kidOf.get(a.child.id)?.code || a.child.code,
        studentName: a.child.name,
        batchId: a.session.batch.id,
        batchName: a.session.batch.name,
        program: a.session.program.name,
        location: a.session.center.name,
        date: a.session.sessionDate,
        sessionId: a.session.id,
        sessionStartTime: istTime(a.session.startAt),
        sessionEndTime: batch?.endTime || '',
        status: MARK[a.status],
        approvalStatus: APPROVAL[a.approvalStatus],
        rejectionReason: a.approvalStatus === 'REJECTED' ? a.reviewNote : '',
        adminNotes: a.reviewNote || '',
        coachName: a.coachName || 'Unassigned',
        submittedByName: a.coachName || 'Admin',
        submittedAt: a.markedAt,
        parentName: student?.parentName || '',
        parentPhone: student?.parentPhone || '',
      };
    });
    return {
      attendanceRecords,
      students,
      classes: batches.map((b) => toUiBatch(b)),
      classSchedules: (sessionsQuery.data || [])
        .filter((s) => s.status !== 'RESCHEDULED')
        .map((s) => toUiSchedule(s, { batch: batchOf.get(s.batchId), istTime })),
      locations: centers.map(toLocation),
      programs: (programsQuery.data || []).map((p) => toProgram(p, { centers, batches })),
      parents: [],
      userAccounts: [],
    };
  }, [marksQuery.data, sessionsQuery.data, batchesQuery.data, kidsQuery.data, centersQuery.data, programsQuery.data, viewOnly]);

  const run = async (call, message) => {
    try {
      await call();
      addToast(message, 'success');
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false, error: error.message };
    } finally {
      await Promise.all(['attendance', 'kids'].map((key) => qc.invalidateQueries({ queryKey: [key] })));
    }
  };

  const idsOf = ({ batchId, date, studentIds }) =>
    data.attendanceRecords
      .filter((r) => r.batchId === batchId && r.date === date && r.approvalStatus !== 'Approved' && (!studentIds || studentIds.includes(r.studentId)))
      .map((r) => r.id);

  const review = (attendanceIds, decision, note) => {
    if (!attendanceIds.length) {
      addToast('There is nothing waiting for approval here.', 'warning');
      return Promise.resolve({ success: false });
    }
    return run(
      () => reviewAttendance({ attendanceIds, decision, note: note || undefined, confirm: true }),
      decision === 'APPROVE' ? 'Attendance approved.' : 'Attendance returned for correction.',
    );
  };

  if (!enabled) {
    const { data: local, approveAttendanceBatch, approveAttendanceRecordsByIds, rejectAttendanceBatch, editSingleStudentAttendanceRecord } = crm;
    return { data: local, loadError: null, approveAttendanceBatch, approveAttendanceRecordsByIds, rejectAttendanceBatch, editSingleStudentAttendanceRecord };
  }

  if (viewOnly) {
    const adminOnly = () => {
      addToast('Attendance is approved, returned and corrected by the Admin.', 'warning');
      return Promise.resolve({ success: false });
    };
    return {
      data,
      loadError: marksQuery.error || sessionsQuery.error || batchesQuery.error || null,
      approveAttendanceBatch: adminOnly,
      approveAttendanceRecordsByIds: adminOnly,
      rejectAttendanceBatch: adminOnly,
      editSingleStudentAttendanceRecord: adminOnly,
    };
  }

  return {
    data,
    loadError: marksQuery.error || sessionsQuery.error || batchesQuery.error || kidsQuery.error || null,
    approveAttendanceBatch: ({ adminNotes, ...target }) => review(idsOf(target), 'APPROVE', adminNotes),
    approveAttendanceRecordsByIds: ({ recordIds, adminNotes }) => review(recordIds, 'APPROVE', adminNotes),
    rejectAttendanceBatch: ({ reason, ...target }) => review(idsOf(target), 'REJECT', reason?.trim() || 'Returned for correction by Admin.'),
    /** The Admin's own mark is approved at once. */
    editSingleStudentAttendanceRecord: ({ studentId, batchId, date, sessionId, newStatus, reason }) => {
      const student = data.students.find((s) => s.id === studentId);
      const target = sessionId || data.classSchedules.find((s) => s.batchId === batchId && s.date === date && s.status !== 'Cancelled')?.id;
      if (!student || !target) {
        addToast(!target ? 'There is no class for this batch on that date.' : 'This kid is no longer enrolled.', 'error');
        return Promise.resolve({ success: false });
      }
      return run(
        () => markAttendance({ sessionId: target, entries: [{ childId: student.uuid, status: newStatus.toUpperCase() }], reason }),
        'Attendance saved.',
      );
    },
  };
}
