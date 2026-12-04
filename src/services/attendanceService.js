/**
 * Little Spartans ZenConnect CRM - Location-Based Student Attendance Service
 *
 * Single source of truth validation, role-based access control, duplicate
 * prevention, and location-isolated filtering shared across Admin and Coach portals.
 *
 * ============================================================================
 * BACKEND INTEGRATION REQUIRED:
 * - GET /api/v1/attendance?location={loc}&date={yyyy-mm-dd}&program={prog}&batchId={id}&coachId={id}
 *   Returns attendance records scoped by branch & class.
 * - PUT /api/v1/attendance/batch
 *   Body: { location, batchId, date, entries: [{ studentId, status }] }
 *   Server must enforce:
 *     1. RBAC middleware: Admin can write any branch; Coach can only write
 *        batches/locations where coach_id === authenticated_user.coach_id.
 *     2. DB constraint: UNIQUE (student_id, batch_id, attendance_date) to
 *        prevent duplicate attendance records.
 *     3. Branch integrity check: student.location === batch.location.
 * ============================================================================
 */

export const ATTENDANCE_STATUSES = {
  PRESENT: 'Present',
  ABSENT: 'Absent',
  LEAVE: 'Leave',
  COMPENSATION: 'Compensation',
  NOT_MARKED: 'Not Marked'
};

export const ATTENDANCE_APPROVAL_STATUSES = {
  NOT_MARKED: 'Not Marked',
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  PENDING: 'Pending Admin Approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected'
};

/**
 * Validates whether an attendance record should be visible to parents in the Parent Portal.
 * Coach-submitted attendance must NEVER become visible before Admin approval.
 */
export function isRecordVisibleToParent(record) {
  if (!record) return false;
  if (record.approvalStatus) {
    return record.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED;
  }
  if (record.markedByRole === 'coach') {
    return false;
  }
  // Legacy non-coach baseline fallback
  return Boolean(record.status && record.status !== ATTENDANCE_STATUSES.NOT_MARKED);
}

/**
 * Validates that an athlete is actively enrolled in the specified batch and center.
 */
export function isChildActivelyEnrolledInBatch(student, batch) {
  if (!student || !batch) return false;
  if (student.status && String(student.status).toLowerCase() === 'inactive') return false;
  if (batch.center && student.center && String(batch.center).trim().toUpperCase() !== String(student.center).trim().toUpperCase()) {
    return false;
  }

  const bId = String(batch.id || '').trim().toLowerCase();
  const bName = String(batch.name || '').trim().toLowerCase();
  const enrolled = Array.isArray(student.enrolledClasses)
    ? student.enrolledClasses.map((x) => String(x).trim().toLowerCase())
    : [];
  const sBatchId = String(student.batchId || '').trim().toLowerCase();
  const sBatchName = String(student.batch || student.batchName || '').trim().toLowerCase();

  return Boolean(
    (bId && enrolled.includes(bId)) ||
    (bName && enrolled.includes(bName)) ||
    (bId && sBatchId === bId) ||
    (bName && sBatchName === bName) ||
    (Array.isArray(batch.enrolledStudentIds) && batch.enrolledStudentIds.includes(student.id)) ||
    (Array.isArray(batch.enrolledStudents) && batch.enrolledStudents.includes(student.name))
  );
}

/**
 * Checks whether a user role is authorized to mark or update attendance
 * for a given location and batch.
 */
export function validateAttendancePermission({
  role,
  coachProfile,
  batch,
  location,
  classSchedules = []
}) {
  if (role === 'admin') {
    return { allowed: true };
  }

  if (role === 'coach') {
    if (!coachProfile) {
      return { allowed: false, reason: 'Coach profile could not be verified.' };
    }
    if (!batch) {
      return { allowed: false, reason: 'A valid assigned batch is required for coaches.' };
    }

    const coachFirstName = (coachProfile.name || '').split(' ')[0].toLowerCase();
    const assignedViaBatch =
      batch.coachId === coachProfile.id ||
      (batch.additionalCoaches || []).some((c) => c.coachId === coachProfile.id) ||
      (batch.coach && coachFirstName && batch.coach.toLowerCase().includes(coachFirstName));

    const assignedViaSchedule = classSchedules.some(
      (sch) =>
        sch.status !== 'Cancelled' &&
        (sch.batchId === batch.id || sch.batch === batch.name) &&
        (sch.coachId === coachProfile.id ||
          (sch.additionalCoaches || []).some((c) => c.coachId === coachProfile.id) ||
          (sch.coachName && coachFirstName && sch.coachName.toLowerCase().includes(coachFirstName)))
    );

    if (!assignedViaBatch && !assignedViaSchedule) {
      return {
        allowed: false,
        reason: `Permission denied: ${batch.name} is not assigned to ${coachProfile.name}.`
      };
    }

    if (location && location !== 'All' && batch.center !== location) {
      return {
        allowed: false,
        reason: `Location mismatch: ${batch.name} belongs to ${batch.center}, not ${location}.`
      };
    }

    return { allowed: true };
  }

  return {
    allowed: false,
    reason: 'Role-based access denied: Only Admin or assigned Coach can record attendance.'
  };
}

/**
 * Resolves the batches assigned to a specific coach across standing classes and published schedules.
 */
export function getCoachAssignedBatches({ coachProfile, classes = [], classSchedules = [] }) {
  if (!coachProfile) return [];
  const coachFirstName = (coachProfile.name || '').split(' ')[0].toLowerCase();

  const matchingBatchIds = new Set();

  classes.forEach((cls) => {
    if (
      cls.coachId === coachProfile.id ||
      (cls.additionalCoaches || []).some((c) => c.coachId === coachProfile.id) ||
      (cls.coach && coachFirstName && cls.coach.toLowerCase().includes(coachFirstName))
    ) {
      matchingBatchIds.add(cls.id);
    }
  });

  const matchingClasses = classes.filter((cls) => matchingBatchIds.has(cls.id));
  const resultBatches = [...matchingClasses];

  classSchedules.forEach((sch) => {
    if (sch.status === 'Cancelled') return;

    const isAssigned =
      sch.coachId === coachProfile.id ||
      (sch.additionalCoaches || []).some((c) => c.coachId === coachProfile.id) ||
      (sch.coachName && coachFirstName && sch.coachName.toLowerCase().includes(coachFirstName)) ||
      (sch.replacement &&
        sch.replacement.status === 'Active' &&
        (sch.replacement.replacementCoachId === coachProfile.id ||
          (coachFirstName && sch.replacement.replacementCoachName?.toLowerCase().includes(coachFirstName))));

    if (isAssigned) {
      if (sch.batchId) {
        matchingBatchIds.add(sch.batchId);
      }
      const batchIdentifier = sch.batchId || sch.batch;
      const alreadyInList = resultBatches.some((b) => b.id === batchIdentifier || b.name === sch.batch);
      if (!alreadyInList) {
        resultBatches.push({
          id: sch.batchId || `SCH_BATCH_${sch.id}`,
          name: sch.batch || sch.className,
          center: sch.location,
          program: sch.program,
          timing: `${sch.startTime} - ${sch.endTime}`,
          isEmergencyCover: Boolean(
            sch.replacement &&
              sch.replacement.status === 'Active' &&
              (sch.replacement.replacementCoachId === coachProfile.id ||
                (coachFirstName && sch.replacement.replacementCoachName?.toLowerCase().includes(coachFirstName)))
          ),
        });
      }
    }
  });

  return resultBatches;
}

/**
 * Filters students for attendance strictly by location, program, batch, coach, and search.
 */
export function filterStudentsForAttendance(
  students = [],
  classes = [],
  { location = 'All', program = 'All', batchId = 'All', coach = 'All', search = '' } = {}
) {
  const query = search.trim().toLowerCase();
  const selectedBatchObj = batchId !== 'All' ? classes.find((c) => c.id === batchId) : null;

  return students.filter((student) => {
    // 1. Strict location isolation
    if (location !== 'All' && student.center !== location) {
      return false;
    }

    // 2. Program filter
    if (program !== 'All' && student.program !== program) {
      return false;
    }

    // 3. Batch filter: verify student belongs to the batch's location AND active enrollment
    if (batchId !== 'All') {
      if (selectedBatchObj) {
        if (!isChildActivelyEnrolledInBatch(student, selectedBatchObj)) {
          return false;
        }
      } else {
        const enrolled = Array.isArray(student.enrolledClasses)
          ? student.enrolledClasses.includes(batchId)
          : false;
        if (!enrolled && student.batchId !== batchId && student.batch !== batchId && student.batchName !== batchId) {
          return false;
        }
      }
    }

    // 4. Coach filter
    if (coach !== 'All') {
      const coachMatchesStudent =
        student.coachName && student.coachName.toLowerCase().includes(coach.toLowerCase());
      const coachMatchesBatch =
        selectedBatchObj &&
        selectedBatchObj.coach &&
        selectedBatchObj.coach.toLowerCase().includes(coach.toLowerCase());

      if (!coachMatchesStudent && !coachMatchesBatch) {
        return false;
      }
    }

    // 5. Search filter
    if (query) {
      const matches =
        student.name?.toLowerCase().includes(query) ||
        student.id?.toLowerCase().includes(query) ||
        student.program?.toLowerCase().includes(query);
      if (!matches) return false;
    }

    return true;
  });
}

/**
 * Looks up a student's saved attendance status for a given date and batch/location.
 * Returns 'Present' | 'Absent' | 'Not Marked'.
 */
export function getSavedAttendanceRecord(records = [], { studentId, childId, batchId = 'All', date, location = 'All' } = {}) {
  const targetId = studentId || childId;
  return records.find((rec) => {
    const recId = rec.studentId || rec.childId;
    if (recId !== targetId || (rec.date !== date && rec.sessionDate !== date)) return false;
    if (location !== 'All' && rec.location !== location) return false;
    if (batchId !== 'All' && rec.batchId !== batchId) return false;
    return true;
  }) || null;
}

/**
 * Resolves the primary batch object for a student when Admin edits attendance in "All" batch mode.
 */
export function resolveStudentBatch(student, classes = [], preferredBatchId = 'All') {
  if (preferredBatchId && preferredBatchId !== 'All') {
    const exact = classes.find((c) => c.id === preferredBatchId && c.center === student.center);
    if (exact) return exact;
  }

  const enrolledIds = Array.isArray(student.enrolledClasses) ? student.enrolledClasses : [];
  const enrolledMatch = classes.find(
    (c) => enrolledIds.includes(c.id) && c.center === student.center
  );
  if (enrolledMatch) return enrolledMatch;

  return (
    classes.find((c) => c.center === student.center && c.program === student.program) ||
    classes.find((c) => c.center === student.center) ||
    null
  );
}

/**
 * Upserts attendance records cleanly, preventing duplicate (studentId, batchId, date) rows
 * and ensuring records never mix across different academy locations.
 */
export function upsertBatchAttendanceRecords(
  existingRecords = [],
  {
    entries = [],
    date,
    location = 'All',
    batchId = 'All',
    students = [],
    classes = [],
    classSchedules = [],
    role,
    coachProfile = null,
    markedBy = 'Admin',
    approvalStatus = null,
    reason = '',
    submissionNotes = ''
  }
) {
  if (!date) {
    return { success: false, error: 'Attendance date is required.' };
  }

  if (!entries || entries.length === 0) {
    return { success: false, error: 'No student attendance entries to save.' };
  }

  // If coach role, pre-verify batch & location ownership
  if (role === 'coach') {
    const targetBatch = classes.find((c) => c.id === batchId);
    const perm = validateAttendancePermission({
      role,
      coachProfile,
      batch: targetBatch,
      location,
      classSchedules
    });
    if (!perm.allowed) {
      return { success: false, error: perm.reason };
    }
  } else if (role !== 'admin') {
    return { success: false, error: 'Unauthorized role for attendance submission.' };
  }

  // Map existing records by composite key `${date}::${batchId}::${studentId}` to guarantee zero duplicates
  const recordMap = new Map();
  existingRecords.forEach((rec) => {
    const key = `${rec.date}::${rec.batchId}::${rec.studentId}`;
    recordMap.set(key, rec);
  });

  const nowIso = new Date().toISOString();
  let savedCount = 0;

  // Determine effective default approval status
  const defaultApprovalStatus = role === 'coach'
    ? ATTENDANCE_APPROVAL_STATUSES.PENDING
    : ATTENDANCE_APPROVAL_STATUSES.APPROVED;

  const targetApprovalStatus = approvalStatus || defaultApprovalStatus;

  for (const entry of entries) {
    const { studentId, status } = entry;
    const student = students.find((s) => s.id === studentId);
    if (!student) continue;

    // Never mix attendance records between different locations
    if (location !== 'All' && student.center !== location) {
      return {
        success: false,
        error: `Location integrity violation: Student ${student.name} belongs to ${student.center}, not ${location}.`
      };
    }

    const resolvedBatch = resolveStudentBatch(student, classes, batchId);
    const effectiveBatchId = resolvedBatch?.id || (batchId !== 'All' ? batchId : 'UNASSIGNED');
    const effectiveBatchName = resolvedBatch?.name || `${student.program} Batch`;
    const effectiveLocation = student.center;
    const effectiveCoachId = resolvedBatch?.coachId || coachProfile?.id || '';
    const effectiveCoachName = resolvedBatch?.coach || student.coachName || 'Assigned Coach';

    const compositeKey = `${date}::${effectiveBatchId}::${studentId}`;
    const existingRec = recordMap.get(compositeKey);

    if (status === ATTENDANCE_STATUSES.NOT_MARKED) {
      // Remove any existing marked entry if explicitly reset to Not Marked
      if (recordMap.has(compositeKey)) {
        recordMap.delete(compositeKey);
      }
      continue;
    }

    const validStatuses = [
      ATTENDANCE_STATUSES.PRESENT,
      ATTENDANCE_STATUSES.ABSENT,
      ATTENDANCE_STATUSES.LEAVE,
      ATTENDANCE_STATUSES.COMPENSATION
    ];

    if (!validStatuses.includes(status)) {
      return {
        success: false,
        error: `Invalid attendance status "${status}" for ${student.name}. Allowed: Present, Absent, Leave, or Compensation.`
      };
    }

    const existingAudit = Array.isArray(existingRec?.auditTrail) ? existingRec.auditTrail : [];
    const statusChanged = existingRec ? existingRec.status !== status : true;
    const approvalChanged = existingRec ? existingRec.approvalStatus !== targetApprovalStatus : true;

    const nextAuditTrail = [...existingAudit];
    if (statusChanged || approvalChanged || reason) {
      nextAuditTrail.push({
        id: `AUD-${Date.now()}-${student.id}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowIso,
        action: !existingRec
          ? (role === 'coach' ? 'Submitted' : 'Created & Approved')
          : (statusChanged ? 'Attendance Edited' : (approvalChanged ? `Status -> ${targetApprovalStatus}` : 'Updated')),
        actorId: coachProfile?.id || (role === 'coach' ? 'COACH' : 'ADMIN'),
        actorName: markedBy,
        actorRole: role === 'coach' ? 'Coach' : 'Admin',
        oldStatus: existingRec?.status || null,
        newStatus: status,
        oldApprovalStatus: existingRec?.approvalStatus || null,
        newApprovalStatus: targetApprovalStatus,
        reason: reason || (role === 'coach' ? 'Batch attendance submitted by Coach' : 'Attendance verified & saved by Admin')
      });
    }

    const updatedRecord = {
      id: entry.id || existingRec?.id || `ATT-${date}-${effectiveBatchId}-${studentId}`,
      childId: student.childId || student.id,
      studentId,
      childName: student.name,
      studentName: student.name,
      parentId: student.parentId || 'LS-KKN-2026-001',
      parentName: student.parentName || '',
      parentPhone: student.parentPhone || student.phone || '',
      parentEmail: student.parentEmail || student.email || '',
      coachId: effectiveCoachId,
      coachName: effectiveCoachName,
      locationId: student.locationId || (effectiveLocation === 'KK NAGAR' ? 'LOC-002' : 'LOC-001'),
      location: effectiveLocation,
      programId: student.programId || (student.program === 'Athletics' ? 'PROG-ATH' : 'PROG-001'),
      program: student.program,
      batchId: effectiveBatchId,
      batchName: effectiveBatchName,
      sessionId: entry.sessionId || existingRec?.sessionId || null,
      sessionDate: date,
      date,
      sessionStartTime: entry.sessionStartTime || existingRec?.sessionStartTime || (resolvedBatch?.timing ? resolvedBatch.timing.split(' - ')[0] : '08:00 AM'),
      sessionEndTime: entry.sessionEndTime || existingRec?.sessionEndTime || (resolvedBatch?.timing ? resolvedBatch.timing.split(' - ')[1] : '09:00 AM'),
      status,
      coachSubmittedStatus: role === 'coach' ? status : (existingRec?.coachSubmittedStatus || existingRec?.status || null),
      approvalStatus: targetApprovalStatus,
      submittedBy: role === 'coach' ? (coachProfile?.id || 'COACH') : (existingRec?.submittedBy || markedBy),
      submittedByName: role === 'coach' ? (coachProfile?.name || markedBy) : (existingRec?.submittedByName || markedBy),
      submittedByRole: role === 'coach' ? 'coach' : (existingRec?.submittedByRole || 'admin'),
      submittedAt: role === 'coach' ? nowIso : (existingRec?.submittedAt || nowIso),
      approvedBy: targetApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED
        ? (role === 'admin' ? markedBy : (existingRec?.approvedBy || markedBy))
        : null,
      approvedAt: targetApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED
        ? (existingRec?.approvedAt || nowIso)
        : null,
      rejectedBy: targetApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.REJECTED
        ? (role === 'admin' ? markedBy : existingRec?.rejectedBy)
        : null,
      rejectedAt: targetApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.REJECTED
        ? (existingRec?.rejectedAt || nowIso)
        : null,
      rejectionReason: targetApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.REJECTED
        ? (reason || existingRec?.rejectionReason || 'Attendance returned for correction')
        : null,
      auditTrail: nextAuditTrail,
      coachRemarks: entry.coachRemarks || entry.remarks || existingRec?.coachRemarks || (status === ATTENDANCE_STATUSES.COMPENSATION ? 'Compensation Session' : ''),
      adminNotes: entry.adminNotes || submissionNotes || existingRec?.adminNotes || '',
      compensationSessionId: entry.compensationSessionId || existingRec?.compensationSessionId || null,
      markedBy,
      markedByRole: role,
      createdAt: entry.createdAt || existingRec?.createdAt || nowIso,
      updatedAt: nowIso
    };

    recordMap.set(compositeKey, updatedRecord);
    savedCount += 1;
  }

  // Sort newest dates first
  const nextRecords = Array.from(recordMap.values()).sort((a, b) =>
    b.date.localeCompare(a.date) || a.studentName.localeCompare(b.studentName)
  );

  return {
    success: true,
    records: nextRecords,
    savedCount
  };
}

/**
 * Aggregates attendance records into high-level batch session submissions
 * for Admin review queue, status filters, and approval/rejection workflows.
 */
export function getAttendanceBatchSubmissions({
  attendanceRecords = [],
  classes = [],
  classSchedules = []
} = {}) {
  const groups = new Map();

  attendanceRecords.forEach((rec) => {
    if (!rec.date || !rec.batchId) return;
    const key = `${rec.date}::${rec.batchId}`;

    if (!groups.has(key)) {
      const matchedBatch = classes.find((c) => c.id === rec.batchId);
      const matchedSchedule = classSchedules.find(
        (s) => (s.batchId === rec.batchId || s.batch === rec.batchName) && s.date === rec.date
      );

      groups.set(key, {
        key,
        date: rec.date,
        batchId: rec.batchId,
        batchName: rec.batchName || matchedBatch?.name || 'Batch',
        location: rec.location || matchedBatch?.center || 'KK NAGAR',
        program: rec.program || matchedBatch?.program || 'Sports',
        coachId: rec.coachId || matchedBatch?.coachId || '',
        coachName: rec.coachName || matchedBatch?.coach || 'Assigned Coach',
        sessionTime: matchedSchedule
          ? `${matchedSchedule.startTime} - ${matchedSchedule.endTime}`
          : (rec.sessionStartTime && rec.sessionEndTime ? `${rec.sessionStartTime} - ${rec.sessionEndTime}` : (matchedBatch?.timing || '08:00 AM - 09:00 AM')),
        submittedAt: rec.submittedAt || rec.createdAt,
        submittedByName: rec.submittedByName || rec.markedBy || 'Coach',
        submittedByRole: rec.submittedByRole || 'coach',
        approvedBy: rec.approvedBy || null,
        approvedAt: rec.approvedAt || null,
        rejectedBy: rec.rejectedBy || null,
        rejectedAt: rec.rejectedAt || null,
        rejectionReason: rec.rejectionReason || null,
        totalStudents: 0,
        presentCount: 0,
        absentCount: 0,
        notMarkedCount: 0,
        records: []
      });
    }

    const group = groups.get(key);
    group.totalStudents += 1;
    if (rec.status === ATTENDANCE_STATUSES.PRESENT) group.presentCount += 1;
    else if (rec.status === ATTENDANCE_STATUSES.ABSENT) group.absentCount += 1;
    else group.notMarkedCount += 1;

    // Latest audit / submission metadata
    if (rec.submittedAt && (!group.submittedAt || rec.submittedAt > group.submittedAt)) {
      group.submittedAt = rec.submittedAt;
    }
    if (rec.approvedAt && (!group.approvedAt || rec.approvedAt > group.approvedAt)) {
      group.approvedAt = rec.approvedAt;
    }
    if (rec.rejectedAt && (!group.rejectedAt || rec.rejectedAt > group.rejectedAt)) {
      group.rejectedAt = rec.rejectedAt;
    }
    if (rec.rejectionReason) {
      group.rejectionReason = rec.rejectionReason;
    }

    group.records.push(rec);
  });

  // Determine overall batch approval status:
  // If all Approved -> Approved
  // Else if any Pending -> Pending Admin Approval
  // Else if any Rejected -> Rejected
  // Otherwise default to Pending Admin Approval
  return Array.from(groups.values()).map((g) => {
    const statuses = g.records.map((r) => r.approvalStatus);
    let overallStatus = ATTENDANCE_APPROVAL_STATUSES.PENDING;

    if (statuses.length > 0 && statuses.every((s) => s === ATTENDANCE_APPROVAL_STATUSES.APPROVED)) {
      overallStatus = ATTENDANCE_APPROVAL_STATUSES.APPROVED;
    } else if (statuses.some((s) => s === ATTENDANCE_APPROVAL_STATUSES.REJECTED)) {
      overallStatus = ATTENDANCE_APPROVAL_STATUSES.REJECTED;
    } else if (statuses.some((s) => s === ATTENDANCE_APPROVAL_STATUSES.PENDING)) {
      overallStatus = ATTENDANCE_APPROVAL_STATUSES.PENDING;
    }

    return {
      ...g,
      approvalStatus: overallStatus
    };
  }).sort((a, b) => b.date.localeCompare(a.date) || (b.submittedAt || '').localeCompare(a.submittedAt || ''));
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats 24-hour ("16:00") or 12-hour ("04:00 PM") strings cleanly as "4:00 PM".
 */
export function formatClockTime(timeStr) {
  const raw = String(timeStr || '').trim();
  if (!raw) return '';
  const ampmMatch = raw.match(/^0?(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampmMatch) {
    return `${Number(ampmMatch[1])}:${ampmMatch[2]} ${ampmMatch[3].toUpperCase()}`;
  }
  const h24Match = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (h24Match) {
    const h = Number(h24Match[1]);
    const m = h24Match[2];
    const suffix = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return `${hour12}:${m} ${suffix}`;
  }
  return raw;
}

/**
 * Formats session start and end times into "4:00 PM – 5:00 PM".
 */
export function formatSessionTimeRange(startTime, endTime) {
  const start = formatClockTime(startTime);
  const end = formatClockTime(endTime);
  if (start && end) return `${start} – ${end}`;
  return start || end || '—';
}

/**
 * Formats a YYYY-MM-DD date string safely in local calendar time as { weekday: 'Mon', formattedDate: '01 Dec 2026', full: 'Mon, 01 Dec 2026' }.
 */
export function formatSessionDateDisplay(dateStr) {
  const raw = String(dateStr || '').trim();
  const ymd = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!ymd) {
    return { weekday: '', formattedDate: raw || '—', full: raw || '—' };
  }
  const year = Number(ymd[1]);
  const monthIdx = Number(ymd[2]) - 1;
  const day = Number(ymd[3]);
  const d = new Date(year, monthIdx, day);
  if (Number.isNaN(d.getTime())) {
    return { weekday: '', formattedDate: raw, full: raw };
  }
  const weekday = WEEKDAY_NAMES[d.getDay()] || '';
  const dayPadded = String(day).padStart(2, '0');
  const monthLabel = MONTH_NAMES[monthIdx] || '';
  const formattedDate = `${dayPadded} ${monthLabel} ${year}`;
  return {
    weekday,
    formattedDate,
    full: weekday ? `${weekday}, ${formattedDate}` : formattedDate
  };
}

/**
 * Formats a scheduled session dropdown label: "Mon, 01 Dec 2026 • 4:00 PM – 5:00 PM".
 */
export function formatScheduledSessionLabel(schedule) {
  if (!schedule) return '';
  const dateInfo = formatSessionDateDisplay(schedule.date);
  const timeRange = formatSessionTimeRange(schedule.startTime, schedule.endTime);
  if (timeRange === '—') return dateInfo.full;
  return `${dateInfo.full} • ${timeRange}`;
}

/**
 * Resolves the assigned coach for a scheduled session or batch (accounting for active coach replacements).
 * Returns "Not Assigned" if no coach is mapped.
 */
export function resolveSessionCoach({ schedule = null, batch = null, coaches = [] } = {}) {
  const isMeaningfulName = (val) => {
    const clean = String(val || '').trim();
    return clean && !/^(unassigned|not assigned|none|tbd|-|—)$/i.test(clean);
  };
  const findCoachById = (cid) => {
    if (!cid) return '';
    const found = (coaches || []).find((c) => c.id === cid);
    return isMeaningfulName(found?.name) ? found.name.trim() : '';
  };

  if (schedule?.replacement && schedule.replacement.status === 'Active') {
    if (isMeaningfulName(schedule.replacement.replacementCoachName)) {
      return schedule.replacement.replacementCoachName.trim();
    }
    const repById = findCoachById(schedule.replacement.replacementCoachId);
    if (repById) return repById;
  }

  if (schedule) {
    if (isMeaningfulName(schedule.coachName)) return schedule.coachName.trim();
    if (isMeaningfulName(schedule.coach)) return schedule.coach.trim();
    const schById = findCoachById(schedule.coachId);
    if (schById) return schById;
    if (Array.isArray(schedule.additionalCoaches) && schedule.additionalCoaches.length > 0) {
      const alt = schedule.additionalCoaches[0];
      if (isMeaningfulName(alt?.coachName)) return alt.coachName.trim();
    }
  }

  if (batch) {
    if (isMeaningfulName(batch.coach)) return batch.coach.trim();
    if (isMeaningfulName(batch.coachName)) return batch.coachName.trim();
    const batchById = findCoachById(batch.coachId);
    if (batchById) return batchById;
  }

  return 'Not Assigned';
}

/**
 * Normalizes a schedule's status into { label: 'Active Session' | 'Completed' | 'Cancelled', tone }.
 */
export function resolveSessionStatus(schedule) {
  if (!schedule) return null;
  const raw = String(schedule.status || 'Scheduled').trim().toLowerCase();
  if (raw === 'cancelled' || raw === 'canceled') {
    return { label: 'Cancelled', tone: 'cancelled' };
  }
  if (raw === 'completed' || raw === 'done') {
    return { label: 'Completed', tone: 'completed' };
  }
  return { label: 'Active Session', tone: 'active' };
}

/**
 * Computes active enrolled student count for a batch across students & confirmed program enrollments.
 */
export function getActiveEnrolledCount({ batch = null, students = [], programEnrollments = [] } = {}) {
  if (!batch) {
    return { count: 0, label: 'No Enrolled Students' };
  }
  const enrolledIds = new Set();
  const inactiveIds = new Set(
    (students || [])
      .filter((s) => s.status && String(s.status).toLowerCase() === 'inactive')
      .map((s) => s.id)
  );

  (students || []).forEach((s) => {
    if (isChildActivelyEnrolledInBatch(s, batch)) {
      enrolledIds.add(s.id);
    }
  });

  const bId = String(batch.id || '').trim().toLowerCase();
  const bName = String(batch.name || '').trim().toLowerCase();
  (programEnrollments || []).forEach((enr) => {
    if (enr.status && enr.status !== 'Enrolled') return;
    const eBatchId = String(enr.batchId || '').trim().toLowerCase();
    const eBatchName = String(enr.batchName || '').trim().toLowerCase();
    if ((bId && eBatchId === bId) || (bName && eBatchName === bName)) {
      const targetId = enr.childId || enr.studentId;
      if (targetId && !inactiveIds.has(targetId)) {
        enrolledIds.add(targetId);
      }
    }
  });

  const count = enrolledIds.size;
  return {
    count,
    label: count === 0 ? 'No Enrolled Students' : `${count} ${count === 1 ? 'Kid' : 'Kids'}`
  };
}

/**
 * Returns true ONLY when no attendance has been submitted by a Coach (Not Marked / Not Submitted).
 */
export function isAttendanceRecordMissed(record) {
  if (!record) return true;
  const st = String(record.status || '').trim();
  const ap = String(record.approvalStatus || '').trim();
  return (
    !st ||
    st === ATTENDANCE_STATUSES.NOT_MARKED ||
    ap === ATTENDANCE_APPROVAL_STATUSES.NOT_MARKED ||
    ap === 'Not Submitted'
  );
}

/**
 * Validates whether a record has a valid markable attendance status eligible for Admin approval.
 */
export function isValidRecordForApproval(record) {
  if (!record) return false;
  const st = String(record.status || '').trim();
  const ap = String(record.approvalStatus || '').trim();
  if (ap === ATTENDANCE_APPROVAL_STATUSES.APPROVED) return false;
  return st === ATTENDANCE_STATUSES.PRESENT || st === ATTENDANCE_STATUSES.ABSENT;
}

/**
 * Validates role-based and workflow constraints for Admin attendance edits.
 */
export function validateAdminCorrectionPermission({
  role,
  record,
  newStatus,
  reason,
  onlyMissed = false
} = {}) {
  if (role !== 'admin') {
    return { allowed: false, error: 'Unauthorized role: Only Admin can edit attendance records.' };
  }
  if (!String(reason || '').trim()) {
    return { allowed: false, error: 'Correction reason is required.' };
  }
  if (newStatus !== ATTENDANCE_STATUSES.PRESENT && newStatus !== ATTENDANCE_STATUSES.ABSENT) {
    return { allowed: false, error: 'Admin can only record Present or Absent for student attendance.' };
  }
  if (onlyMissed && !isAttendanceRecordMissed(record)) {
    return {
      allowed: false,
      error: 'Coach-submitted attendance cannot be overwritten without explicit review.'
    };
  }
  return { allowed: true };
}
