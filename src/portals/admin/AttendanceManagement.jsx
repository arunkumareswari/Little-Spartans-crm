import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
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
  MoreHorizontal,
  Edit3,
  CheckCircle2,
  History,
  Phone,
  Lock,
  Eye
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { useAttendanceApi } from '../../features/attendance/useAttendanceApi';
import { batchesOnDay, expectedOnDay } from '../../features/attendance/dayRegister';
import { getCommonLocations } from '../../services/locationService';
import { isProgramAvailableAtLocation } from '../../services/programCatalogService';
import {
  ATTENDANCE_STATUSES,
  filterStudentsForAttendance,
  getSavedAttendanceRecord,
  resolveStudentBatch,
  isChildActivelyEnrolledInBatch,
  isAttendanceRecordMissed,
  formatScheduledSessionLabel
} from '../../services/attendanceService';
import Modal from '../../components/common/Modal';
import { csvLine } from '../../features/reports/exportOptions';
import { DateInput, dateLabel } from '../../components/common/DateTimeInputs';
import AppSelect from '../../components/common/AppSelect';
import KidAvatar from '../../components/common/KidAvatar';

function ParentCell({ parent }) {
  return (
    <>
      <span className="font-bold text-[#172B50] block">{parent.name}</span>
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#172B50]/70 mt-0.5 whitespace-nowrap">
        <Phone className="w-3 h-3 text-[#F4510B] shrink-0" />
        {parent.phone}
      </span>
    </>
  );
}

function ClassCell({ program, batch, center }) {
  return (
    <>
      <span className="font-bold text-[#172B50] block">{program}</span>
      <span className="text-[11px] text-[#172B50]/70 block mt-0.5">
        {batch && `${batch} • `}
        <span className="font-bold text-[#F4510B] whitespace-nowrap">{center}</span>
      </span>
    </>
  );
}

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

  // Primary View Switch: 'register' | 'history'
  const [adminViewMode, setAdminViewMode] = useState('register');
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
  const [savingRow, setSavingRow] = useState(null); // draftKey of the row being saved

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
  // STUDENT ATTENDANCE REGISTER ROWS (STRICT DEPENDENT FILTERING)
  // =========================================================================
  const selectedScheduleObj = useMemo(
    () => (data.classSchedules || []).find(s => s.id === selectedScheduleId) || null,
    [data.classSchedules, selectedScheduleId]
  );

  const effectiveRegisterBatchId = selectedBatchId;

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

  const dayBatchIds = useMemo(() => batchesOnDay(data.classSchedules, selectedDate), [data.classSchedules, selectedDate]);

  const studentRows = useMemo(() => {
    const toRow = (student, batch, savedRecord) => {
      const batchId = batch?.id || 'UNASSIGNED';
      const draftKey = `${student.id}::${batchId}::${selectedDate}::${student.center}`;
      const savedStatus = savedRecord?.status || ATTENDANCE_STATUSES.NOT_MARKED;
      return {
        student,
        batch,
        batchId,
        draftKey,
        savedStatus,
        currentStatus: draftStatuses[draftKey] || savedStatus,
        isDirty: Boolean(draftStatuses[draftKey] && draftStatuses[draftKey] !== savedStatus),
        savedRecord,
        parentInfo: resolveParentDetails(student, savedRecord),
      };
    };
    const rows = filteredStudents
      .filter(student => expectedOnDay(student, selectedDate, dayBatchIds))
      .map(student => {
        const batch = resolveStudentBatch(student, data.classes || [], student.batchId);
        const saved = getSavedAttendanceRecord(data.attendanceRecords || [], {
          studentId: student.id,
          batchId: batch?.id,
          date: selectedDate,
          location: student.center,
        });
        return toRow(student, batch, saved);
      });
    // Marked that day but not in the list above: a compensation class, or a kid who has moved or left since.
    const listed = new Set(rows.map(r => `${r.student.id}::${r.batchId}`));
    const others = (data.attendanceRecords || [])
      .filter(
        rec =>
          rec.date === selectedDate &&
          !listed.has(`${rec.studentId}::${rec.batchId}`) &&
          (selectedLocation === 'All' || rec.location === selectedLocation) &&
          (selectedProgram === 'All' || rec.program === selectedProgram) &&
          (selectedBatchId === 'All' || rec.batchId === selectedBatchId)
      )
      .map(rec => {
        const known = (data.students || []).find(st => st.id === rec.studentId);
        const student = { ...known, id: rec.studentId, name: rec.studentName, center: rec.location, program: rec.program, parentName: rec.parentName, parentPhone: rec.parentPhone };
        return toRow(student, { id: rec.batchId, name: rec.batchName, program: rec.program, center: rec.location }, rec);
      });
    return [...rows, ...others];
  }, [filteredStudents, dayBatchIds, data.classes, data.students, data.attendanceRecords, data.parents, data.userAccounts, selectedLocation, selectedProgram, selectedBatchId, selectedDate, draftStatuses]);

  const totalStudents = studentRows.length;
  const presentCount = studentRows.filter(r => r.currentStatus === ATTENDANCE_STATUSES.PRESENT).length;
  const absentCount = studentRows.filter(r => r.currentStatus === ATTENDANCE_STATUSES.ABSENT).length;
  const notMarkedCount = studentRows.filter(r => r.currentStatus === ATTENDANCE_STATUSES.NOT_MARKED).length;
  const markedCount = presentCount + absentCount;
  const attendancePct = markedCount > 0 ? Math.round((presentCount / markedCount) * 100) : 0;
  const dirtyRowsCount = studentRows.filter(r => r.isDirty).length;

  const displayedRows = useMemo(() => {
    return studentRows.filter(r => selectedStatus === 'All' || r.currentStatus === selectedStatus);
  }, [studentRows, selectedStatus]);

  const totalPages = Math.max(1, Math.ceil(displayedRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRows = displayedRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const selectedBatchObj =
    effectiveRegisterBatchId !== 'All'
      ? (data.classes || []).find(c => c.id === effectiveRegisterBatchId)
      : null;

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
          name: rec.childName || rec.studentName || 'Kid',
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

  /** `status` is the mark to start from; without it, the kid's present mark. */
  const openEditRowModal = (row, source = 'register', status = row.currentStatus) => {
    setOpenMenuRow(null);
    setEditModalRow({ ...row, source });
    setEditNewStatus(
      status === ATTENDANCE_STATUSES.ABSENT
        ? ATTENDANCE_STATUSES.ABSENT
        : ATTENDANCE_STATUSES.PRESENT
    );
    setEditReason('');
    setEditConfirmed(false);
  };

  // The Admin marks in the row itself, once the class day has come. The Super Coach only looks.
  const canMarkInRow = !isSuperCoachViewOnly && selectedDate <= todayYmd;

  /** A first mark is saved at once; changing a mark opens the form, because it needs a reason. */
  const handleRowMark = async (row, status) => {
    if (savingRow || row.currentStatus === status) return;
    if (row.savedRecord) {
      openEditRowModal(row, 'register', status);
      return;
    }
    setSavingRow(row.draftKey);
    try {
      await editSingleStudentAttendanceRecord({ studentId: row.student.id, batchId: row.batch?.id, date: selectedDate, newStatus: status });
    } finally {
      setSavingRow(null);
    }
  };

  const handleConfirmRowEdit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!editModalRow) return;
    const { student, batch, savedRecord } = editModalRow;
    const targetDate = savedRecord?.date || editModalRow.date || selectedDate;

    if (!savedRecord && batch && !isChildActivelyEnrolledInBatch(student, batch)) {
      addToast(`Validation Error: ${student.name} does not belong to batch ${batch.name}.`, 'error');
      return;
    }

    if (editNewStatus !== ATTENDANCE_STATUSES.PRESENT && editNewStatus !== ATTENDANCE_STATUSES.ABSENT) {
      addToast('Only Present or Absent can be recorded for kid attendance.', 'error');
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
      onlyMissed: false
    });

    if (res?.success) {
      setDraftStatuses(prev => {
        const next = { ...prev };
        delete next[editModalRow.draftKey];
        return next;
      });
      setEditModalRow(null);
    }
  };

  const handleExportData = () => {
    const sourceRows = adminViewMode === 'history' ? historyRows : studentRows;
    if (sourceRows.length === 0) {
      addToast('No kid records to export.', 'error');
      return;
    }
    const headers = ['KID ID', 'KID NAME', 'PARENT NAME', 'PARENT PHONE', 'PROGRAM', 'LOCATION', 'BATCH', 'DATE', 'STATUS'];
    const rows = sourceRows.map(r => [
      r.student.id,
      r.student.name,
      r.parentInfo.name,
      r.parentInfo.phone,
      r.student.program || r.batch?.program || '',
      r.student.center,
      r.batch?.name || '',
      r.date || selectedDate,
      r.currentStatus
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
                Daily Kid Attendance Register
              </h2>
            </div>

            {/* Sub-mode Toggle: All Attendance | Attendance History */}
            <div className="inline-flex items-center bg-[#FFF4E8] p-1 rounded-full border border-[#F4510B25] gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setAdminViewMode('register');
                  setSelectedScheduleId('');
                }}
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

                {/* 4. Date */}
                <div>
                  <label className="text-xs font-bold text-[#172B50] block mb-1.5">
                    Date
                  </label>
                  <div className="relative flex items-center bg-[#FFF4E8]/55 border border-[#F4510B22] rounded-full px-3.5 py-2 hover:border-[#F4510B]/50 transition-all">
                    <DateInput
                      aria-label="Register date"
                      value={selectedDate}
                      min={data.dates?.from}
                      max={data.dates?.to}
                      onChange={(e) => {
                        setSelectedDate(e.target.value || todayYmd);
                        setSelectedScheduleId('');
                        setCurrentPage(1);
                      }}
                      className="w-full bg-transparent border-0 text-xs sm:text-sm font-bold text-[#172B50] outline-none"
                    />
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
                aria-label="Filter kid attendance by location"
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-4 border-t border-[#172B500E]">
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

          {/* Search Athlete */}
          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1.5">
              Search Kid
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
      {/* VIEW 2: STUDENT ATTENDANCE REGISTER TABLE (8 EXACT COLUMNS)           */}
      {/* ===================================================================== */}
      {adminViewMode === 'register' && (
        <div className="bg-white rounded-3xl border border-[#172B5014] shadow-xs overflow-hidden">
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
                    ? 'All Locations Kid Register'
                    : `${selectedLocation} Kid Register`}
                </h3>
                <p className="text-xs text-[#172B50]/65 font-medium mt-0.5">
                  {dateLabel(selectedDate)}
                  {selectedBatchObj ? ` • ${selectedBatchObj.schedule} • ${selectedBatchObj.coach}` : ''}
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
                  {attendancePct}% Turnout ({presentCount}/{markedCount})
                </span>
              </div>
            </div>
          </div>

          {/* Responsive Table with the kid, parent, class and mark */}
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
                    <span>Parent</span>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-[#F4510B]" />
                      <span>Program &amp; Location</span>
                    </div>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#F4510B]" />
                      <span>Attendance</span>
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
                    <td colSpan="6" className="p-0">
                      <div className="py-16 sm:py-20 relative overflow-hidden text-center flex flex-col items-center justify-center">
                        <Users className="w-12 h-12 text-[#F4510B]/40 mb-3" />
                        <h3 className="text-lg sm:text-xl font-black text-[#172B50] tracking-tight mb-1">
                          {dayBatchIds.size === 0 ? 'No class on this day' : 'No kids to show'}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#172B50]/70 max-w-md mx-auto leading-relaxed">
                          {dayBatchIds.size === 0 ? 'Pick another date to see its register.' : 'No kid has a class on this day for the chosen filters.'}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginatedRows.map(row => {
                    const { student, batch, currentStatus, parentInfo } = row;
                    return (
                      <tr key={row.draftKey} className="hover:bg-[#FFF4E8]/35 transition-colors">
                        {/* 1. Kid ID */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg font-bold text-xs text-[#F4510B] bg-[#FFF5ED] border border-[#F4510B25] shadow-2xs">
                            {student.id}
                          </span>
                        </td>

                        {/* 2. Kid Name */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <KidAvatar student={student} />
                            <div>
                              <span className="font-extrabold text-[#172B50] block leading-tight text-sm">
                                {student.name}
                              </span>
                              <span className="text-[11px] text-[#172B50]/65 font-medium block mt-0.5">
                                {[student.age != null && `${student.age} yrs`, student.gender].filter(Boolean).join(' • ')}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <ParentCell parent={parentInfo} />
                        </td>

                        <td className="py-3.5 px-4">
                          <ClassCell program={student.program || batch?.program || '-'} batch={batch?.name} center={student.center} />
                        </td>

                        {/* The mark */}
                        <td className="py-3.5 px-4">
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
                                  {canMarkInRow ? (
                                    [ATTENDANCE_STATUSES.PRESENT, ATTENDANCE_STATUSES.ABSENT].map((status) => {
                                      const on = displayStatus === status;
                                      const isPresent = status === ATTENDANCE_STATUSES.PRESENT;
                                      const Icon = isPresent ? Check : X;
                                      return (
                                        <button
                                          key={status}
                                          type="button"
                                          aria-pressed={on}
                                          aria-label={`${status}: ${student.name}`}
                                          disabled={Boolean(savingRow)}
                                          onClick={() => handleRowMark(row, status)}
                                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition-colors cursor-pointer disabled:opacity-60 ${
                                            on
                                              ? isPresent ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-rose-600 text-white border-rose-600'
                                              : isPresent
                                              ? 'bg-white text-[#172B50]/70 border-[#172B5020] hover:bg-emerald-50 hover:text-emerald-700'
                                              : 'bg-white text-[#172B50]/70 border-[#172B5020] hover:bg-rose-50 hover:text-rose-700'
                                          }`}
                                        >
                                          <Icon className="w-3 h-3" />
                                          <span>{status}</span>
                                        </button>
                                      );
                                    })
                                  ) : (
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
                                  )}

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

                        {/* Actions (Three Horizontal Dots) */}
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
              Page {safePage} of {totalPages} &bull; {displayedRows.length} kid{displayedRows.length === 1 ? '' : 's'}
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

          {/* Historical Attendance Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FFF4E8] text-[#172B50] font-black uppercase tracking-wider text-[11px] border-y border-[#172B5012]">
                <tr>
                  <th className="py-3.5 px-4 whitespace-nowrap">Kid ID</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Kid Name</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Parent</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Program &amp; Location</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Date</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Attendance</th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#172B5010]">
                {paginatedHistoryRows.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="p-0">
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
                    const { student, batch, date, currentStatus, parentInfo } = row;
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
                            <KidAvatar student={student} />
                            <span className="font-extrabold text-[#172B50] text-sm">{student.name}</span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <ParentCell parent={parentInfo} />
                        </td>

                        <td className="py-3.5 px-4">
                          <ClassCell program={batch?.program || student.program || '-'} batch={batch?.name || row.savedRecord?.batchName} center={student.center} />
                        </td>

                        {/* Date */}
                        <td className="py-3.5 px-4 whitespace-nowrap font-bold text-[#172B50]">
                          {dateLabel(date)}
                        </td>

                        {/* Attendance */}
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
                          </div>
                        </td>

                        {/* Actions (Three Horizontal Dots) */}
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
      {/* In <body>: inside the page's animated wrapper a fixed position is counted from the wrapper, not the screen. */}
      {openMenuRow && createPortal(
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
              setOpenMenuRow(null);
              setDetailsModalRow({ ...target, source: src });
            }}
            className="w-full text-left px-3.5 py-2.5 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] flex items-center gap-2.5 cursor-pointer transition-colors"
          >
            <Eye className="w-3.5 h-3.5 text-[#172B50]/70" />
            <span>View Details</span>
          </button>

          {!isSuperCoachViewOnly && <button
            type="button"
            onClick={() => openEditRowModal(openMenuRow.row, openMenuRow.source)}
            className="w-full text-left px-3.5 py-2.5 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] flex items-center gap-2.5 cursor-pointer transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5 text-[#F4510B]" />
            <span>Edit Attendance</span>
          </button>}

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
        </div>,
        document.body,
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: EDIT ATTENDANCE WITH REQUIRED REASON & CONFIRMATION          */}
      {/* ===================================================================== */}
      {editModalRow && (
        <Modal
          isOpen={Boolean(editModalRow)}
          onClose={() => setEditModalRow(null)}
          title="Edit Kid Attendance"
          subtitle={`${editModalRow.student.name} (${editModalRow.student.id}) • ${editModalRow.date || editModalRow.savedRecord?.date || selectedDate}`}
        >
          <form onSubmit={handleConfirmRowEdit} className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-[#FFF4E8]/70 border border-[#F4510B20] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-[#172B50]/60 font-semibold block">Kid &amp; Program</span>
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
                </span>
              </div>
            </div>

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
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black hover:bg-emerald-700 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Save</span>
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
                No attendance has been submitted for this kid on {historyModalRow.date || selectedDate} yet.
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
                    <span className="text-[#172B50]/60 font-semibold block">Submitted By</span>
                    <span className="font-bold text-[#172B50]">{historyModalRow.savedRecord.submittedByName || historyModalRow.savedRecord.markedBy}</span>
                  </div>
                  <div>
                    <span className="text-[#172B50]/60 font-semibold block">Submitted At</span>
                    <span className="font-bold text-[#172B50]">{formatReadableTimestamp(historyModalRow.savedRecord.submittedAt || historyModalRow.savedRecord.createdAt)}</span>
                  </div>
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
                <span className="text-[#172B50]/60 font-semibold block">Kid</span>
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
                {detailsModalRow.savedRecord.adminNotes && (
                  <div className="pt-2 border-t border-slate-200 text-[#172B50]/80">
                    <span className="font-bold text-[#172B50]">Admin Notes: </span>
                    {detailsModalRow.savedRecord.adminNotes}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900">
                <strong>Not Submitted:</strong> Coach has not marked attendance for this kid yet. Use <strong>Edit Attendance</strong> below to record Present or Absent with a correction reason.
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
