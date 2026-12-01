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
      sessionDate: date,
      date,
      sessionStartTime: entry.sessionStartTime || existingRec?.sessionStartTime || (resolvedBatch?.timing ? resolvedBatch.timing.split(' - ')[0] : '08:00 AM'),
      sessionEndTime: entry.sessionEndTime || existingRec?.sessionEndTime || (resolvedBatch?.timing ? resolvedBatch.timing.split(' - ')[1] : '09:00 AM'),
      status,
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
