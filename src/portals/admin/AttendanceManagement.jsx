import React, { useState, useMemo, useEffect } from 'react';
import {
  MapPin,
  Calendar,
  Search,
  Save,
  ChevronLeft,
  ChevronRight,
  Users,
  Check,
  X,
  Clock,
  Download,
  Layers,
  User,
  Hash,
  ChevronDown,
  RotateCcw,
  MoreHorizontal,
  Edit3,
  CheckCircle2,
  XCircle,
  History,
  AlertCircle,
  ShieldCheck,
  Phone,
  Send,
  Lock,
  Eye
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { useAttendanceApi } from '../../features/attendance/useAttendanceApi';
import { getCommonLocations } from '../../services/locationService';
import { isProgramAvailableAtLocation } from '../../services/programCatalogService';
import {
  ATTENDANCE_STATUSES,
  ATTENDANCE_APPROVAL_STATUSES,
  filterStudentsForAttendance,
  getSavedAttendanceRecord,
  resolveStudentBatch,
  getAttendanceBatchSubmissions,
  isChildActivelyEnrolledInBatch,
  isAttendanceRecordMissed,
  isValidRecordForApproval,
  formatScheduledSessionLabel
} from '../../services/attendanceService';
import Modal from '../../components/common/Modal';
import { csvLine } from '../../features/reports/exportOptions';
import { DateInput } from '../../components/common/DateTimeInputs';
import AppSelect from '../../components/common/AppSelect';

function formatReadableTimestamp(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

function ApprovalStatusBadge({ status }) {
  if (!status || status === ATTENDANCE_APPROVAL_STATUSES.NOT_MARKED) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
        <span>Not Submitted</span>
      </span>
    );
  }
  if (status === ATTENDANCE_APPROVAL_STATUSES.APPROVED) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
        <span>Approved</span>
      </span>
    );
  }
  if (status === ATTENDANCE_APPROVAL_STATUSES.REJECTED) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-50 text-rose-700 border border-rose-200">
        <XCircle className="w-3 h-3 text-rose-600" />
        <span>Rejected</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-50 text-amber-800 border border-amber-200">
      <Clock className="w-3 h-3 text-amber-600" />
      <span>Pending Approval</span>
    </span>
  );
}

export default function AttendanceManagement({
  initialLocation,
  initialCoach,
  allowedLocations,
  allowedCoaches,
  fixedLocation = false,
  fixedCoach = false,
  portalRole = 'admin',
} = {}) {
  const isSuperCoachViewOnly = portalRole === 'super_coach';
  const { addToast } = useCrm();
  const {
    data,
    loadError,
    approveAttendanceBatch,
    approveAttendanceRecordsByIds,
    rejectAttendanceBatch,
    editSingleStudentAttendanceRecord
  } = useAttendanceApi(portalRole === 'admin' || isSuperCoachViewOnly, { viewOnly: isSuperCoachViewOnly });

  const todayYmd = useMemo(() => new Date().toLocaleDateString('en-CA'), []);
  const allLocations = getCommonLocations(data);
  const commonLocations = useMemo(() => {
    if (allowedLocations && allowedLocations.length > 0) {
      return allLocations.filter(loc => allowedLocations.includes(loc.name));
    }
    return allLocations;
  }, [allLocations, allowedLocations]);

  const defaultLoc = initialLocation || (allowedLocations && allowedLocations[0]) || 'All';
  const defaultCoach = initialCoach || 'All';

  // Primary View Switch: 'register' | 'review_queue' | 'history'
  const [adminViewMode, setAdminViewMode] = useState('register');
  const [queueStatusFilter, setQueueStatusFilter] = useState('Pending Admin Approval');
  const [reviewedRecordIds, setReviewedRecordIds] = useState([]);
  const [selectedQueueRecordIds, setSelectedQueueRecordIds] = useState([]);

  const markRecordReviewed = (recId) => {
    if (!recId) return;
    setReviewedRecordIds(prev => (prev.includes(recId) ? prev : [...prev, recId]));
  };

  // Attendance History state
  const [historyDate, setHistoryDate] = useState(''); // Empty = all previous dates
  const [historyPage, setHistoryPage] = useState(1);
  const [detailsModalRow, setDetailsModalRow] = useState(null);

  // Dependent Filters
  const [selectedLocation, setSelectedLocation] = useState(defaultLoc);
  const [selectedProgram, setSelectedProgram] = useState('All');
  const [selectedBatchId, setSelectedBatchId] = useState('All');
  const [selectedScheduleId, setSelectedScheduleId] = useState('');
  const [selectedDate, setSelectedDate] = useState(todayYmd);
  const [selectedCoach, setSelectedCoach] = useState(defaultCoach);
  const [selectedApprovalStatus, setSelectedApprovalStatus] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  // Draft edits keyed by `${studentId}::${batchId}::${date}::${location}`
  const [draftStatuses, setDraftStatuses] = useState({});

  // Three-dot Row Menu state (using fixed screen coordinates to avoid table clipping)
  const [openMenuRow, setOpenMenuRow] = useState(null); // { row, top, right }

  // Row & Batch Action Modals
  const [editModalRow, setEditModalRow] = useState(null);
  const [editNewStatus, setEditNewStatus] = useState('Present');
  const [editReason, setEditReason] = useState('');
  const [editConfirmed, setEditConfirmed] = useState(false);

  const [approveModalTarget, setApproveModalTarget] = useState(null); // { batchId, batchName, date, location, studentIds?, studentName? }
  const [approveNotes, setApproveNotes] = useState('');

  const [rejectModalTarget, setRejectModalTarget] = useState(null); // { batchId, batchName, date, location, studentIds?, studentName? }
  const [rejectReason, setRejectReason] = useState('');

  const [historyModalRow, setHistoryModalRow] = useState(null);

  // Close three-dot menu on outside click or scroll
  useEffect(() => {
    if (!openMenuRow) return;
    const handleClose = (e) => {
      if (!e.target.closest('.attendance-row-menu-container')) {
        setOpenMenuRow(null);
      }
    };
    const handleScroll = () => setOpenMenuRow(null);
    document.addEventListener('mousedown', handleClose);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleClose);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [openMenuRow]);

  // Scoped base classes & students
  const scopedBaseClasses = useMemo(() => {
    let list = data.classes || [];
    if (allowedLocations && allowedLocations.length > 0) {
      list = list.filter(c => allowedLocations.includes(c.center));
    }
    return list;
  }, [data.classes, allowedLocations]);

  const scopedBaseStudents = useMemo(() => {
    let list = data.students || [];
    if (allowedLocations && allowedLocations.length > 0) {
      list = list.filter(s => allowedLocations.includes(s.center));
    }
    return list;
  }, [data.students, allowedLocations]);

  // Dependent: Location -> Classes
  const locationScopedClasses = useMemo(() => {
    return scopedBaseClasses.filter(
      c =>
        (c.status || 'Active') !== 'Inactive' &&
        (selectedLocation === 'All' || c.center?.toLowerCase() === selectedLocation.toLowerCase())
    );
  }, [scopedBaseClasses, selectedLocation]);

  // Dependent: Location -> Programs (only active programs available at the selected location)
  const availablePrograms = useMemo(() => {
    const programMap = new Map();
    const addProg = (name) => {
      const clean = String(name || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!programMap.has(key)) programMap.set(key, clean);
    };

    (data.programs || []).forEach(prog => {
      if ((prog.status || 'Active') !== 'Active') return;
      if (isProgramAvailableAtLocation(prog, selectedLocation, commonLocations)) {
        addProg(prog.name);
      }
    });

    locationScopedClasses.forEach(c => {
      if (c.program) addProg(c.program);
    });

    scopedBaseStudents.forEach(s => {
      if (
        (selectedLocation === 'All' || s.center?.toLowerCase() === selectedLocation.toLowerCase()) &&
        s.program
      ) {
        addProg(s.program);
      }
    });

    return Array.from(programMap.values());
  }, [data.programs, commonLocations, locationScopedClasses, scopedBaseStudents, selectedLocation]);

  // Dependent: Location + Program -> Batches
  const availableBatches = useMemo(() => {
    return locationScopedClasses.filter(
      c => selectedProgram === 'All' || c.program?.toLowerCase() === selectedProgram.toLowerCase()
    );
  }, [locationScopedClasses, selectedProgram]);

  // Dependent: Location + Program + Batch -> Scheduled Sessions
  const availableScheduledSessions = useMemo(() => {
    const targetBatchObj =
      selectedBatchId !== 'All'
        ? (data.classes || []).find(c => c.id === selectedBatchId)
        : null;

    return (data.classSchedules || [])
      .filter(sch => {
        if (adminViewMode !== 'register' && sch.status === 'Cancelled') return false;
        if (
          selectedLocation !== 'All' &&
          sch.location?.toLowerCase() !== selectedLocation.toLowerCase()
        ) {
          return false;
        }
        if (
          selectedProgram !== 'All' &&
          sch.program?.toLowerCase() !== selectedProgram.toLowerCase()
        ) {
          return false;
        }
        if (selectedBatchId !== 'All') {
          const idMatches = sch.batchId === selectedBatchId;
          const nameMatches =
            targetBatchObj &&
            sch.batch &&
            sch.batch.toLowerCase() === targetBatchObj.name?.toLowerCase();
          if (!idMatches && !nameMatches) return false;
        }
        return true;
      })
      .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.startTime || '').localeCompare(b.startTime || ''));
  }, [data.classSchedules, data.classes, adminViewMode, selectedLocation, selectedProgram, selectedBatchId]);

  const availableCoaches = useMemo(() => {
    const coachNames = new Set();
    locationScopedClasses.forEach(c => {
      if (c.coach) coachNames.add(c.coach);
    });
    scopedBaseStudents.forEach(s => {
      if ((selectedLocation === 'All' || s.center === selectedLocation) && s.coachName) {
        coachNames.add(s.coachName);
      }
    });
    return Array.from(coachNames);
  }, [locationScopedClasses, scopedBaseStudents, selectedLocation]);

  // Dependent filter change handlers (reset downstream filters cleanly)
  const handleLocationChange = (nextLocation) => {
    setSelectedLocation(nextLocation);
    setSelectedProgram('All');
    setSelectedBatchId('All');
    setSelectedScheduleId('');
    setSelectedCoach('All');
    setCurrentPage(1);
    setHistoryPage(1);
  };

  const handleProgramChange = (nextProg) => {
    setSelectedProgram(nextProg);
    setSelectedBatchId('All');
    setSelectedScheduleId('');
    setCurrentPage(1);
    setHistoryPage(1);
  };

  const handleBatchChange = (nextBatchId) => {
    setSelectedBatchId(nextBatchId);
    setSelectedScheduleId('');
    setCurrentPage(1);
    setHistoryPage(1);
  };

  // Resolve Parent Info helper
  const resolveParentDetails = (student, savedRecord) => {
    if (student.parentId) {
      const par = (data.parents || []).find(p => p.id === student.parentId);
      if (par) {
        return {
          name: par.name || student.parentName || 'Parent',
          phone: par.phone || par.mobile || student.parentPhone || '—'
        };
      }
    }
    if (student.parentName || student.parentPhone) {
      return {
        name: student.parentName || 'Registered Parent',
        phone: student.parentPhone || student.phone || '—'
      };
    }
    if (student.parentEmail) {
      const acc = (data.userAccounts || []).find(
        a => a.email && a.email.toLowerCase() === student.parentEmail.toLowerCase()
      );
      if (acc) {
        return {
          name: acc.name || 'Registered Parent',
          phone: acc.phone || '—'
        };
      }
    }
    return {
      name: savedRecord?.parentName || 'Registered Parent',
      phone: savedRecord?.parentPhone || '—'
    };
  };

  // =========================================================================
  // AGGREGATED BATCH SUBMISSIONS FOR ADMIN REVIEW QUEUE
  // =========================================================================
  const allBatchSubmissions = useMemo(() => {
    return getAttendanceBatchSubmissions({
      attendanceRecords: data.attendanceRecords || [],
      classes: data.classes || [],
      classSchedules: data.classSchedules || []
    });
  }, [data.attendanceRecords, data.classes, data.classSchedules]);

  const pendingSubmissionsCount = useMemo(() => {
    return allBatchSubmissions.filter(s => s.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.PENDING).length;
  }, [allBatchSubmissions]);

  const approvedSubmissionsCount = useMemo(() => {
    return allBatchSubmissions.filter(s => s.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED).length;
  }, [allBatchSubmissions]);

  const rejectedSubmissionsCount = useMemo(() => {
    return allBatchSubmissions.filter(s => s.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.REJECTED).length;
  }, [allBatchSubmissions]);

  const filteredBatchSubmissions = useMemo(() => {
    return allBatchSubmissions.filter(sub => {
      if (allowedLocations && allowedLocations.length > 0 && !allowedLocations.includes(sub.location)) return false;
      if (selectedLocation !== 'All' && sub.location !== selectedLocation) return false;
      if (selectedProgram !== 'All' && sub.program !== selectedProgram) return false;
      if (selectedBatchId !== 'All' && sub.batchId !== selectedBatchId) return false;
      if (selectedCoach !== 'All' && !sub.coachName?.toLowerCase().includes(selectedCoach.toLowerCase())) return false;
      if (queueStatusFilter !== 'All' && sub.approvalStatus !== queueStatusFilter) return false;
      return true;
    });
  }, [allBatchSubmissions, allowedLocations, selectedLocation, selectedProgram, selectedBatchId, selectedCoach, queueStatusFilter]);

  const reviewQueueRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return (data.attendanceRecords || [])
      .filter(rec => {
        if (!rec || !rec.status || rec.status === ATTENDANCE_STATUSES.NOT_MARKED) return false;
        if (allowedLocations && allowedLocations.length > 0 && !allowedLocations.includes(rec.location)) return false;
        if (selectedLocation !== 'All' && rec.location !== selectedLocation) return false;
        if (selectedProgram !== 'All' && rec.program !== selectedProgram) return false;
        if (selectedBatchId !== 'All' && rec.batchId !== selectedBatchId) return false;
        if (
          selectedCoach !== 'All' &&
          !rec.coachName?.toLowerCase().includes(selectedCoach.toLowerCase()) &&
          !rec.submittedByName?.toLowerCase().includes(selectedCoach.toLowerCase())
        ) {
          return false;
        }
        const effectiveAp = rec.approvalStatus || ATTENDANCE_APPROVAL_STATUSES.PENDING;
        if (queueStatusFilter !== 'All' && effectiveAp !== queueStatusFilter) return false;
        if (q) {
          const hay = [rec.studentName, rec.studentId, rec.parentName, rec.batchName, rec.program]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map(rec => {
        const student =
          (data.students || []).find(s => s.id === rec.studentId) || {
            id: rec.studentId,
            name: rec.studentName || rec.childName || 'Student',
            center: rec.location,
            program: rec.program,
            parentId: rec.parentId,
            parentName: rec.parentName,
            parentPhone: rec.parentPhone,
          };
        const batch =
          (data.classes || []).find(c => c.id === rec.batchId) || {
            id: rec.batchId,
            name: rec.batchName || rec.batchId,
            program: rec.program,
            center: rec.location,
            coach: rec.coachName,
          };
        const parentInfo = resolveParentDetails(student, rec);
        const approvalStatus = rec.approvalStatus || ATTENDANCE_APPROVAL_STATUSES.PENDING;
        return {
          record: rec,
          student,
          batch,
          batchId: batch.id,
          date: rec.date || rec.sessionDate || '',
          currentStatus: rec.status,
          savedRecord: rec,
          approvalStatus,
          parentInfo,
          isReviewed: reviewedRecordIds.includes(rec.id),
          isValidForApproval: isValidRecordForApproval(rec),
        };
      })
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.record.submittedAt || '').localeCompare(String(a.record.submittedAt || '')));
  }, [
    data.attendanceRecords,
    data.students,
    data.classes,
    data.parents,
    data.userAccounts,
    allowedLocations,
    selectedLocation,
    selectedProgram,
    selectedBatchId,
    selectedCoach,
    queueStatusFilter,
    searchTerm,
    reviewedRecordIds
  ]);

  // =========================================================================
  // STUDENT ATTENDANCE REGISTER ROWS (STRICT DEPENDENT FILTERING)
  // =========================================================================
  const selectedScheduleObj = useMemo(
    () => (data.classSchedules || []).find(s => s.id === selectedScheduleId) || null,
    [data.classSchedules, selectedScheduleId]
  );

  const effectiveRegisterBatchId = useMemo(() => {
    if (selectedBatchId !== 'All') return selectedBatchId;
    if (adminViewMode === 'register' && selectedScheduleObj?.batchId) {
      return selectedScheduleObj.batchId;
    }
    return 'All';
  }, [selectedBatchId, adminViewMode, selectedScheduleObj]);

  const filteredStudents = useMemo(() => {
    return filterStudentsForAttendance(scopedBaseStudents, scopedBaseClasses, {
      location: selectedLocation,
      program: selectedProgram,
      batchId: effectiveRegisterBatchId,
      coach: adminViewMode === 'register' ? 'All' : selectedCoach,
      search: adminViewMode === 'register' ? '' : searchTerm,
    });
  }, [
    scopedBaseStudents,
    scopedBaseClasses,
    selectedLocation,
    selectedProgram,
    effectiveRegisterBatchId,
    adminViewMode,
    selectedCoach,
    searchTerm
  ]);

  const studentRows = useMemo(() => {
    return filteredStudents.map(student => {
      const batch = resolveStudentBatch(
        student,
        data.classes || [],
        effectiveRegisterBatchId !== 'All' ? effectiveRegisterBatchId : null
      );
      const batchId = batch?.id || 'UNASSIGNED';
      const draftKey = `${student.id}::${batchId}::${selectedDate}::${student.center}`;
      const savedRecord = getSavedAttendanceRecord(data.attendanceRecords || [], {
        studentId: student.id,
        batchId: batch?.id,
        date: selectedDate,
        location: student.center,
      });

      const savedStatus = savedRecord?.status || ATTENDANCE_STATUSES.NOT_MARKED;
      const currentStatus = draftStatuses[draftKey] || savedStatus;
      const isDirty = Boolean(draftStatuses[draftKey] && draftStatuses[draftKey] !== savedStatus);
      const approvalStatus = savedRecord?.approvalStatus || ATTENDANCE_APPROVAL_STATUSES.NOT_MARKED;
      const parentInfo = resolveParentDetails(student, savedRecord);

      return {
        student,
        batch,
        batchId,
        draftKey,
        savedStatus,
        currentStatus,
        isDirty,
        savedRecord,
        approvalStatus,
        parentInfo
      };
    });
  }, [filteredStudents, data.classes, data.attendanceRecords, data.parents, data.userAccounts, effectiveRegisterBatchId, selectedDate, draftStatuses]);

  const totalStudents = studentRows.length;
  const presentCount = studentRows.filter(r => r.currentStatus === ATTENDANCE_STATUSES.PRESENT).length;
  const absentCount = studentRows.filter(r => r.currentStatus === ATTENDANCE_STATUSES.ABSENT).length;
  const notMarkedCount = studentRows.filter(r => r.currentStatus === ATTENDANCE_STATUSES.NOT_MARKED).length;
  const approvedPresentCount = studentRows.filter(
    (r) => r.currentStatus === ATTENDANCE_STATUSES.PRESENT && r.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED
  ).length;
  const approvedAbsentCount = studentRows.filter(
    (r) => r.currentStatus === ATTENDANCE_STATUSES.ABSENT && r.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED
  ).length;
  const approvedMarkedTotal = approvedPresentCount + approvedAbsentCount;
  const attendancePct = approvedMarkedTotal > 0 ? Math.round((approvedPresentCount / approvedMarkedTotal) * 100) : 0;
  const dirtyRowsCount = studentRows.filter(r => r.isDirty).length;

  const displayedRows = useMemo(() => {
    return studentRows.filter(r => {
      if (selectedStatus !== 'All' && r.currentStatus !== selectedStatus) return false;
      if (adminViewMode !== 'register' && selectedApprovalStatus !== 'All' && r.approvalStatus !== selectedApprovalStatus) return false;
      return true;
    });
  }, [studentRows, selectedStatus, adminViewMode, selectedApprovalStatus]);

  const totalPages = Math.max(1, Math.ceil(displayedRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRows = displayedRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const selectedBatchObj =
    effectiveRegisterBatchId !== 'All'
      ? (data.classes || []).find(c => c.id === effectiveRegisterBatchId)
      : null;

  const currentBatchSubmissionSummary = useMemo(() => {
    if (selectedBatchId === 'All') return null;
    return allBatchSubmissions.find(
      s => s.batchId === selectedBatchId && s.date === selectedDate
    ) || null;
  }, [allBatchSubmissions, selectedBatchId, selectedDate]);

  // =========================================================================
  // HISTORICAL ATTENDANCE RECORDS (Location -> Program -> Batch -> Date)
  // =========================================================================
  const historyRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return (data.attendanceRecords || [])
      .filter(rec => {
        if (!rec || !rec.status || rec.status === ATTENDANCE_STATUSES.NOT_MARKED) return false;
        const recDate = rec.date || rec.sessionDate || '';
        if (allowedLocations && allowedLocations.length > 0 && !allowedLocations.includes(rec.location)) return false;
        if (selectedLocation !== 'All' && rec.location !== selectedLocation) return false;
        if (selectedProgram !== 'All' && rec.program !== selectedProgram) return false;
        if (selectedBatchId !== 'All' && rec.batchId !== selectedBatchId) return false;
        if (historyDate && recDate !== historyDate) return false;
        if (selectedCoach !== 'All' && !(rec.coachName || '').toLowerCase().includes(selectedCoach.toLowerCase())) return false;
        if (selectedStatus !== 'All' && rec.status !== selectedStatus) return false;
        if (selectedApprovalStatus !== 'All' && (rec.approvalStatus || ATTENDANCE_APPROVAL_STATUSES.NOT_MARKED) !== selectedApprovalStatus) return false;
        if (q) {
          const matches =
            (rec.studentName || rec.childName || '').toLowerCase().includes(q) ||
            (rec.studentId || '').toLowerCase().includes(q) ||
            (rec.parentName || '').toLowerCase().includes(q) ||
            (rec.batchName || '').toLowerCase().includes(q);
          if (!matches) return false;
        }
        return true;
      })
      .map(rec => {
        const student = (data.students || []).find(s => s.id === rec.studentId) || {
          id: rec.studentId,
          name: rec.childName || rec.studentName || 'Athlete',
          center: rec.location,
          program: rec.program,
          parentId: rec.parentId,
          parentName: rec.parentName,
          parentPhone: rec.parentPhone,
          parentEmail: rec.parentEmail
        };
        const batch = (data.classes || []).find(c => c.id === rec.batchId) || {
          id: rec.batchId,
          name: rec.batchName || `${rec.program} Batch`,
          program: rec.program,
          center: rec.location
        };
        const parentInfo = resolveParentDetails(student, rec);
        const recDate = rec.date || rec.sessionDate || '';
        return {
          id: rec.id || `${recDate}-${rec.batchId}-${rec.studentId}`,
          student,
          batch,
          batchId: rec.batchId,
          date: recDate,
          draftKey: `${rec.studentId}::${rec.batchId}::${recDate}::${rec.location}`,
          savedStatus: rec.status,
          currentStatus: rec.status,
          isDirty: false,
          savedRecord: rec,
          approvalStatus: rec.approvalStatus || ATTENDANCE_APPROVAL_STATUSES.PENDING,
          parentInfo
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date) || (a.student.name || '').localeCompare(b.student.name || ''));
  }, [
    data.attendanceRecords,
    data.students,
    data.classes,
    data.parents,
    data.userAccounts,
    allowedLocations,
    selectedLocation,
    selectedProgram,
    selectedBatchId,
    historyDate,
    selectedCoach,
    selectedStatus,
    selectedApprovalStatus,
    searchTerm
  ]);

  const historyAvailableDates = useMemo(() => {
    const dates = new Set();
    (data.attendanceRecords || []).forEach(rec => {
      if (selectedLocation !== 'All' && rec.location !== selectedLocation) return;
      if (selectedProgram !== 'All' && rec.program !== selectedProgram) return;
      if (selectedBatchId !== 'All' && rec.batchId !== selectedBatchId) return;
      const d = rec.date || rec.sessionDate;
      if (d) dates.add(d);
    });
    return Array.from(dates).sort((a, b) => b.localeCompare(a));
  }, [data.attendanceRecords, selectedLocation, selectedProgram, selectedBatchId]);

  const historyPageSize = 10;
  const historyTotalPages = Math.max(1, Math.ceil(historyRows.length / historyPageSize));
  const safeHistoryPage = Math.min(historyPage, historyTotalPages);
  const paginatedHistoryRows = historyRows.slice(
    (safeHistoryPage - 1) * historyPageSize,
    safeHistoryPage * historyPageSize
  );

  // Open Register directly from Approval Queue submission
  const handleOpenSubmissionInRegister = (sub) => {
    setSelectedLocation(sub.location || 'All');
    setSelectedProgram(sub.program || 'All');
    setSelectedBatchId(sub.batchId || 'All');
    setSelectedDate(sub.date || todayYmd);
    setSelectedCoach('All');
    setSelectedApprovalStatus('All');
    setSelectedStatus('All');
    setCurrentPage(1);
    setAdminViewMode('register');
  };

  // Three-dot Row Action Handlers
  const handleOpenThreeDotMenu = (e, row, source = 'register') => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 220;
    const viewportHeight = window.innerHeight;
    const spaceBelow = viewportHeight - rect.bottom;
    const openUpward = spaceBelow < 210;

    setOpenMenuRow({
      row,
      source,
      left: Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12)),
      top: openUpward ? Math.max(12, rect.top - 185) : rect.bottom + 6
    });
  };

  const openEditRowModal = (row, source = 'register') => {
    setOpenMenuRow(null);
    if (row?.savedRecord?.id) {
      markRecordReviewed(row.savedRecord.id);
    }
    setEditModalRow({ ...row, source });
    setEditNewStatus(
      row.currentStatus === ATTENDANCE_STATUSES.ABSENT
        ? ATTENDANCE_STATUSES.ABSENT
        : ATTENDANCE_STATUSES.PRESENT
    );
    setEditReason('');
    setEditConfirmed(false);
  };

  const handleConfirmRowEdit = async (e, approveImmediately = false) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!editModalRow) return;
    const { student, batch, savedRecord, source } = editModalRow;
    const isHistoryEdit = source === 'history';
    const targetDate = savedRecord?.date || editModalRow.date || selectedDate;

    if (!savedRecord && batch && !isChildActivelyEnrolledInBatch(student, batch)) {
      addToast(`Validation Error: ${student.name} does not belong to batch ${batch.name}.`, 'error');
      return;
    }

    if (editNewStatus !== ATTENDANCE_STATUSES.PRESENT && editNewStatus !== ATTENDANCE_STATUSES.ABSENT) {
      addToast('Only Present or Absent can be recorded for student attendance.', 'error');
      return;
    }

    if (!editReason.trim()) {
      addToast('Please enter a correction reason before saving attendance correction.', 'error');
      return;
    }

    if (!editConfirmed) {
      addToast('Please tick the confirmation checkbox before saving attendance correction.', 'warning');
      return;
    }

    const res = await editSingleStudentAttendanceRecord({
      recordId: savedRecord?.id || null,
      studentId: student.id,
      batchId: savedRecord?.batchId || batch?.id,
      date: targetDate,
      sessionId: savedRecord?.sessionId || selectedScheduleObj?.id || null,
      sessionStartTime: savedRecord?.sessionStartTime || selectedScheduleObj?.startTime || '',
      sessionEndTime: savedRecord?.sessionEndTime || selectedScheduleObj?.endTime || '',
      newStatus: editNewStatus,
      reason: editReason.trim(),
      approvalStatus: approveImmediately
        ? ATTENDANCE_APPROVAL_STATUSES.APPROVED
        : isHistoryEdit
        ? (savedRecord?.approvalStatus || ATTENDANCE_APPROVAL_STATUSES.PENDING)
        : ATTENDANCE_APPROVAL_STATUSES.PENDING,
      onlyMissed: false
    });

    if (res?.success) {
      if (savedRecord?.id) {
        markRecordReviewed(savedRecord.id);
      }
      setDraftStatuses(prev => {
        const next = { ...prev };
        delete next[editModalRow.draftKey];
        return next;
      });
      setEditModalRow(null);
    }
  };

  const handleToggleQueueSelect = (queueRow) => {
    const recId = queueRow?.record?.id;
    if (!recId) return;
    if (!queueRow.isValidForApproval) {
      addToast('Only valid Present or Absent records awaiting approval can be selected.', 'warning');
      return;
    }
    if (!queueRow.isReviewed) {
      addToast('Please review the record via "View Details" before selecting it for bulk approval.', 'warning');
      return;
    }
    setSelectedQueueRecordIds(prev =>
      prev.includes(recId) ? prev.filter(id => id !== recId) : [...prev, recId]
    );
  };

  const handleOpenBulkApproveModal = () => {
    const validSelected = reviewQueueRecords.filter(
      item => selectedQueueRecordIds.includes(item.record.id) && item.isValidForApproval && item.isReviewed
    );
    if (validSelected.length === 0) {
      addToast('Select at least one reviewed Present/Absent record for bulk approval.', 'warning');
      return;
    }
    setApproveModalTarget({
      isBulk: true,
      recordIds: validSelected.map(item => item.record.id),
      count: validSelected.length,
      studentName: `${validSelected.length} Reviewed Student Record${validSelected.length === 1 ? '' : 's'}`,
      batchName: 'Selected Review Queue Records',
      date: validSelected.length === 1 ? validSelected[0].date : 'Multiple Sessions'
    });
    setApproveNotes('');
  };

  const handleConfirmApprove = async (e) => {
    e.preventDefault();
    if (!approveModalTarget) return;
    if (approveModalTarget.isBulk || (Array.isArray(approveModalTarget.recordIds) && approveModalTarget.recordIds.length > 0)) {
      const res = await approveAttendanceRecordsByIds({
        recordIds: approveModalTarget.recordIds,
        adminNotes: approveNotes.trim()
      });
      if (res?.success) {
        setSelectedQueueRecordIds(prev => prev.filter(id => !approveModalTarget.recordIds.includes(id)));
      }
    } else {
      approveAttendanceBatch({
        batchId: approveModalTarget.batchId,
        date: approveModalTarget.date,
        location: approveModalTarget.location,
        studentIds: approveModalTarget.studentIds || null,
        adminNotes: approveNotes.trim()
      });
    }
    setApproveModalTarget(null);
    setApproveNotes('');
  };

  const handleConfirmReject = (e) => {
    e.preventDefault();
    if (!rejectModalTarget) return;
    if (!rejectReason.trim()) {
      addToast('Please enter a rejection reason before returning to Coach.', 'error');
      return;
    }
    rejectAttendanceBatch({
      batchId: rejectModalTarget.batchId,
      date: rejectModalTarget.date,
      location: rejectModalTarget.location,
      studentIds: rejectModalTarget.studentIds || null,
      reason: rejectReason.trim()
    });
    setRejectModalTarget(null);
    setRejectReason('');
  };

  const handleExportData = () => {
    const sourceRows = adminViewMode === 'history' ? historyRows : studentRows;
    if (sourceRows.length === 0) {
      addToast('No student records to export.', 'error');
      return;
    }
    const headers = ['KID ID', 'KID NAME', 'PARENT NAME', 'PARENT PHONE', 'PROGRAM', 'LOCATION', 'BATCH', 'DATE', 'STATUS', 'APPROVAL STATUS'];
    const rows = sourceRows.map(r => [
      r.student.id,
      r.student.name,
      r.parentInfo.name,
      r.parentInfo.phone,
      r.student.program || r.batch?.program || '',
      r.student.center,
      r.batch?.name || '',
      r.date || selectedDate,
      r.currentStatus,
      r.approvalStatus
    ]);
    // R2-03: csvLine quotes each cell and stops text from running as a spreadsheet formula.
    const csvContent = 'data:text/csv;charset=utf-8,' + [csvLine(headers), ...rows.map(csvLine)].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `${adminViewMode === 'history' ? 'attendance_history' : 'attendance_register'}_${historyDate || selectedDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addToast(`Exported ${sourceRows.length} attendance record(s) to CSV.`, 'success');
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {loadError && (
        <div className="px-4 py-3 rounded-xl border text-xs font-bold bg-rose-50 border-rose-200 text-rose-800">
          Could not load: {loadError.message}
        </div>
      )}
      {/* 1. Header, View Switcher & Dependent Filters Card */}
      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs overflow-hidden">
        {/* Top Row: Title, Mode Switch & Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3.5 px-5 sm:px-6 pt-5 pb-4 border-b border-[#172B500E]">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5">
              <Users className="w-5 h-5 text-[#F4510B]" />
              <h2 className="text-xl font-black text-[#172B50] tracking-tight whitespace-nowrap">
                Daily Student Attendance Register
              </h2>
            </div>

            {/* Sub-mode Toggle: All Attendance | Review & Approval | Attendance History */}
            <div className="inline-flex items-center bg-[#FFF4E8] p-1 rounded-full border border-[#F4510B25] gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setAdminViewMode('register')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all whitespace-nowrap cursor-pointer ${
                  adminViewMode === 'register'
                    ? 'bg-[#172B50] text-white shadow-2xs'
                    : 'text-[#172B50] hover:text-[#F4510B]'
                }`}
              >
                All Attendance
              </button>
              <button
                type="button"
                onClick={() => setAdminViewMode('review_queue')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all whitespace-nowrap cursor-pointer ${
                  adminViewMode === 'review_queue'
                    ? 'bg-[#F4510B] text-white shadow-2xs'
                    : 'text-[#172B50] hover:text-[#F4510B]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Review &amp; Approval</span>
                {pendingSubmissionsCount > 0 && (
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                    adminViewMode === 'review_queue'
                      ? 'bg-white text-[#F4510B]'
                      : 'bg-[#F4510B] text-white'
                  }`}>
                    {pendingSubmissionsCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setAdminViewMode('history')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all whitespace-nowrap cursor-pointer ${
                  adminViewMode === 'history'
                    ? 'bg-[#172B50] text-white shadow-2xs'
                    : 'text-[#172B50] hover:text-[#F4510B]'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Attendance History</span>
              </button>
            </div>
          </div>

          <div className="flex flex-nowrap items-center gap-2 shrink-0 overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={handleExportData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold bg-[#FFF4E8] text-[#172B50] border border-[#F4510B25] hover:bg-[#ffe7d1] shadow-2xs transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#F4510B]" />
              <span>Export Data</span>
            </button>
          </div>
        </div>

        {/* Dependent Filter Hierarchy */}
        {adminViewMode === 'register' ? (
            <div className="px-5 sm:px-6 py-4 bg-white">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. Academy Location */}
                <div>
                  <label className="text-xs font-bold text-[#172B50] block mb-1.5">
                    Academy Location
                  </label>
                  <div className="relative flex items-center bg-[#FFF4E8]/55 border border-[#F4510B22] rounded-full px-3.5 py-2 hover:border-[#F4510B]/50 transition-all">
                    <MapPin className="w-4 h-4 text-[#F4510B] shrink-0" />
                    <AppSelect
                      aria-label="Academy Location"
                      value={selectedLocation}
                      disabled={fixedLocation}
                      onChange={(e) => handleLocationChange(e.target.value)}
                      className={`w-full bg-transparent border-0 text-xs sm:text-sm font-bold text-[#172B50] pl-2 pr-6 outline-none appearance-none ${
                        fixedLocation ? 'cursor-not-allowed opacity-90' : 'cursor-pointer'
                      }`}
                    >
                      {!fixedLocation && <option value="All">All Locations</option>}
                      {commonLocations.map(loc => (
                        <option key={loc.id} value={loc.name}>
                          {loc.name}
                        </option>
                      ))}
                    </AppSelect>
                    <ChevronDown className="w-4 h-4 text-[#172B50]/60 shrink-0 pointer-events-none absolute right-3.5" />
                  </div>
                </div>

                {/* 2. Sports Program */}
                <div>
                  <label className="text-xs font-bold text-[#172B50] block mb-1.5">
                    Sports Program
                  </label>
                  <div className="relative flex items-center bg-[#FFF4E8]/55 border border-[#F4510B22] rounded-full px-3.5 py-2 hover:border-[#F4510B]/50 transition-all">
                    <Layers className="w-4 h-4 text-[#F4510B] shrink-0" />
                    <AppSelect
                      aria-label="Sports Program"
                      value={selectedProgram}
                      onChange={(e) => handleProgramChange(e.target.value)}
                      className="w-full bg-transparent border-0 text-xs sm:text-sm font-bold text-[#172B50] pl-2 pr-6 outline-none appearance-none cursor-pointer"
                    >
                      <option value="All">All Sports Programs</option>
                      {availablePrograms.map(p => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </AppSelect>
                    <ChevronDown className="w-4 h-4 text-[#172B50]/60 shrink-0 pointer-events-none absolute right-3.5" />
                  </div>
                </div>

                {/* 3. Training Batch */}
                <div>
                  <label className="text-xs font-bold text-[#172B50] block mb-1.5">
                    Training Batch
                  </label>
                  <div className="relative flex items-center bg-[#FFF4E8]/55 border border-[#F4510B22] rounded-full px-3.5 py-2 hover:border-[#F4510B]/50 transition-all">
                    <Layers className="w-4 h-4 text-[#F4510B] shrink-0" />
                    <AppSelect
                      aria-label="Training Batch"
                      value={selectedBatchId}
                      onChange={(e) => handleBatchChange(e.target.value)}
                      className="w-full bg-transparent border-0 text-xs sm:text-sm font-bold text-[#172B50] pl-2 pr-6 outline-none appearance-none cursor-pointer"
                    >
                      <option value="All">All Batches</option>
                      {availableBatches.map(b => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </AppSelect>
                    <ChevronDown className="w-4 h-4 text-[#172B50]/60 shrink-0 pointer-events-none absolute right-3.5" />
                  </div>
                </div>

                {/* 4. Scheduled Session */}
                <div>
                  <label className="text-xs font-bold text-[#172B50] block mb-1.5">
                    Scheduled Session
                  </label>
                  <div className="relative flex items-center bg-[#FFF4E8]/55 border border-[#F4510B22] rounded-full px-3.5 py-2 hover:border-[#F4510B]/50 transition-all">
                    <Calendar className="w-4 h-4 text-[#F4510B] shrink-0" />
                    <AppSelect
                      aria-label="Scheduled Session"
                      value={selectedScheduleId}
                      onChange={(e) => {
                        const sid = e.target.value;
                        setSelectedScheduleId(sid);
                        const found = availableScheduledSessions.find(s => s.id === sid);
                        if (found?.date) setSelectedDate(found.date);
                        setCurrentPage(1);
                      }}
                      className="w-full bg-transparent border-0 text-xs sm:text-sm font-bold text-[#172B50] pl-2 pr-6 outline-none appearance-none cursor-pointer truncate"
                    >
                      {availableScheduledSessions.length === 0 ? (
                        <option value="">No scheduled sessions found</option>
                      ) : (
                        <>
                          <option value="">Select Scheduled Session</option>
                          {availableScheduledSessions.map(sch => (
                            <option key={sch.id} value={sch.id}>
                              {formatScheduledSessionLabel(sch)}
                            </option>
                          ))}
                        </>
                      )}
                    </AppSelect>
                    <ChevronDown className="w-4 h-4 text-[#172B50]/60 shrink-0 pointer-events-none absolute right-3.5" />
                  </div>
                </div>
              </div>
            </div>
        ) : (
          <div className="p-5 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* 1. Academy Location */}
          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1.5">
              Academy Location
            </label>
            <div className="relative flex items-center bg-[#FFF4E8]/60 border border-[#172B5014] rounded-full px-3.5 py-2 hover:border-[#F4510B]/40 transition-all">
              <MapPin className="w-4 h-4 text-[#F4510B] shrink-0" />
              <AppSelect
                aria-label="Filter student attendance by location"
                value={selectedLocation}
                disabled={fixedLocation}
                onChange={(e) => handleLocationChange(e.target.value)}
                className={`w-full bg-transparent border-0 text-xs sm:text-sm font-bold text-[#172B50] pl-2 pr-6 outline-none appearance-none ${
                  fixedLocation ? 'cursor-not-allowed opacity-90' : 'cursor-pointer'
                }`}
              >
                {!fixedLocation && <option value="All">All Locations</option>}
                {commonLocations.map(loc => (
                  <option key={loc.id} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </AppSelect>
              <ChevronDown className="w-4 h-4 text-[#172B50]/60 shrink-0 pointer-events-none absolute right-3.5" />
            </div>
          </div>

          {/* 2. Sports Program */}
          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1.5">
              Sports Program
            </label>
            <div className="relative flex items-center bg-[#FFF4E8]/60 border border-[#172B5014] rounded-full px-3.5 py-2 hover:border-[#F4510B]/40 transition-all">
              <Layers className="w-4 h-4 text-[#F4510B] shrink-0" />
              <AppSelect
                aria-label="Filter by program"
                value={selectedProgram}
                onChange={(e) => handleProgramChange(e.target.value)}
                className="w-full bg-transparent border-0 text-xs sm:text-sm font-bold text-[#172B50] pl-2 pr-6 outline-none appearance-none cursor-pointer"
              >
                <option value="All">All Sports Programs</option>
                {availablePrograms.map(p => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </AppSelect>
              <ChevronDown className="w-4 h-4 text-[#172B50]/60 shrink-0 pointer-events-none absolute right-3.5" />
            </div>
          </div>

          {/* 3. Batch / Class */}
          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1.5">
              Batch / Class
            </label>
            <div className="relative flex items-center bg-[#FFF4E8]/60 border border-[#172B5014] rounded-full px-3.5 py-2 hover:border-[#F4510B]/40 transition-all">
              <Layers className="w-4 h-4 text-[#F4510B] shrink-0" />
              <AppSelect
                aria-label="Filter by batch"
                value={selectedBatchId}
                onChange={(e) => handleBatchChange(e.target.value)}
                className="w-full bg-transparent border-0 text-xs sm:text-sm font-bold text-[#172B50] pl-2 pr-6 outline-none appearance-none cursor-pointer"
              >
                <option value="All">All Batches</option>
                {availableBatches.map(b => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </AppSelect>
              <ChevronDown className="w-4 h-4 text-[#172B50]/60 shrink-0 pointer-events-none absolute right-3.5" />
            </div>
          </div>

          {/* 4. Scheduled Session */}
          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1.5">
              Scheduled Session
            </label>
            <div className="relative flex items-center bg-[#FFF4E8]/60 border border-[#172B5014] rounded-full px-3.5 py-2 hover:border-[#F4510B]/40 transition-all">
              <Clock className="w-4 h-4 text-[#F4510B] shrink-0" />
              <AppSelect
                aria-label="Select scheduled session"
                value={selectedScheduleId}
                onChange={(e) => {
                  const sid = e.target.value;
                  setSelectedScheduleId(sid);
                  const found = availableScheduledSessions.find(s => s.id === sid);
                  if (found?.date) setSelectedDate(found.date);
                  setCurrentPage(1);
                }}
                className="w-full bg-transparent border-0 text-xs sm:text-sm font-bold text-[#172B50] pl-2 pr-6 outline-none appearance-none cursor-pointer"
              >
                <option value="">All / Custom Date</option>
                {availableScheduledSessions.map(sch => (
                  <option key={sch.id} value={sch.id}>
                    {sch.date} • {sch.startTime} ({sch.batch})
                  </option>
                ))}
              </AppSelect>
              <ChevronDown className="w-4 h-4 text-[#172B50]/60 shrink-0 pointer-events-none absolute right-3.5" />
            </div>
          </div>
        </div>

        {/* Secondary Filter Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[#172B500E]">
          {/* Session Date */}
          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1.5">
              {adminViewMode === 'history' ? 'Attendance Date (Any Previous Date)' : 'Session Date'}
            </label>
            <div className="relative flex items-center bg-[#FFF4E8]/60 border border-[#172B5014] rounded-full px-3.5 py-2 hover:border-[#F4510B]/40 transition-all gap-1">
              <Calendar className="w-4 h-4 text-[#F4510B] shrink-0" />
              <DateInput
                aria-label="Session Date"
                value={adminViewMode === 'history' ? historyDate : selectedDate}
                onChange={(e) => {
                  if (adminViewMode === 'history') {
                    setHistoryDate(e.target.value);
                    setHistoryPage(1);
                  } else {
                    setSelectedDate(e.target.value);
                    setSelectedScheduleId('');
                    setCurrentPage(1);
                  }
                }}
                className="w-full bg-transparent border-0 text-xs sm:text-sm font-bold text-[#172B50] pl-2 pr-1 outline-none cursor-pointer"
              />
              {adminViewMode === 'history' && historyDate && (
                <button
                  type="button"
                  onClick={() => {
                    setHistoryDate('');
                    setHistoryPage(1);
                  }}
                  title="Show all previous dates"
                  className="text-[10px] font-black text-[#F4510B] hover:underline shrink-0 cursor-pointer"
                >
                  All
                </button>
              )}
            </div>
          </div>

          {/* Assigned Coach */}
          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1.5">
              Assigned Coach
            </label>
            <div className="relative flex items-center bg-[#FFF4E8]/60 border border-[#172B5014] rounded-full px-3.5 py-2 hover:border-[#F4510B]/40 transition-all">
              <User className="w-4 h-4 text-[#F4510B] shrink-0" />
              <AppSelect
                aria-label="Filter by coach"
                value={selectedCoach}
                disabled={fixedCoach}
                onChange={(e) => {
                  setSelectedCoach(e.target.value);
                  setCurrentPage(1);
                }}
                className={`w-full bg-transparent border-0 text-xs sm:text-sm font-bold text-[#172B50] pl-2 pr-6 outline-none appearance-none ${
                  fixedCoach ? 'cursor-not-allowed opacity-90' : 'cursor-pointer'
                }`}
              >
                {!fixedCoach && <option value="All">All Coaches</option>}
                {availableCoaches.map(c => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </AppSelect>
              <ChevronDown className="w-4 h-4 text-[#172B50]/60 shrink-0 pointer-events-none absolute right-3.5" />
            </div>
          </div>

          {/* Approval Status */}
          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1.5">
              Approval Status
            </label>
            <div className="relative flex items-center bg-[#FFF4E8]/60 border border-[#172B5014] rounded-full px-3.5 py-2 hover:border-[#F4510B]/40 transition-all">
              <ShieldCheck className="w-4 h-4 text-[#F4510B] shrink-0" />
              <AppSelect
                aria-label="Filter by approval status"
                value={adminViewMode === 'review_queue' ? queueStatusFilter : selectedApprovalStatus}
                onChange={(e) => {
                  if (adminViewMode === 'review_queue') {
                    setQueueStatusFilter(e.target.value);
                  } else {
                    setSelectedApprovalStatus(e.target.value);
                    setCurrentPage(1);
                  }
                }}
                className="w-full bg-transparent border-0 text-xs sm:text-sm font-bold text-[#172B50] pl-2 pr-6 outline-none appearance-none cursor-pointer"
              >
                <option value="All">All Approval Statuses</option>
                <option value={ATTENDANCE_APPROVAL_STATUSES.PENDING}>Pending Approval</option>
                <option value={ATTENDANCE_APPROVAL_STATUSES.APPROVED}>Approved</option>
                <option value={ATTENDANCE_APPROVAL_STATUSES.REJECTED}>Rejected</option>
                {adminViewMode === 'register' && (
                  <option value={ATTENDANCE_APPROVAL_STATUSES.NOT_MARKED}>Not Submitted</option>
                )}
              </AppSelect>
              <ChevronDown className="w-4 h-4 text-[#172B50]/60 shrink-0 pointer-events-none absolute right-3.5" />
            </div>
          </div>

          {/* Search Athlete */}
          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1.5">
              Search Athlete
            </label>
            <div className="relative flex items-center bg-white border border-[#172B5018] rounded-full px-3.5 py-2 hover:border-[#F4510B]/40 transition-all">
              <Search className="w-4 h-4 text-[#172B50]/40 shrink-0" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Name or ID..."
                className="w-full bg-transparent border-0 text-xs sm:text-sm font-medium text-[#172B50] placeholder:text-[#172B50]/40 pl-2 outline-none"
              />
            </div>
          </div>
        </div>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* VIEW 1: ADMIN ATTENDANCE REVIEW & APPROVAL QUEUE                      */}
      {/* ===================================================================== */}
      {adminViewMode === 'review_queue' && (
        <div className="bg-white rounded-3xl border border-[#172B5014] shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-[#172B5012] bg-[#FFF4E8]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black text-[#172B50] tracking-tight">
                Attendance Submission Review Queue
              </h3>
              <p className="text-xs text-[#172B50]/65 font-medium mt-0.5">
                Verify Coach-submitted attendance, edit individual entries if needed, and approve to publish to Parent Portal.
              </p>
            </div>

            {/* Status Switcher Pills */}
            <div className="inline-flex items-center bg-white p-1 rounded-full border border-[#172B5014] shadow-2xs gap-1 flex-wrap">
              {[
                { id: ATTENDANCE_APPROVAL_STATUSES.PENDING, label: `Pending Approval (${pendingSubmissionsCount})` },
                { id: ATTENDANCE_APPROVAL_STATUSES.APPROVED, label: `Approved (${approvedSubmissionsCount})` },
                { id: ATTENDANCE_APPROVAL_STATUSES.REJECTED, label: `Rejected (${rejectedSubmissionsCount})` },
                { id: 'All', label: `All (${allBatchSubmissions.length})` }
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQueueStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    queueStatusFilter === tab.id
                      ? 'bg-[#172B50] text-white shadow-2xs'
                      : 'text-[#172B50]/75 hover:bg-[#FFF4E8] hover:text-[#F4510B]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5 space-y-6">
            {/* Individual Student Records Queue (Review, Edit & Approve) */}
            {reviewQueueRecords.length === 0 ? (
              <div className="py-12 text-center">
                <ShieldCheck className="w-12 h-12 text-[#F4510B]/40 mx-auto mb-3" />
                <h4 className="text-base font-black text-[#172B50]">
                  No attendance submissions in {queueStatusFilter === 'All' ? 'this view' : queueStatusFilter}
                </h4>
                <p className="text-xs text-[#172B50]/60 mt-1 max-w-md mx-auto">
                  When a Coach submits session attendance, individual records appear here for Admin review, Present/Absent correction if needed, and approval before publishing to Parent Portal.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#172B5014] overflow-hidden bg-white">
                <div className="px-4 py-3 bg-[#FFF4E8]/60 border-b border-[#172B5012] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="text-xs text-[#172B50]">
                    <span className="font-extrabold">Individual Attendance Review Queue</span>
                    <span className="text-[#172B50]/65 ml-2">
                      ({reviewQueueRecords.length} record{reviewQueueRecords.length === 1 ? '' : 's'}) &bull; Open <strong>View Details</strong> to review before bulk approving
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedQueueRecordIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedQueueRecordIds([])}
                        className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#172B50] hover:bg-slate-50 cursor-pointer"
                      >
                        Clear ({selectedQueueRecordIds.length})
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={selectedQueueRecordIds.length === 0}
                      onClick={handleOpenBulkApproveModal}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-black hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Bulk Approve Selected ({selectedQueueRecordIds.length})</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FFF4E8] text-[#172B50] font-black uppercase tracking-wider text-[10px] border-b border-[#172B5012]">
                      <tr>
                        <th className="py-3 px-3 text-center">Select</th>
                        <th className="py-3 px-3">Kid ID</th>
                        <th className="py-3 px-3">Student Name</th>
                        <th className="py-3 px-3">Parent Name</th>
                        <th className="py-3 px-3">Program &amp; Location</th>
                        <th className="py-3 px-3">Batch &amp; Date</th>
                        <th className="py-3 px-3">Coach Status</th>
                        <th className="py-3 px-3">Submitted By &amp; Time</th>
                        <th className="py-3 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#172B5010]">
                      {reviewQueueRecords.map(item => {
                        const { record: rec, student, batch, parentInfo, approvalStatus, isReviewed, isValidForApproval } = item;
                        const isChecked = selectedQueueRecordIds.includes(rec.id);
                        const coachOrigStatus = rec.coachSubmittedStatus || rec.status;
                        return (
                          <tr key={rec.id} className="hover:bg-[#FFF4E8]/30 transition-colors">
                            <td className="py-3 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                disabled={!isValidForApproval}
                                title={
                                  !isValidForApproval
                                    ? 'Already approved or invalid status'
                                    : !isReviewed
                                    ? 'Click View Details to review before selecting'
                                    : 'Select for bulk approval'
                                }
                                onChange={() => handleToggleQueueSelect(item)}
                                className="accent-[#F4510B] w-4 h-4 cursor-pointer disabled:cursor-not-allowed"
                              />
                            </td>
                            <td className="py-3 px-3 font-bold text-[#F4510B] whitespace-nowrap">
                              {student.id}
                            </td>
                            <td className="py-3 px-3 font-extrabold text-[#172B50] whitespace-nowrap">
                              {student.name}
                            </td>
                            <td className="py-3 px-3 font-semibold text-[#172B50] whitespace-nowrap">
                              {parentInfo.name}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="font-bold text-[#172B50]">{rec.program || batch?.program}</div>
                              <div className="text-[10px] font-bold text-[#F4510B]">{rec.location}</div>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="font-bold text-[#172B50]">{rec.batchName || batch?.name}</div>
                              <div className="text-[10px] text-[#172B50]/65">{rec.date || rec.sessionDate}</div>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="flex flex-col gap-1">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold w-fit ${
                                    rec.status === ATTENDANCE_STATUSES.PRESENT
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                                  }`}
                                >
                                  {rec.status}
                                </span>
                                {rec.adminCorrected && coachOrigStatus !== rec.status && (
                                  <span className="text-[10px] font-semibold text-blue-700">
                                    Coach: {coachOrigStatus} &bull; Admin Corrected
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="font-bold text-[#172B50]">{rec.submittedByName || rec.coachName || 'Coach'}</div>
                              <div className="text-[10px] text-[#172B50]/65">{formatReadableTimestamp(rec.submittedAt || rec.createdAt)}</div>
                              <div className="mt-1 flex items-center gap-1 flex-wrap">
                                <ApprovalStatusBadge status={approvalStatus} />
                                {isReviewed && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-black">
                                    Reviewed
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    markRecordReviewed(rec.id);
                                    setDetailsModalRow({ ...item, source: 'review_queue' });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFF4E8] text-[#172B50] border border-[#F4510B25] hover:bg-orange-100 text-[11px] font-bold cursor-pointer"
                                >
                                  <Eye className="w-3 h-3 text-[#F4510B]" />
                                  <span>View Details</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditRowModal(item, 'review_queue')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[#172B50] hover:bg-slate-50 text-[11px] font-bold cursor-pointer"
                                  title="Edit Present / Absent"
                                >
                                  <Edit3 className="w-3 h-3 text-[#F4510B]" />
                                  <span>Edit</span>
                                </button>
                                {isValidForApproval && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      markRecordReviewed(rec.id);
                                      setApproveModalTarget({
                                        recordId: rec.id,
                                        recordIds: [rec.id],
                                        batchId: rec.batchId,
                                        batchName: rec.batchName || batch?.name,
                                        date: rec.date || rec.sessionDate,
                                        location: rec.location,
                                        studentIds: [rec.studentId],
                                        studentName: student.name
                                      });
                                      setApproveNotes('');
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-[11px] font-black cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>Approve</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {filteredBatchSubmissions.length > 0 && (
              <div className="space-y-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#172B50]/60">
                  Batch Submission Summaries
                </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredBatchSubmissions.map(sub => (
                  <div
                    key={sub.key}
                    className="rounded-2xl border border-[#172B5016] bg-[#FFFDFB] p-4 sm:p-5 shadow-2xs hover:border-[#F4510B]/40 transition-all flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-black text-[#172B50]">{sub.batchName}</span>
                            <span className="px-2 py-0.5 rounded-md bg-[#FFF4E8] text-[#F4510B] text-[10px] font-black border border-[#F4510B20]">
                              {sub.location}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-[#172B50]/70 mt-0.5">
                            {sub.program} &bull; Coach: <span className="text-[#172B50] font-bold">{sub.coachName}</span>
                          </p>
                        </div>
                        <ApprovalStatusBadge status={sub.approvalStatus} />
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[#FFF4E8]/60 rounded-xl p-2.5 border border-[#172B500E] text-center">
                        <div>
                          <span className="text-[10px] font-bold text-[#172B50]/55 uppercase block">Total</span>
                          <span className="text-sm font-black text-[#172B50]">{sub.totalStudents}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-emerald-700 uppercase block">Present</span>
                          <span className="text-sm font-black text-emerald-700">{sub.presentCount}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-rose-700 uppercase block">Absent</span>
                          <span className="text-sm font-black text-rose-700">{sub.absentCount}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-[#172B50]/55 uppercase block">Session</span>
                          <span className="text-[11px] font-extrabold text-[#172B50]">{sub.date}</span>
                        </div>
                      </div>

                      <div className="text-[11px] text-[#172B50]/70 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span>Time Slot: <strong className="text-[#172B50]">{sub.sessionTime}</strong></span>
                          <span>Submitted: <strong className="text-[#172B50]">{formatReadableTimestamp(sub.submittedAt)}</strong></span>
                        </div>
                        {sub.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED && sub.approvedBy && (
                          <div className="text-emerald-700 font-semibold">
                            Approved by {sub.approvedBy} on {formatReadableTimestamp(sub.approvedAt)}
                          </div>
                        )}
                        {sub.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.REJECTED && sub.rejectionReason && (
                          <div className="text-rose-700 font-semibold bg-rose-50 px-2.5 py-1.5 rounded-lg border border-rose-200 mt-1">
                            Rejection Reason: {sub.rejectionReason}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[#172B5010]">
                      <button
                        type="button"
                        onClick={() => handleOpenSubmissionInRegister(sub)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#172B5020] text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] text-xs font-bold transition-all cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Open Register</span>
                      </button>

                      {sub.approvalStatus !== ATTENDANCE_APPROVAL_STATUSES.REJECTED && (
                        <button
                          type="button"
                          onClick={() => {
                            setRejectModalTarget({
                              batchId: sub.batchId,
                              batchName: sub.batchName,
                              date: sub.date,
                              location: sub.location
                            });
                            setRejectReason('');
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-xs font-bold transition-all cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      )}

                      {sub.approvalStatus !== ATTENDANCE_APPROVAL_STATUSES.APPROVED && (
                        <button
                          type="button"
                          onClick={() => {
                            setApproveModalTarget({
                              batchId: sub.batchId,
                              batchName: sub.batchName,
                              date: sub.date,
                              location: sub.location
                            });
                            setApproveNotes('');
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F4510B] text-white hover:bg-[#d94103] text-xs font-black shadow-2xs transition-all cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve &amp; Publish</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 2: STUDENT ATTENDANCE REGISTER TABLE (8 EXACT COLUMNS)           */}
      {/* ===================================================================== */}
      {adminViewMode === 'register' && (
        <div className="bg-white rounded-3xl border border-[#172B5014] shadow-xs overflow-hidden">
          {/* Batch Submission Review Banner (when reviewing a specific batch & date) */}
          {currentBatchSubmissionSummary && (
            <div className={`px-5 py-3.5 border-b flex flex-col md:flex-row md:items-center justify-between gap-3 ${
              currentBatchSubmissionSummary.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.PENDING
                ? 'bg-amber-50/80 border-amber-200'
                : currentBatchSubmissionSummary.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.REJECTED
                ? 'bg-rose-50/80 border-rose-200'
                : 'bg-emerald-50/70 border-emerald-200'
            }`}>
              <div className="flex items-start sm:items-center gap-3">
                <ApprovalStatusBadge status={currentBatchSubmissionSummary.approvalStatus} />
                <div className="text-xs text-[#172B50]">
                  <span className="font-bold">
                    Submitted by {currentBatchSubmissionSummary.submittedByName}
                  </span>{' '}
                  on {formatReadableTimestamp(currentBatchSubmissionSummary.submittedAt)}
                  {currentBatchSubmissionSummary.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED && (
                    <span className="text-emerald-700 font-semibold ml-1.5">
                      • Published to Parent Portal
                    </span>
                  )}
                  {currentBatchSubmissionSummary.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.PENDING && (
                    <span className="text-amber-800 font-semibold ml-1.5">
                      • Hidden from Parents until Admin approves
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {currentBatchSubmissionSummary.approvalStatus !== ATTENDANCE_APPROVAL_STATUSES.REJECTED && (
                  <button
                    type="button"
                    onClick={() => {
                      setRejectModalTarget({
                        batchId: currentBatchSubmissionSummary.batchId,
                        batchName: currentBatchSubmissionSummary.batchName,
                        date: currentBatchSubmissionSummary.date,
                        location: currentBatchSubmissionSummary.location
                      });
                      setRejectReason('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject Batch</span>
                  </button>
                )}

                {currentBatchSubmissionSummary.approvalStatus !== ATTENDANCE_APPROVAL_STATUSES.APPROVED && (
                  <button
                    type="button"
                    onClick={() => {
                      setApproveModalTarget({
                        batchId: currentBatchSubmissionSummary.batchId,
                        batchName: currentBatchSubmissionSummary.batchName,
                        date: currentBatchSubmissionSummary.date,
                        location: currentBatchSubmissionSummary.location
                      });
                      setApproveNotes('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-black shadow-2xs cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve &amp; Publish Batch</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Table Subheader */}
          <div className="px-5 py-4 border-b border-[#172B5012] bg-[#FFF4E8]/40 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#FFF0E6] flex items-center justify-center shrink-0">
                <Layers className="w-5 h-5 text-[#F4510B]" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#172B50] tracking-tight">
                  {selectedBatchObj
                    ? selectedBatchObj.name
                    : selectedLocation === 'All'
                    ? 'All Locations Student Register'
                    : `${selectedLocation} Student Register`}
                </h3>
                <p className="text-xs text-[#172B50]/65 font-medium mt-0.5">
                  Date: {selectedDate}
                  {selectedBatchObj
                    ? ` • ${selectedBatchObj.schedule} • ${selectedBatchObj.coach}`
                    : ' • Records strictly isolated by academy branch & active batch enrollment'}
                </p>
              </div>
            </div>

            {/* Status Filter Pills & Turnout Badge */}
            <div className="flex items-center flex-wrap gap-2.5">
              <div className="inline-flex items-center bg-white p-1 rounded-full border border-[#172B5014] shadow-2xs gap-1">
                <button
                  type="button"
                  onClick={() => { setSelectedStatus('All'); setCurrentPage(1); }}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    selectedStatus === 'All'
                      ? 'bg-[#172B50] text-white shadow-2xs'
                      : 'text-[#172B50]/70 hover:text-[#172B50]'
                  }`}
                >
                  All ({totalStudents})
                </button>
                <button
                  type="button"
                  onClick={() => { setSelectedStatus(ATTENDANCE_STATUSES.PRESENT); setCurrentPage(1); }}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    selectedStatus === ATTENDANCE_STATUSES.PRESENT
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-emerald-700/80 hover:text-emerald-800'
                  }`}
                >
                  Present ({presentCount})
                </button>
                <button
                  type="button"
                  onClick={() => { setSelectedStatus(ATTENDANCE_STATUSES.ABSENT); setCurrentPage(1); }}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    selectedStatus === ATTENDANCE_STATUSES.ABSENT
                      ? 'bg-[#F4510B] text-white shadow-2xs'
                      : 'text-[#F4510B]/80 hover:text-[#F4510B]'
                  }`}
                >
                  Absent ({absentCount})
                </button>
                <button
                  type="button"
                  onClick={() => { setSelectedStatus(ATTENDANCE_STATUSES.NOT_MARKED); setCurrentPage(1); }}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    selectedStatus === ATTENDANCE_STATUSES.NOT_MARKED
                      ? 'bg-slate-600 text-white shadow-2xs'
                      : 'text-slate-600/80 hover:text-slate-800'
                  }`}
                >
                  Not Marked ({notMarkedCount})
                </button>
              </div>

              {/* Turnout Pill */}
              <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#FFF4E8] text-[#F4510B] border border-[#F4510B25] shadow-2xs">
                <Users className="w-3.5 h-3.5 text-[#F4510B]" />
                <span>
                  {attendancePct}% Turnout ({approvedPresentCount}/{approvedMarkedTotal})
                </span>
              </div>
            </div>
          </div>

          {/* Responsive Table with Exactly 8 Required Columns */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FFF4E8] text-[#172B50] font-black uppercase tracking-wider text-[11px] border-y border-[#172B5012]">
                <tr>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <Hash className="w-3.5 h-3.5 text-[#F4510B]" />
                      <span>Kid ID</span>
                    </div>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-[#F4510B]" />
                      <span>Kid Name</span>
                    </div>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <span>Parent Name</span>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <span>Parent Phone</span>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-[#F4510B]" />
                      <span>Program</span>
                    </div>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#F4510B]" />
                      <span>Location</span>
                    </div>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#F4510B]" />
                      <span>Mark Attendance</span>
                    </div>
                  </th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap">
                    <span>Actions</span>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#172B5010]">
                {paginatedRows.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="p-0">
                      <div className="py-16 sm:py-20 relative overflow-hidden text-center flex flex-col items-center justify-center">
                        <Users className="w-12 h-12 text-[#F4510B]/40 mb-3" />
                        <h3 className="text-lg sm:text-xl font-black text-[#172B50] tracking-tight mb-1">
                          No students found
                        </h3>
                        <p className="text-xs sm:text-sm text-[#172B50]/70 max-w-md mx-auto leading-relaxed">
                          No actively enrolled students match the selected location, program, batch, coach, or approval filters.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginatedRows.map(row => {
                    const { student, batch, currentStatus, isDirty, approvalStatus, parentInfo } = row;
                    return (
                      <tr key={student.id} className="hover:bg-[#FFF4E8]/35 transition-colors">
                        {/* 1. Kid ID */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg font-bold text-xs text-[#F4510B] bg-[#FFF5ED] border border-[#F4510B25] shadow-2xs">
                            {student.id}
                          </span>
                        </td>

                        {/* 2. Kid Name */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={
                                student.avatar ||
                                'https://images.unsplash.com/photo-1544717305-2782549b5136?w=150&auto=format&fit=crop&q=80'
                              }
                              alt={student.name}
                              className="w-8 h-8 rounded-xl object-cover ring-1 ring-[#172B5015] shrink-0"
                            />
                            <div>
                              <span className="font-extrabold text-[#172B50] block leading-tight text-sm">
                                {student.name}
                              </span>
                              <span className="text-[11px] text-[#172B50]/65 font-medium block mt-0.5">
                                {student.age || '5'} yrs &bull; {student.gender || 'Athlete'}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* 3. Parent Name */}
                        <td className="py-3.5 px-4 whitespace-nowrap font-bold text-[#172B50]">
                          {parentInfo.name}
                        </td>

                        {/* 4. Parent Phone */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#172B50]/80">
                            <Phone className="w-3 h-3 text-[#F4510B] shrink-0" />
                            <span>{parentInfo.phone}</span>
                          </div>
                        </td>

                        {/* 5. Program */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="font-bold text-[#172B50] block">
                            {student.program || batch?.program || 'Sports Program'}
                          </span>
                          {batch && (
                            <span className="text-[10px] text-[#172B50]/65 block mt-0.5">
                              Batch: {batch.name}
                            </span>
                          )}
                        </td>

                        {/* 6. Location */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#F4510B]">
                            <MapPin className="w-3.5 h-3.5 text-[#F4510B]" />
                            <span>{student.center}</span>
                          </span>
                        </td>

                        {/* 7. Mark Attendance (Read-Only Review: Coach Submission & Approval Status) */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {(() => {
                            const rec = row.savedRecord;
                            const isMissed = isAttendanceRecordMissed(rec);
                            const displayStatus =
                              currentStatus === ATTENDANCE_STATUSES.PRESENT
                                ? ATTENDANCE_STATUSES.PRESENT
                                : currentStatus === ATTENDANCE_STATUSES.ABSENT
                                ? ATTENDANCE_STATUSES.ABSENT
                                : ATTENDANCE_STATUSES.NOT_MARKED;

                            return (
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {/* Attendance status badge (Present / Absent / Not Marked only) */}
                                  <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${
                                      displayStatus === ATTENDANCE_STATUSES.PRESENT
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        : displayStatus === ATTENDANCE_STATUSES.ABSENT
                                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                        : 'bg-slate-100 text-[#172B50]/70 border border-[#172B5020]'
                                    }`}
                                  >
                                    {displayStatus === ATTENDANCE_STATUSES.PRESENT && <Check className="w-3 h-3 text-emerald-600" />}
                                    {displayStatus === ATTENDANCE_STATUSES.ABSENT && <X className="w-3 h-3 text-rose-600" />}
                                    {displayStatus === ATTENDANCE_STATUSES.NOT_MARKED && <Clock className="w-3 h-3" />}
                                    <span>{displayStatus}</span>
                                  </span>

                                  {/* Approval / Submission status badge */}
                                  <ApprovalStatusBadge status={approvalStatus} />

                                  {rec?.adminCorrected && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-50 text-blue-700 border border-blue-200">
                                      Admin Corrected
                                    </span>
                                  )}
                                </div>

                                {!isMissed && rec && (
                                  <p className="text-[10px] font-medium text-[#172B50]/65">
                                    {rec.adminCorrected
                                      ? `Corrected by ${rec.correctedByAdminName || rec.submittedByName || 'Admin'}`
                                      : `Submitted by ${rec.submittedByName || rec.coachName || 'Coach'}`}{' '}
                                    • {formatReadableTimestamp(rec.correctionTimestamp || rec.submittedAt || rec.createdAt)}
                                  </p>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                        {/* 8. Actions (Three Horizontal Dots) */}
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <div className="attendance-row-menu-container inline-block">
                            <button
                              type="button"
                              aria-label={`Actions for ${student.name}`}
                              onClick={(e) => handleOpenThreeDotMenu(e, row)}
                              className="w-8 h-8 rounded-full inline-flex items-center justify-center bg-[#FFF4E8] hover:bg-[#F4510B] text-[#172B50] hover:text-white border border-[#172B5015] transition-all cursor-pointer"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="px-5 py-3.5 bg-[#FFF4E8]/40 border-t border-[#172B5012] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#172B50]">
            <span className="font-semibold opacity-75">
              Page {safePage} of {totalPages} &bull; {displayedRows.length} athlete{displayedRows.length === 1 ? '' : 's'}
              {selectedStatus !== 'All' ? ` (${selectedStatus})` : ''}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-[#172B5018] bg-white font-bold text-[#172B50] disabled:opacity-40 hover:bg-[#FFF4E8] inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-lg border border-[#172B5018] bg-white font-bold text-[#172B50] disabled:opacity-40 hover:bg-[#FFF4E8] inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 3: ATTENDANCE HISTORY (PREVIOUS DATES & IMMUTABLE AUDIT LOGS)    */}
      {/* ===================================================================== */}
      {adminViewMode === 'history' && (
        <div className="bg-white rounded-3xl border border-[#172B5014] shadow-xs overflow-hidden">
          {/* History Subheader */}
          <div className="px-5 py-4 border-b border-[#172B5012] bg-[#FFF4E8]/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#FFF0E6] flex items-center justify-center shrink-0">
                <History className="w-5 h-5 text-[#F4510B]" />
              </div>
              <div>
                <h3 className="text-base font-black text-[#172B50] tracking-tight">
                  Attendance History Archive
                </h3>
                <p className="text-xs text-[#172B50]/65 font-medium mt-0.5">
                  {historyDate
                    ? `Showing recorded attendance on ${historyDate}`
                    : `Showing recorded attendance across ${historyAvailableDates.length} recorded date(s)`}
                  {selectedLocation !== 'All' ? ` • ${selectedLocation}` : ''}
                  {selectedProgram !== 'All' ? ` • ${selectedProgram}` : ''}
                  {selectedBatchObj ? ` • ${selectedBatchObj.name}` : ''}
                </p>
              </div>
            </div>

            {/* Quick Status Filter Pills & Recorded Date Shortcut */}
            <div className="flex items-center flex-wrap gap-2.5">
              {historyAvailableDates.length > 0 && (
                <div className="relative flex items-center bg-white border border-[#172B5018] rounded-full px-3 py-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#F4510B] shrink-0" />
                  <AppSelect
                    aria-label="Filter recorded history date"
                    value={historyDate}
                    onChange={(e) => {
                      setHistoryDate(e.target.value);
                      setHistoryPage(1);
                    }}
                    className="bg-transparent border-0 text-xs font-bold text-[#172B50] pl-1.5 pr-5 outline-none appearance-none cursor-pointer"
                  >
                    <option value="">All Previous Dates ({historyAvailableDates.length})</option>
                    {historyAvailableDates.map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </AppSelect>
                  <ChevronDown className="w-3.5 h-3.5 text-[#172B50]/60 pointer-events-none absolute right-2.5" />
                </div>
              )}

              <div className="inline-flex items-center bg-white p-1 rounded-full border border-[#172B5014] shadow-2xs gap-1">
                {[
                  { id: 'All', label: `All (${historyRows.length})` },
                  { id: ATTENDANCE_STATUSES.PRESENT, label: 'Present' },
                  { id: ATTENDANCE_STATUSES.ABSENT, label: 'Absent' }
                ].map(pill => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => { setSelectedStatus(pill.id); setHistoryPage(1); }}
                    className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                      selectedStatus === pill.id
                        ? pill.id === ATTENDANCE_STATUSES.PRESENT
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : pill.id === ATTENDANCE_STATUSES.ABSENT
                          ? 'bg-[#F4510B] text-white shadow-2xs'
                          : 'bg-[#172B50] text-white shadow-2xs'
                        : 'text-[#172B50]/75 hover:bg-[#FFF4E8]'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 10-Column Historical Attendance Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FFF4E8] text-[#172B50] font-black uppercase tracking-wider text-[11px] border-y border-[#172B5012]">
                <tr>
                  <th className="py-3.5 px-4 whitespace-nowrap">Kid ID</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Kid Name</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Parent Name</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Parent Phone</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Program</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Location</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Batch</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Attendance Date</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Attendance Status</th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#172B5010]">
                {paginatedHistoryRows.length === 0 ? (
                  <tr>
                    <td colSpan="10" className="p-0">
                      <div className="py-16 text-center flex flex-col items-center justify-center">
                        <History className="w-11 h-11 text-[#F4510B]/40 mb-2.5" />
                        <h4 className="text-lg font-black text-[#172B50]">No historical attendance records</h4>
                        <p className="text-xs text-[#172B50]/65 mt-1 max-w-md mx-auto">
                          No recorded sessions match the selected location, program, batch, date, coach, or status filters.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginatedHistoryRows.map(row => {
                    const { student, batch, date, currentStatus, approvalStatus, parentInfo } = row;
                    return (
                      <tr key={row.id} className="hover:bg-[#FFF4E8]/35 transition-colors">
                        {/* 1. Kid ID */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg font-bold text-xs text-[#F4510B] bg-[#FFF5ED] border border-[#F4510B25] shadow-2xs">
                            {student.id}
                          </span>
                        </td>

                        {/* 2. Kid Name */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={
                                student.avatar ||
                                'https://images.unsplash.com/photo-1544717305-2782549b5136?w=150&auto=format&fit=crop&q=80'
                              }
                              alt={student.name}
                              className="w-8 h-8 rounded-xl object-cover ring-1 ring-[#172B5015] shrink-0"
                            />
                            <span className="font-extrabold text-[#172B50] text-sm">{student.name}</span>
                          </div>
                        </td>

                        {/* 3. Parent Name */}
                        <td className="py-3.5 px-4 whitespace-nowrap font-bold text-[#172B50]">
                          {parentInfo.name}
                        </td>

                        {/* 4. Parent Phone */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#172B50]/80">
                            <Phone className="w-3 h-3 text-[#F4510B] shrink-0" />
                            <span>{parentInfo.phone}</span>
                          </div>
                        </td>

                        {/* 5. Program */}
                        <td className="py-3.5 px-4 whitespace-nowrap font-bold text-[#172B50]">
                          {student.program || batch?.program || 'Sports Program'}
                        </td>

                        {/* 6. Location */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#F4510B]">
                            <MapPin className="w-3.5 h-3.5 text-[#F4510B]" />
                            <span>{student.center}</span>
                          </span>
                        </td>

                        {/* 7. Batch */}
                        <td className="py-3.5 px-4 whitespace-nowrap font-bold text-[#172B50]">
                          {batch?.name || row.savedRecord?.batchName || '—'}
                        </td>

                        {/* 8. Attendance Date */}
                        <td className="py-3.5 px-4 whitespace-nowrap font-bold text-[#172B50]">
                          {date}
                        </td>

                        {/* 9. Attendance Status */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${
                                currentStatus === ATTENDANCE_STATUSES.PRESENT
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : currentStatus === ATTENDANCE_STATUSES.ABSENT
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : currentStatus === ATTENDANCE_STATUSES.LEAVE
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : 'bg-purple-50 text-purple-700 border border-purple-200'
                              }`}
                            >
                              {currentStatus === ATTENDANCE_STATUSES.PRESENT && <Check className="w-3 h-3 text-emerald-600" />}
                              {currentStatus === ATTENDANCE_STATUSES.ABSENT && <X className="w-3 h-3 text-rose-600" />}
                              <span>{currentStatus}</span>
                            </span>
                            <ApprovalStatusBadge status={approvalStatus} />
                          </div>
                        </td>

                        {/* 10. Actions (Three Horizontal Dots) */}
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <div className="attendance-row-menu-container inline-block">
                            <button
                              type="button"
                              aria-label={`History actions for ${student.name}`}
                              onClick={(e) => handleOpenThreeDotMenu(e, row, 'history')}
                              className="w-8 h-8 rounded-full inline-flex items-center justify-center bg-[#FFF4E8] hover:bg-[#F4510B] text-[#172B50] hover:text-white border border-[#172B5015] transition-all cursor-pointer"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* History Pagination Footer */}
          <div className="px-5 py-3.5 bg-[#FFF4E8]/40 border-t border-[#172B5012] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#172B50]">
            <span className="font-semibold opacity-75">
              Page {safeHistoryPage} of {historyTotalPages} &bull; {historyRows.length} historical record{historyRows.length === 1 ? '' : 's'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeHistoryPage <= 1}
                onClick={() => setHistoryPage(p => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-[#172B5018] bg-white font-bold text-[#172B50] disabled:opacity-40 hover:bg-[#FFF4E8] inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                disabled={safeHistoryPage >= historyTotalPages}
                onClick={() => setHistoryPage(p => Math.min(historyTotalPages, p + 1))}
                className="px-3 py-1.5 rounded-lg border border-[#172B5018] bg-white font-bold text-[#172B50] disabled:opacity-40 hover:bg-[#FFF4E8] inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* FLOATING THREE-HORIZONTAL-DOT ROW MENU                                */}
      {/* ===================================================================== */}
      {openMenuRow && (
        <div
          className="attendance-row-menu-container fixed z-[70] w-56 bg-white rounded-2xl border border-[#172B5018] shadow-xl py-1.5 animate-in fade-in zoom-in-95 duration-150"
          style={{ top: `${openMenuRow.top}px`, left: `${openMenuRow.left}px` }}
        >
          <div className="px-3.5 py-1.5 border-b border-slate-100">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#172B50]/45 block">
              {openMenuRow.row.student.name}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              const target = openMenuRow.row;
              const src = openMenuRow.source;
              if (target?.savedRecord?.id) {
                markRecordReviewed(target.savedRecord.id);
              }
              setOpenMenuRow(null);
              setDetailsModalRow({ ...target, source: src });
            }}
            className="w-full text-left px-3.5 py-2.5 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] flex items-center gap-2.5 cursor-pointer transition-colors"
          >
            <Eye className="w-3.5 h-3.5 text-[#172B50]/70" />
            <span>View Details</span>
          </button>

          <button
            type="button"
            onClick={() => openEditRowModal(openMenuRow.row, openMenuRow.source)}
            className="w-full text-left px-3.5 py-2.5 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] flex items-center gap-2.5 cursor-pointer transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5 text-[#F4510B]" />
            <span>Edit Attendance</span>
          </button>

          {openMenuRow.source !== 'history' &&
            openMenuRow.row.savedRecord &&
            isValidRecordForApproval(openMenuRow.row.savedRecord) && (
              <button
                type="button"
                onClick={() => {
                  const target = openMenuRow.row;
                  setOpenMenuRow(null);
                  markRecordReviewed(target.savedRecord.id);
                  setApproveModalTarget({
                    recordId: target.savedRecord.id,
                    recordIds: [target.savedRecord.id],
                    batchId: target.batch?.id || target.savedRecord?.batchId,
                    batchName: target.batch?.name || target.savedRecord?.batchName,
                    date: target.date || target.savedRecord?.date || selectedDate,
                    location: target.student.center,
                    studentIds: [target.student.id],
                    studentName: target.student.name
                  });
                  setApproveNotes('');
                }}
                className="w-full text-left px-3.5 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Approve Attendance</span>
              </button>
            )}

          {openMenuRow.source !== 'history' &&
            openMenuRow.row.savedRecord &&
            !isAttendanceRecordMissed(openMenuRow.row.savedRecord) &&
            openMenuRow.row.savedRecord.submittedByRole === 'coach' &&
            openMenuRow.row.approvalStatus !== ATTENDANCE_APPROVAL_STATUSES.APPROVED &&
            openMenuRow.row.approvalStatus !== ATTENDANCE_APPROVAL_STATUSES.REJECTED && (
              <button
                type="button"
                onClick={() => {
                  const target = openMenuRow.row;
                  setOpenMenuRow(null);
                  setRejectModalTarget({
                    batchId: target.batch?.id || target.savedRecord?.batchId,
                    batchName: target.batch?.name || target.savedRecord?.batchName,
                    date: target.date || target.savedRecord?.date || selectedDate,
                    location: target.student.center,
                    studentIds: [target.student.id],
                    studentName: target.student.name
                  });
                  setRejectReason('');
                }}
                className="w-full text-left px-3.5 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-50 flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <XCircle className="w-3.5 h-3.5 text-rose-600" />
                <span>Reject Attendance</span>
              </button>
            )}

          <button
            type="button"
            onClick={() => {
              const target = openMenuRow.row;
              setOpenMenuRow(null);
              setHistoryModalRow(target);
            }}
            className="w-full text-left px-3.5 py-2.5 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] flex items-center gap-2.5 cursor-pointer transition-colors border-t border-slate-100"
          >
            <History className="w-3.5 h-3.5 text-[#172B50]/70" />
            <span>View Change History</span>
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: EDIT ATTENDANCE WITH REQUIRED REASON & CONFIRMATION          */}
      {/* ===================================================================== */}
      {editModalRow && (
        <Modal
          isOpen={Boolean(editModalRow)}
          onClose={() => setEditModalRow(null)}
          title="Edit Student Attendance"
          subtitle={`${editModalRow.student.name} (${editModalRow.student.id}) • ${editModalRow.date || editModalRow.savedRecord?.date || selectedDate}`}
        >
          <form onSubmit={handleConfirmRowEdit} className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-[#FFF4E8]/70 border border-[#F4510B20] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-[#172B50]/60 font-semibold block">Student &amp; Program</span>
                <span className="font-bold text-[#172B50]">
                  {editModalRow.student.name} ({editModalRow.student.id}) • {editModalRow.student.program || editModalRow.batch?.program || 'Program'}
                </span>
              </div>
              <div>
                <span className="text-[#172B50]/60 font-semibold block">Batch &amp; Location</span>
                <span className="font-bold text-[#172B50]">
                  {editModalRow.batch?.name || 'Batch'} • {editModalRow.student.center}
                </span>
              </div>
              <div>
                <span className="text-[#172B50]/60 font-semibold block">Scheduled Session</span>
                <span className="font-bold text-[#172B50]">
                  {selectedScheduleObj
                    ? formatScheduledSessionLabel(selectedScheduleObj)
                    : (editModalRow.savedRecord?.sessionStartTime
                        ? `${editModalRow.date || editModalRow.savedRecord.date} • ${editModalRow.savedRecord.sessionStartTime} – ${editModalRow.savedRecord.sessionEndTime || ''}`
                        : (editModalRow.date || editModalRow.savedRecord?.date || selectedDate))}
                </span>
              </div>
              <div>
                <span className="text-[#172B50]/60 font-semibold block">Current Recorded Status</span>
                <span className="font-black text-[#F4510B]">
                  {editModalRow.currentStatus}
                  {editModalRow.approvalStatus ? ` (${editModalRow.approvalStatus})` : ''}
                </span>
              </div>
            </div>

            {editModalRow.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  This record is already <strong>Approved &amp; Published</strong>. Saving a correction updates this record in-place and immediately reflects the corrected status in the linked Parent Portal without creating duplicates.
                </span>
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-2">
                Select Attendance Status
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  ATTENDANCE_STATUSES.PRESENT,
                  ATTENDANCE_STATUSES.ABSENT
                ].map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setEditNewStatus(st)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                      editNewStatus === st
                        ? st === 'Present'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white text-[#172B50] border-slate-200 hover:bg-[#FFF4E8]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1.5">
                Correction Reason (Required for Audit Log) <span className="text-[#F4510B]">*</span>
              </label>
              <textarea
                rows="3"
                required
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Explain why attendance status is being changed..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#172B5020] text-xs font-medium text-[#172B50] focus:outline-none focus:border-[#F4510B]"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={editConfirmed}
                onChange={(e) => setEditConfirmed(e.target.checked)}
                className="mt-0.5 accent-[#F4510B]"
              />
              <span className="text-xs text-[#172B50] font-semibold leading-snug">
                Confirm correction: Update status from <strong>{editModalRow.currentStatus}</strong> to{' '}
                <strong>{editNewStatus}</strong> and record in permanent audit trail.
              </span>
            </label>

            <div className="flex flex-wrap justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditModalRow(null)}
                className="px-4 py-2 rounded-xl border border-[#172B5020] text-xs font-bold text-[#172B50] hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#FFF4E8] border border-[#F4510B]/35 text-[#F4510B] text-xs font-black hover:bg-[#ffe7d1] cursor-pointer"
              >
                Save Changes
              </button>
              <button
                type="button"
                onClick={(e) => handleConfirmRowEdit(e, true)}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black hover:bg-emerald-700 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Save &amp; Approve</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: APPROVE & PUBLISH TO PARENT PORTAL                           */}
      {/* ===================================================================== */}
      {approveModalTarget && (
        <Modal
          isOpen={Boolean(approveModalTarget)}
          onClose={() => setApproveModalTarget(null)}
          title="Approve & Publish Attendance"
          subtitle={
            approveModalTarget.studentName
              ? `${approveModalTarget.studentName} • ${approveModalTarget.batchName} (${approveModalTarget.date})`
              : `${approveModalTarget.batchName} • ${approveModalTarget.location} (${approveModalTarget.date})`
          }
        >
          <form onSubmit={handleConfirmApprove} className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-900 leading-relaxed">
                Approving attendance will lock the approval status as <strong>Approved</strong>, notify the Coach, and immediately publish the attendance status to the linked <strong>Parent Portal</strong>.
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1.5">
                Internal Admin Approval Notes (Optional, never shown to parents)
              </label>
              <textarea
                rows="2"
                value={approveNotes}
                onChange={(e) => setApproveNotes(e.target.value)}
                placeholder="Verified session roll call..."
                className="w-full px-3.5 py-2 rounded-xl border border-[#172B5020] text-xs font-medium text-[#172B50] focus:outline-none focus:border-[#F4510B]"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setApproveModalTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#172B5020] text-xs font-bold text-[#172B50] hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black hover:bg-emerald-700 cursor-pointer"
              >
                Approve &amp; Publish
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: REJECT & RETURN TO COACH                                     */}
      {/* ===================================================================== */}
      {rejectModalTarget && (
        <Modal
          isOpen={Boolean(rejectModalTarget)}
          onClose={() => setRejectModalTarget(null)}
          title="Reject Attendance Submission"
          subtitle={
            rejectModalTarget.studentName
              ? `${rejectModalTarget.studentName} • ${rejectModalTarget.batchName} (${rejectModalTarget.date})`
              : `${rejectModalTarget.batchName} • ${rejectModalTarget.location} (${rejectModalTarget.date})`
          }
        >
          <form onSubmit={handleConfirmReject} className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-xs text-rose-900 leading-relaxed">
                Rejected records are <strong>never published</strong> to the Parent Portal. The submission will be unlocked and sent back to the Coach with your feedback for correction and resubmission.
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1.5">
                Rejection Reason <span className="text-[#F4510B]">*</span>
              </label>
              <textarea
                rows="3"
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="State what needs to be corrected by the Coach..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#172B5020] text-xs font-medium text-[#172B50] focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setRejectModalTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#172B5020] text-xs font-bold text-[#172B50] hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-rose-600 text-white text-xs font-black hover:bg-rose-700 cursor-pointer"
              >
                Reject &amp; Return to Coach
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: IMMUTABLE AUDIT TRAIL / CHANGE HISTORY                       */}
      {/* ===================================================================== */}
      {historyModalRow && (
        <Modal
          isOpen={Boolean(historyModalRow)}
          onClose={() => setHistoryModalRow(null)}
          title="Attendance Change History & Audit Trail"
          subtitle={`${historyModalRow.student.name} (${historyModalRow.student.id}) • ${historyModalRow.batch?.name || 'Batch'} • ${historyModalRow.date || historyModalRow.savedRecord?.date || selectedDate}`}
        >
          <div className="space-y-4">
            {!historyModalRow.savedRecord ? (
              <div className="py-10 text-center text-xs text-[#172B50]/60">
                No attendance has been submitted for this athlete on {historyModalRow.date || selectedDate} yet.
              </div>
            ) : (
              <>
                <div className="p-3.5 rounded-2xl bg-[#FFF4E8]/70 border border-[#F4510B20] grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-[#172B50]/60 font-semibold block">Original Coach Attendance</span>
                    <span className="font-bold text-[#172B50]">
                      {historyModalRow.savedRecord.coachSubmittedStatus || historyModalRow.savedRecord.status}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#172B50]/60 font-semibold block">Current Status</span>
                    <span className="font-black text-[#F4510B]">{historyModalRow.savedRecord.status}</span>
                  </div>
                  <div>
                    <span className="text-[#172B50]/60 font-semibold block">Approval Status</span>
                    <ApprovalStatusBadge status={historyModalRow.approvalStatus} />
                  </div>
                  <div>
                    <span className="text-[#172B50]/60 font-semibold block">Submitted By</span>
                    <span className="font-bold text-[#172B50]">{historyModalRow.savedRecord.submittedByName || historyModalRow.savedRecord.markedBy}</span>
                  </div>
                  <div>
                    <span className="text-[#172B50]/60 font-semibold block">Submitted At</span>
                    <span className="font-bold text-[#172B50]">{formatReadableTimestamp(historyModalRow.savedRecord.submittedAt || historyModalRow.savedRecord.createdAt)}</span>
                  </div>
                  {historyModalRow.savedRecord.approvedBy && (
                    <div>
                      <span className="text-emerald-700 font-semibold block">Approved By</span>
                      <span className="font-bold text-emerald-800">
                        {historyModalRow.savedRecord.approvedBy} ({formatReadableTimestamp(historyModalRow.savedRecord.approvedAt)})
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {(historyModalRow.savedRecord.auditTrail || []).length === 0 ? (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                      Recorded Status: <strong>{historyModalRow.savedRecord.status}</strong> on {formatReadableTimestamp(historyModalRow.savedRecord.createdAt)}.
                    </div>
                  ) : (
                    [...(historyModalRow.savedRecord.auditTrail || [])].map((entry, idx) => (
                      <div
                        key={entry.id || idx}
                        className="p-3.5 rounded-2xl bg-white border border-[#172B5015] shadow-2xs space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-[#172B50]">{entry.action}</span>
                          <span className="text-[11px] font-semibold text-[#172B50]/60">
                            {formatReadableTimestamp(entry.timestamp)}
                          </span>
                        </div>
                        <div className="text-[#172B50]/80">
                          By: <strong className="text-[#172B50]">{entry.actorName}</strong> ({entry.actorRole})
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          {entry.oldStatus && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold">
                              From: {entry.oldStatus}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md bg-[#FFF4E8] text-[#F4510B] font-bold">
                            Status: {entry.newStatus}
                          </span>
                          {entry.newApprovalStatus && (
                            <ApprovalStatusBadge status={entry.newApprovalStatus} />
                          )}
                        </div>
                        {entry.reason && (
                          <p className="text-[11px] text-[#172B50]/70 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100">
                            Reason: {entry.reason}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] text-[#172B50]/60">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    <span>Audit history is permanent and read-only.</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setHistoryModalRow(null)}
                    className="px-4 py-1.5 rounded-xl bg-[#172B50] text-white font-bold hover:bg-[#F4510B] transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}

      {/* ===================================================================== */}
      {/* MODAL 5: VIEW ATTENDANCE DETAILS                                      */}
      {/* ===================================================================== */}
      {detailsModalRow && (
        <Modal
          isOpen={Boolean(detailsModalRow)}
          onClose={() => setDetailsModalRow(null)}
          title="Attendance Record Details"
          subtitle={`${detailsModalRow.student.name} (${detailsModalRow.student.id}) • ${detailsModalRow.date || detailsModalRow.savedRecord?.date}`}
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-[#FFF4E8]/70 border border-[#F4510B20] text-xs">
              <div>
                <span className="text-[#172B50]/60 font-semibold block">Athlete</span>
                <span className="font-black text-[#172B50] text-sm">{detailsModalRow.student.name}</span>
                <span className="block text-[11px] text-[#F4510B] font-bold">{detailsModalRow.student.id}</span>
              </div>
              <div>
                <span className="text-[#172B50]/60 font-semibold block">Parent Contact</span>
                <span className="font-bold text-[#172B50] block">{detailsModalRow.parentInfo.name}</span>
                <span className="text-[11px] text-[#172B50]/75">{detailsModalRow.parentInfo.phone}</span>
              </div>
              <div>
                <span className="text-[#172B50]/60 font-semibold block">Location &amp; Program</span>
                <span className="font-bold text-[#172B50]">{detailsModalRow.student.center} &bull; {detailsModalRow.student.program || detailsModalRow.batch?.program}</span>
              </div>
              <div>
                <span className="text-[#172B50]/60 font-semibold block">Scheduled Session</span>
                <span className="font-bold text-[#172B50]">
                  {detailsModalRow.batch?.name || detailsModalRow.savedRecord?.batchName || '—'}
                  {detailsModalRow.savedRecord?.sessionStartTime && (
                    <span className="text-[11px] text-[#172B50]/70 block">
                      {detailsModalRow.savedRecord.sessionStartTime} – {detailsModalRow.savedRecord.sessionEndTime || ''}
                    </span>
                  )}
                </span>
              </div>
              <div>
                <span className="text-[#172B50]/60 font-semibold block">
                  {detailsModalRow.savedRecord?.adminCorrected ? 'Updated Attendance Status' : 'Coach-Submitted Status'}
                </span>
                <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                  <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                    detailsModalRow.currentStatus === ATTENDANCE_STATUSES.PRESENT
                      ? 'bg-emerald-100 text-emerald-800'
                      : detailsModalRow.currentStatus === ATTENDANCE_STATUSES.ABSENT
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}>
                    {detailsModalRow.currentStatus}
                  </span>
                  {detailsModalRow.savedRecord?.adminCorrected && (
                    <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-black">
                      Admin Corrected (Coach: {detailsModalRow.savedRecord.coachSubmittedStatus || 'Not Marked'})
                    </span>
                  )}
                </div>
              </div>
              <div>
                <span className="text-[#172B50]/60 font-semibold block">Approval Status</span>
                <div className="mt-0.5">
                  <ApprovalStatusBadge status={detailsModalRow.approvalStatus} />
                </div>
              </div>
            </div>

            {detailsModalRow.savedRecord ? (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[#172B50]/65 font-semibold">Submitted By:</span>
                  <span className="font-bold text-[#172B50]">
                    {detailsModalRow.savedRecord.submittedByName || detailsModalRow.savedRecord.markedBy || 'Coach'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#172B50]/65 font-semibold">Submission Date &amp; Time:</span>
                  <span className="font-bold text-[#172B50]">
                    {formatReadableTimestamp(detailsModalRow.savedRecord.submittedAt || detailsModalRow.savedRecord.createdAt)}
                  </span>
                </div>
                {detailsModalRow.savedRecord.adminCorrected && (
                  <div className="pt-2 border-t border-slate-200 space-y-1 text-blue-900">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold">Admin Corrected By:</span>
                      <span className="font-bold">
                        {detailsModalRow.savedRecord.correctedByAdminName} ({formatReadableTimestamp(detailsModalRow.savedRecord.correctionTimestamp)})
                      </span>
                    </div>
                    {detailsModalRow.savedRecord.correctionReason && (
                      <div>
                        <span className="font-semibold">Correction Reason: </span>
                        <span>{detailsModalRow.savedRecord.correctionReason}</span>
                      </div>
                    )}
                  </div>
                )}
                {detailsModalRow.savedRecord.approvedBy && (
                  <div className="flex justify-between gap-2">
                    <span className="text-emerald-700 font-semibold">Approved By:</span>
                    <span className="font-bold text-emerald-800">
                      {detailsModalRow.savedRecord.approvedBy} ({formatReadableTimestamp(detailsModalRow.savedRecord.approvedAt)})
                    </span>
                  </div>
                )}
                {detailsModalRow.savedRecord.rejectedBy && (
                  <div className="flex justify-between gap-2">
                    <span className="text-rose-700 font-semibold">Rejected By:</span>
                    <span className="font-bold text-rose-800">
                      {detailsModalRow.savedRecord.rejectedBy} ({formatReadableTimestamp(detailsModalRow.savedRecord.rejectedAt)})
                    </span>
                  </div>
                )}
                {detailsModalRow.savedRecord.adminNotes && (
                  <div className="pt-2 border-t border-slate-200 text-[#172B50]/80">
                    <span className="font-bold text-[#172B50]">Admin Notes: </span>
                    {detailsModalRow.savedRecord.adminNotes}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900">
                <strong>Not Submitted:</strong> Coach has not marked attendance for this student yet. Use <strong>Edit Attendance</strong> below to record Present or Absent with a correction reason.
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  const target = detailsModalRow;
                  setDetailsModalRow(null);
                  setHistoryModalRow(target);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#172B5020] bg-white text-[#172B50] text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-[#172B50]/70" />
                <span>View Change History</span>
              </button>
              {!isSuperCoachViewOnly && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailsModalRow;
                      setDetailsModalRow(null);
                      openEditRowModal(target, target.source || 'register');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#F4510B]/30 bg-[#FFF4E8] text-[#F4510B] text-xs font-bold hover:bg-[#ffe7d1] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Attendance</span>
                  </button>
                  {detailsModalRow.savedRecord && isValidRecordForApproval(detailsModalRow.savedRecord) && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailsModalRow;
                        setDetailsModalRow(null);
                        setApproveModalTarget({
                          recordId: target.savedRecord.id,
                          recordIds: [target.savedRecord.id],
                          batchId: target.batch?.id || target.savedRecord?.batchId,
                          batchName: target.batch?.name || target.savedRecord?.batchName,
                          date: target.date || target.savedRecord?.date || selectedDate,
                          location: target.student.center,
                          studentIds: [target.student.id],
                          studentName: target.student.name
                        });
                        setApproveNotes('');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black hover:bg-emerald-700 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve Attendance</span>
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => setDetailsModalRow(null)}
                className="px-4 py-2 rounded-xl bg-[#172B50] text-white text-xs font-bold hover:bg-[#F4510B] transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
