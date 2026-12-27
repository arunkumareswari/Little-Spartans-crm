import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  MapPin,
  ChevronLeft,
  ChevronRight,
  Users,
  Clock,
  Download,
  Layers,
  User,
  ChevronDown,
  MoreHorizontal,
  Edit3,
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
  isChildActivelyEnrolledInBatch
} from '../../services/attendanceService';
import Modal from '../../components/common/Modal';
import { csvLine } from '../../features/reports/exportOptions';
import { DateInput, dateLabel } from '../../components/common/DateTimeInputs';
import AppSelect from '../../components/common/AppSelect';
import KidAvatar from '../../components/common/KidAvatar';
import BatchCell from '../../components/common/BatchCell';
import { splitBatchName } from '../../features/people/kidAdapter';
import { openKid } from '../../features/people/useKidRoute';

/** A dropdown of the filter row, in the style of the Kids page. */
function FilterSelect({ children, ...props }) {
  return (
    <div className="relative inline-flex items-center">
      <AppSelect
        {...props}
        className="max-w-[190px] pl-3.5 pr-8 py-2 text-xs font-bold bg-white text-[#172B50] border border-[#172B5018] rounded-2xl shadow-2xs hover:border-[#F4510B50] focus:outline-none focus:border-[#F4510B] cursor-pointer appearance-none transition-all"
      >
        {children}
      </AppSelect>
      <ChevronDown className="w-3.5 h-3.5 text-[#172B50]/50 absolute right-2.5 pointer-events-none" />
    </div>
  );
}

/** `linked`: the name opens the kid's profile. */
function KidCell({ student, linked = false }) {
  return (
    <div className="flex items-center gap-2.5">
      <KidAvatar student={student} size="w-10 h-10" />
      <div>
        {linked ? (
          <button type="button" onClick={() => openKid(student.id)} className="font-extrabold text-[#172B50] hover:text-[#F4510B] hover:underline block leading-tight text-sm text-left cursor-pointer">{student.name}</button>
        ) : (
          <span className="font-extrabold text-[#172B50] block leading-tight text-sm">{student.name}</span>
        )}
        <span className="text-[11px] font-bold text-[#F4510B] block mt-0.5">{student.id}</span>
      </div>
    </div>
  );
}

const STATUS_COLOR = {
  [ATTENDANCE_STATUSES.PRESENT]: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  [ATTENDANCE_STATUSES.ABSENT]: 'bg-rose-50 text-rose-700 border-rose-200',
};
const NOT_MARKED_COLOR = 'bg-slate-50 text-[#172B50]/65 border-[#172B5020]';

/** The kid's mark. With `onClick` it can be marked or changed. */
function StatusBadge({ status, label, onClick, disabled }) {
  const look = `inline-block px-3 py-1 rounded-lg text-xs font-bold border whitespace-nowrap ${STATUS_COLOR[status] || NOT_MARKED_COLOR}`;
  if (!onClick) return <span className={look}>{status}</span>;
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={`${look} cursor-pointer hover:border-[#F4510B] disabled:opacity-60`}>
      {status}
    </button>
  );
}

/** Label on the left, value on the right: the facts of a popup. */
function Facts({ rows }) {
  return (
    <dl className="rounded-xl border border-[#172B5014] px-4 divide-y divide-[#172B5010] text-[13px]">
      {rows.filter(([, value]) => value).map(([label, value]) => (
        <div key={label} className="flex items-center justify-between gap-4 py-2.5">
          <dt className="text-[#172B50]/65">{label}</dt>
          <dd className="font-bold text-[#172B50] text-right">{value}</dd>
        </div>
      ))}
    </dl>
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
  allowedLocations,
  fixedLocation = false,
  portalRole = 'admin',
} = {}) {
  const isSuperCoachViewOnly = portalRole === 'super_coach';
  const { addToast } = useCrm();
  const {
    data,
    loadError,
    editSingleStudentAttendanceRecord,
    markAllPresent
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

  const [detailsModalRow, setDetailsModalRow] = useState(null);

  // Dependent Filters
  const [selectedLocation, setSelectedLocation] = useState(defaultLoc);
  const [selectedProgram, setSelectedProgram] = useState('All');
  const [selectedBatchId, setSelectedBatchId] = useState('All');
  const [selectedDate, setSelectedDate] = useState(todayYmd);
  const [selectedStatus, setSelectedStatus] = useState('All');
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
  const [savingRow, setSavingRow] = useState(null); // draftKey of the row being saved

  const [markAllOpen, setMarkAllOpen] = useState(false);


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

  // Dependent filter change handlers (reset downstream filters cleanly)
  const handleLocationChange = (nextLocation) => {
    setSelectedLocation(nextLocation);
    setSelectedProgram('All');
    setSelectedBatchId('All');
    setCurrentPage(1);
  };

  const handleProgramChange = (nextProg) => {
    setSelectedProgram(nextProg);
    setSelectedBatchId('All');
    setCurrentPage(1);
  };

  const handleBatchChange = (nextBatchId) => {
    setSelectedBatchId(nextBatchId);
    setCurrentPage(1);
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
  const effectiveRegisterBatchId = selectedBatchId;

  const filteredStudents = useMemo(() => {
    return filterStudentsForAttendance(scopedBaseStudents, scopedBaseClasses, {
      location: selectedLocation,
      program: selectedProgram,
      batchId: effectiveRegisterBatchId,
      coach: 'All',
      search: '',
    });
  }, [
    scopedBaseStudents,
    scopedBaseClasses,
    selectedLocation,
    selectedProgram,
    effectiveRegisterBatchId
  ]);

  const dayBatchIds = useMemo(() => batchesOnDay(data.classSchedules, selectedDate), [data.classSchedules, selectedDate]);

  const studentRows = useMemo(() => {
    const toRow = (student, batch, savedRecord) => {
      const batchId = batch?.id || 'UNASSIGNED';
      const session = (data.classSchedules || []).find(s => s.batchId === batchId && s.date === selectedDate && s.status !== 'Cancelled');
      const draftKey = `${student.id}::${batchId}::${selectedDate}::${student.center}`;
      const savedStatus = savedRecord?.status || ATTENDANCE_STATUSES.NOT_MARKED;
      return {
        student,
        batch,
        batchId,
        days: (data.classes || []).find(c => c.id === batchId)?.daysOfWeek,
        startsAt: session?.startTime || '',
        time: session?.timing || '',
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
    // The kids of one class together, the earliest class first.
    return [...rows, ...others].sort((a, b) => a.startsAt.localeCompare(b.startsAt) || (a.batch?.name || '').localeCompare(b.batch?.name || '') || (a.student.name || '').localeCompare(b.student.name || ''));
  }, [filteredStudents, dayBatchIds, data.classSchedules, data.classes, data.students, data.attendanceRecords, data.parents, data.userAccounts, selectedLocation, selectedProgram, selectedBatchId, selectedDate, draftStatuses]);

  const totalStudents = studentRows.length;
  const presentCount = studentRows.filter(r => r.currentStatus === ATTENDANCE_STATUSES.PRESENT).length;
  const absentCount = studentRows.filter(r => r.currentStatus === ATTENDANCE_STATUSES.ABSENT).length;
  const notMarkedCount = studentRows.filter(r => r.currentStatus === ATTENDANCE_STATUSES.NOT_MARKED).length;
  const markedCount = presentCount + absentCount;
  const attendancePct = markedCount > 0 ? Math.round((presentCount / markedCount) * 100) : 0;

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

  // Three-dot Row Action Handlers
  const handleOpenThreeDotMenu = (e, row) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 220;
    const viewportHeight = window.innerHeight;
    const spaceBelow = viewportHeight - rect.bottom;
    const openUpward = spaceBelow < 210;

    setOpenMenuRow({
      row,
      left: Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12)),
      top: openUpward ? Math.max(12, rect.top - 185) : rect.bottom + 6
    });
  };

  /** Present or Absent, under the "Not Marked" of a kid. */
  const openMarkMenu = (e, row) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const height = 84;
    setOpenMenuRow({ row, mark: true, left: rect.left, top: rect.bottom + 6 + height > window.innerHeight ? rect.top - height - 6 : rect.bottom + 6 });
  };

  /** `status` is the mark to start from; without it, the kid's present mark. */
  const openEditRowModal = (row, status = row.currentStatus) => {
    setOpenMenuRow(null);
    setEditModalRow(row);
    setEditNewStatus(
      status === ATTENDANCE_STATUSES.ABSENT
        ? ATTENDANCE_STATUSES.ABSENT
        : ATTENDANCE_STATUSES.PRESENT
    );
    setEditReason('');
  };

  // The Admin marks in the row itself, once the class day has come. The Super Coach only looks.
  const canMarkInRow = !isSuperCoachViewOnly && selectedDate <= todayYmd;

  /** A first mark is saved at once. Changing one goes through the form, because it needs a reason. */
  const handleRowMark = async (row, status) => {
    setOpenMenuRow(null);
    if (savingRow) return;
    setSavingRow(row.draftKey);
    try {
      await editSingleStudentAttendanceRecord({ studentId: row.student.id, batchId: row.batch?.id, date: selectedDate, newStatus: status });
    } finally {
      setSavingRow(null);
    }
  };

  // One batch at a time: every kid of the class who has no mark yet.
  const unmarkedRows = selectedBatchId === 'All' ? [] : studentRows.filter(r => !r.savedRecord);
  const handleMarkAll = async () => {
    setMarkAllOpen(false);
    setSavingRow('all');
    try {
      await markAllPresent({ studentIds: unmarkedRows.map(r => r.student.id), batchId: selectedBatchId, date: selectedDate });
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

    const res = await editSingleStudentAttendanceRecord({
      recordId: savedRecord?.id || null,
      studentId: student.id,
      batchId: savedRecord?.batchId || batch?.id,
      date: targetDate,
      sessionId: savedRecord?.sessionId || null,
      sessionStartTime: savedRecord?.sessionStartTime || '',
      sessionEndTime: savedRecord?.sessionEndTime || '',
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

  const classFacts = (row) => {
    const batch = splitBatchName(row.batch?.name || '-', row.days);
    return [
      ['Program', row.student.program || row.batch?.program],
      ['Location', row.student.center],
      ['Batch', [batch.name, batch.days].filter(Boolean).join(' · ')],
      ['Date', dateLabel(row.savedRecord?.date || selectedDate)],
      ['Time', row.time],
    ];
  };

  const handleExportData = () => {
    if (studentRows.length === 0) {
      addToast('No kid records to export.', 'error');
      return;
    }
    const headers = ['KID ID', 'KID NAME', 'PARENT NAME', 'PARENT PHONE', 'PROGRAM', 'LOCATION', 'BATCH', 'DATE', 'STATUS'];
    const rows = studentRows.map(r => [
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
    link.setAttribute('download', `attendance_register_${selectedDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addToast(`Exported ${studentRows.length} attendance record(s) to CSV.`, 'success');
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {loadError && (
        <div className="px-4 py-3 rounded-xl border text-xs font-bold bg-rose-50 border-rose-200 text-rose-800">
          Could not load: {loadError.message}
        </div>
      )}
      {/* Filters & Export */}
      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <FilterSelect aria-label="Location" value={selectedLocation} disabled={fixedLocation} onChange={(e) => handleLocationChange(e.target.value)}>
              {!fixedLocation && <option value="All">All Locations</option>}
              {commonLocations.map(loc => <option key={loc.id} value={loc.name}>{loc.name}</option>)}
            </FilterSelect>
            <FilterSelect aria-label="Program" value={selectedProgram} onChange={(e) => handleProgramChange(e.target.value)}>
              <option value="All">All Programs</option>
              {availablePrograms.map(p => <option key={p} value={p}>{p}</option>)}
            </FilterSelect>
            <FilterSelect aria-label="Batch" value={selectedBatchId} onChange={(e) => handleBatchChange(e.target.value)}>
              <option value="All">All Batches</option>
              {availableBatches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </FilterSelect>
            <div className="w-44">
              <DateInput
                aria-label="Register date"
                value={selectedDate}
                min={data.dates?.from}
                max={data.dates?.to}
                onChange={(e) => {
                  setSelectedDate(e.target.value || todayYmd);
                  setCurrentPage(1);
                }}
                className="w-full px-3.5 py-2 text-xs font-bold bg-white text-[#172B50] border border-[#172B5018] rounded-2xl shadow-2xs outline-none"
              />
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

      </div>

      {/* ===================================================================== */}
      {/* THE REGISTER OF THE CHOSEN DAY                                        */}
      {/* ===================================================================== */}
      <div className="bg-white rounded-3xl border border-[#172B5014] shadow-xs overflow-hidden">
        {/* Table Subheader */}
        <div className="px-5 py-3.5 bg-white">
          {/* Status Filter Pills, Turnout Badge & Mark All */}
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

            {markedCount > 0 && (
              <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#FFF4E8] text-[#F4510B] border border-[#F4510B25] shadow-2xs">
                <Users className="w-3.5 h-3.5 text-[#F4510B]" />
                <span>{attendancePct}% Turnout ({presentCount}/{markedCount})</span>
              </div>
            )}
            {canMarkInRow && unmarkedRows.length > 0 && (
              <button
                type="button"
                disabled={Boolean(savingRow)}
                onClick={() => setMarkAllOpen(true)}
                className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-[#F4510B] text-white hover:brightness-110 transition-colors cursor-pointer disabled:opacity-60"
              >
                <span>{savingRow === 'all' ? 'Saving...' : `Mark ${markedCount > 0 ? 'Remaining' : 'All'} Present (${unmarkedRows.length})`}</span>
              </button>
            )}
          </div>
        </div>

        {/* Responsive Table with the kid, parent, class and mark */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FFF4E8] text-[#172B50] font-black uppercase tracking-wider text-[11px] border-y border-[#172B5012]">
              <tr>
                <th className="py-3.5 px-4 whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[#F4510B]" />
                    <span>Kid Name</span>
                  </div>
                </th>
                <th className="py-3.5 px-4 whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#F4510B]" />
                    <span>Age</span>
                  </div>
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
                    <Users className="w-3.5 h-3.5 text-[#F4510B]" />
                    <span>Batch</span>
                  </div>
                </th>
                <th className="py-3.5 px-4 whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#F4510B]" />
                    <span>Time</span>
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
                  <td colSpan="8" className="p-0">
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
                  const { student, batch, currentStatus } = row;
                  return (
                    <tr key={row.draftKey} className="hover:bg-[#FFF4E8]/35 transition-colors">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <KidCell student={student} linked={!isSuperCoachViewOnly} />
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap font-semibold text-[#172B50]">
                        {student.age != null ? `${student.age} yrs` : '-'}
                      </td>

                      <td className="py-3.5 px-4 font-bold text-[#172B50] whitespace-nowrap">{student.program || batch?.program || '-'}</td>

                      <td className="py-3.5 px-4 font-bold text-[#F4510B] whitespace-nowrap">{student.center}</td>

                      <td className="py-3.5 px-4">
                        <BatchCell name={batch?.name} days={row.days} />
                      </td>

                      <td className="py-3.5 px-4 font-semibold text-[#172B50] whitespace-nowrap">{row.time || '-'}</td>

                      {/* The mark */}
                      <td className="py-3.5 px-4">
                        <div className="attendance-row-menu-container inline-block">
                          <StatusBadge
                            status={currentStatus}
                            label={`${currentStatus}: ${student.name}`}
                            disabled={Boolean(savingRow)}
                            onClick={
                              !canMarkInRow
                                ? undefined
                                : row.savedRecord
                                ? () => openEditRowModal(row, currentStatus === ATTENDANCE_STATUSES.PRESENT ? ATTENDANCE_STATUSES.ABSENT : ATTENDANCE_STATUSES.PRESENT)
                                : (e) => openMarkMenu(e, row)
                            }
                          />
                        </div>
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

      {/* ===================================================================== */}
      {/* FLOATING THREE-HORIZONTAL-DOT ROW MENU                                */}
      {/* ===================================================================== */}
      {/* In <body>: inside the page's animated wrapper a fixed position is counted from the wrapper, not the screen. */}
      {openMenuRow?.mark && createPortal(
        <div
          className="attendance-row-menu-container fixed z-[70] w-32 bg-white rounded-xl border border-[#172B5018] shadow-xl p-1 animate-in fade-in zoom-in-95 duration-150"
          style={{ top: `${openMenuRow.top}px`, left: `${openMenuRow.left}px` }}
        >
          {[ATTENDANCE_STATUSES.PRESENT, ATTENDANCE_STATUSES.ABSENT].map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => handleRowMark(openMenuRow.row, status)}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-bold cursor-pointer ${status === ATTENDANCE_STATUSES.PRESENT ? 'text-emerald-700 hover:bg-emerald-50' : 'text-rose-700 hover:bg-rose-50'}`}
            >
              {status}
            </button>
          ))}
        </div>,
        document.body,
      )}
      {openMenuRow && !openMenuRow.mark && createPortal(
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
              setOpenMenuRow(null);
              setDetailsModalRow(target);
            }}
            className="w-full text-left px-3.5 py-2.5 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] flex items-center gap-2.5 cursor-pointer transition-colors"
          >
            <Eye className="w-3.5 h-3.5 text-[#172B50]/70" />
            <span>View Details</span>
          </button>

          {canMarkInRow && openMenuRow.row.savedRecord && <button
            type="button"
            onClick={() => openEditRowModal(openMenuRow.row)}
            className="w-full text-left px-3.5 py-2.5 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] flex items-center gap-2.5 cursor-pointer transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5 text-[#F4510B]" />
            <span>Change Attendance</span>
          </button>}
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
          title="Change Attendance"
          subtitle={`${editModalRow.student.name} · ${editModalRow.student.id}`}
          width="min(480px, calc(100vw - 32px))"
        >
          <form onSubmit={handleConfirmRowEdit} className="space-y-4">
            <Facts rows={[...classFacts(editModalRow), ['Marked Now', <StatusBadge status={editModalRow.currentStatus} />]]} />

            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-2">
                Change To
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
                        ? STATUS_COLOR[st]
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
                Reason <span className="text-[#F4510B]">*</span>
              </label>
              <textarea
                rows="2"
                required
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Why is it changed? Example: came late"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#172B5020] text-xs font-medium text-[#172B50] focus:outline-none focus:border-[#F4510B]"
              />
            </div>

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
                disabled={editNewStatus === editModalRow.currentStatus}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#F4510B] text-white text-xs font-black hover:brightness-110 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span>Save</span>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {markAllOpen && (
        <Modal isOpen onClose={() => setMarkAllOpen(false)} title={`Mark ${unmarkedRows.length} kid${unmarkedRows.length === 1 ? '' : 's'} Present?`} subtitle={[selectedBatchObj?.name, dateLabel(selectedDate)].filter(Boolean).join(' · ')} width="min(460px, calc(100vw - 32px))">
          <p className="text-[13px] text-[#172B50]">{unmarkedRows.map(r => r.student.name).join(', ')}</p>
          {absentCount > 0 && <p className="text-[13px] text-[#172B50]/70">Kids already marked Absent stay Absent.</p>}
          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button type="button" onClick={() => setMarkAllOpen(false)} className="px-4 py-2.5 rounded-xl text-[13px] font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Cancel</button>
            <button type="button" onClick={handleMarkAll} className="px-5 py-2.5 rounded-xl text-[13px] font-extrabold bg-[#F4510B] text-white hover:brightness-110 cursor-pointer">Mark Present</button>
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
          title="Attendance Details"
          subtitle={`${detailsModalRow.student.name} · ${detailsModalRow.student.id}`}
          width="min(480px, calc(100vw - 32px))"
        >
          <Facts
            rows={[
              ...classFacts(detailsModalRow),
              ...(isSuperCoachViewOnly ? [] : [['Parent', detailsModalRow.parentInfo.name], ['Phone', detailsModalRow.parentInfo.phone]]),
              ['Attendance', <StatusBadge status={detailsModalRow.currentStatus} />],
              ['Marked By', detailsModalRow.savedRecord?.submittedByName],
              ['Marked On', detailsModalRow.savedRecord && formatReadableTimestamp(detailsModalRow.savedRecord.submittedAt)],
              ['Note', detailsModalRow.savedRecord?.adminNotes],
            ]}
          />
        </Modal>
      )}
    </div>
  );
}
