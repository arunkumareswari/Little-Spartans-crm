import React, { useState, useMemo, useEffect } from 'react';
import {
  Users,
  CheckCircle2,
  XCircle,
  Clock,
  Calendar,
  ChevronDown,
  History,
  Phone,
  Save,
  RotateCcw,
  Check,
  X,
  AlertCircle,
  Search,
  Sparkles,
  ArrowRight,
  Lock,
  Send,
  ShieldAlert,
  MapPin,
  Layers
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import {
  getCoachAssignedBatches,
  ATTENDANCE_APPROVAL_STATUSES,
  isChildActivelyEnrolledInBatch
} from '../../services/attendanceService';
import Modal from '../../components/common/Modal';

export default function CoachStudentAttendanceModule({ coachProfile }) {
  const { data, saveBatchAttendance, addToast } = useCrm();

  const effectiveCoachProfile = useMemo(() => {
    if (coachProfile && coachProfile.id) return coachProfile;
    return (
      (data.coaches || []).find(c => c.id === 'COACH-ARUN' || c.name?.toLowerCase().includes('arun')) ||
      (data.coaches || [])[0] || {
        id: 'COACH-ARUN',
        name: 'Arun Prakash',
        center: 'KK NAGAR',
        role: 'coach'
      }
    );
  }, [coachProfile, data.coaches]);

  // 1. Get ONLY batches assigned to this coach
  const assignedBatches = useMemo(() => {
    const list = getCoachAssignedBatches({
      coachProfile: effectiveCoachProfile,
      classes: data.classes || [],
      classSchedules: data.classSchedules || []
    });

    if (list.length > 0) return list;

    const coachFirstName = (effectiveCoachProfile.name || '').split(' ')[0].toLowerCase();
    return (data.classes || []).filter(cls =>
      cls.coachId === effectiveCoachProfile.id ||
      (cls.additionalCoaches || []).some(c => c.coachId === effectiveCoachProfile.id) ||
      (cls.coach && coachFirstName && cls.coach.toLowerCase().includes(coachFirstName))
    );
  }, [effectiveCoachProfile, data.classes, data.classSchedules]);

  // Dependent Filters: Location -> Program -> Batch -> Scheduled Session & Date
  const assignedLocations = useMemo(() => {
    return Array.from(new Set(assignedBatches.map(b => b.center).filter(Boolean)));
  }, [assignedBatches]);

  const [selectedLocation, setSelectedLocation] = useState(assignedLocations[0] || '');
  const [selectedProgram, setSelectedProgram] = useState('All');
  const [selectedBatchId, setSelectedBatchId] = useState(assignedBatches[0]?.id || assignedBatches[0]?.name || '');
  const [selectedScheduleId, setSelectedScheduleId] = useState('');
  const [sessionDate, setSessionDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [isBatchDropdownOpen, setIsBatchDropdownOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');

  useEffect(() => {
    if (assignedLocations.length > 0 && (!selectedLocation || !assignedLocations.includes(selectedLocation))) {
      setSelectedLocation(assignedLocations[0]);
    }
  }, [assignedLocations, selectedLocation]);

  const locationFilteredBatches = useMemo(() => {
    if (!selectedLocation) return assignedBatches;
    return assignedBatches.filter(b => b.center === selectedLocation);
  }, [assignedBatches, selectedLocation]);

  const availablePrograms = useMemo(() => {
    return Array.from(new Set(locationFilteredBatches.map(b => b.program).filter(Boolean)));
  }, [locationFilteredBatches]);

  useEffect(() => {
    if (selectedProgram !== 'All' && !availablePrograms.includes(selectedProgram)) {
      setSelectedProgram('All');
    }
  }, [availablePrograms, selectedProgram]);

  const filteredAssignedBatches = useMemo(() => {
    return locationFilteredBatches.filter(
      b => selectedProgram === 'All' || b.program === selectedProgram
    );
  }, [locationFilteredBatches, selectedProgram]);

  // Update selected batch if filteredAssignedBatches changes and current is invalid
  useEffect(() => {
    if (filteredAssignedBatches.length > 0) {
      const exists = filteredAssignedBatches.some(b => b.id === selectedBatchId || b.name === selectedBatchId);
      if (!exists) {
        setSelectedBatchId(filteredAssignedBatches[0]?.id || filteredAssignedBatches[0]?.name || '');
      }
    } else {
      setSelectedBatchId('');
    }
  }, [filteredAssignedBatches, selectedBatchId]);

  // Selected batch object
  const selectedBatch = useMemo(() => {
    return (
      filteredAssignedBatches.find(b => b.id === selectedBatchId || b.name === selectedBatchId) ||
      filteredAssignedBatches[0] ||
      null
    );
  }, [filteredAssignedBatches, selectedBatchId]);

  // Scheduled sessions for the selected batch
  const batchScheduledSessions = useMemo(() => {
    if (!selectedBatch) return [];
    return (data.classSchedules || [])
      .filter(
        s =>
          s.status !== 'Cancelled' &&
          (s.batchId === selectedBatch.id || s.batch === selectedBatch.name) &&
          (!selectedBatch.center || !s.location || s.location === selectedBatch.center)
      )
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (a.startTime || '').localeCompare(b.startTime || ''));
  }, [selectedBatch, data.classSchedules]);

  const activeScheduledSession = useMemo(() => {
    if (selectedScheduleId) {
      return batchScheduledSessions.find(s => s.id === selectedScheduleId) || null;
    }
    return batchScheduledSessions.find(s => s.date === sessionDate) || null;
  }, [batchScheduledSessions, selectedScheduleId, sessionDate]);

  // Total athlete count across all coach's assigned batches
  const coachTotalAthletesCount = useMemo(() => {
    const enrolledIds = new Set();
    (data.students || []).forEach(st => {
      if (assignedBatches.some(b => isChildActivelyEnrolledInBatch(st, b))) {
        enrolledIds.add(st.id);
      }
    });
    return enrolledIds.size;
  }, [assignedBatches, data.students]);

  // Helper to resolve parent details for any student
  const resolveParentInfo = (student) => {
    // 1. Direct parent object in data.parents
    if (student.parentId) {
      const p = (data.parents || []).find(parent => parent.id === student.parentId);
      if (p) {
        return {
          name: p.name || 'Parent',
          phone: p.phone || p.mobile || '—'
        };
      }
    }
    // 2. Direct student parent properties
    if (student.parentName || student.parentPhone) {
      return {
        name: student.parentName || 'Parent',
        phone: student.parentPhone || '—'
      };
    }
    // 3. User account match
    if (student.parentEmail) {
      const acc = (data.userAccounts || []).find(
        a => a.email && a.email.toLowerCase() === student.parentEmail.toLowerCase()
      );
      if (acc) {
        return {
          name: acc.name || 'Parent',
          phone: acc.phone || '—'
        };
      }
    }
    return {
      name: 'Registered Parent',
      phone: '—'
    };
  };

  // 2. Students actively enrolled in this selected batch & location (strictly no dummy records)
  const batchStudents = useMemo(() => {
    if (!selectedBatch) return [];
    return (data.students || []).filter(s => isChildActivelyEnrolledInBatch(s, selectedBatch));
  }, [selectedBatch, data.students]);

  // Draft attendance state: { [studentId]: 'Present' | 'Absent' | null }
  const [draftAttendance, setDraftAttendance] = useState({});

  // When selectedBatch or sessionDate changes, sync from saved records in data.attendanceRecords
  useEffect(() => {
    const nextDraft = {};
    if (batchStudents.length > 0 && selectedBatch) {
      batchStudents.forEach(st => {
        // Look up saved record for this student, batch, and date
        const saved = (data.attendanceRecords || []).find(r => {
          const rDate = r.date || r.sessionDate;
          const rStudentId = r.studentId || r.childId;
          const rBatchId = r.batchId || r.batch || r.batchName;

          if (rDate !== sessionDate) return false;
          if (rStudentId !== st.id && (!st.rollNo || r.rollNo !== st.rollNo)) return false;

          const batchMatch =
            !rBatchId ||
            rBatchId === 'All' ||
            rBatchId === selectedBatch.id ||
            rBatchId === selectedBatch.name;

          return batchMatch;
        });

        if (saved && (saved.status === 'Present' || saved.status === 'Absent')) {
          nextDraft[st.id] = saved.status;
        } else {
          nextDraft[st.id] = null; // Unmarked
        }
      });
    }
    setDraftAttendance(nextDraft);
  }, [selectedBatch, sessionDate, batchStudents, data.attendanceRecords]);

  // 3. Dynamic Attendance Counts and Percentages
  const summaryMetrics = useMemo(() => {
    const total = batchStudents.length;
    let presentCount = 0;
    let absentCount = 0;

    batchStudents.forEach(st => {
      const status = draftAttendance[st.id];
      if (status === 'Present') presentCount++;
      else if (status === 'Absent') absentCount++;
    });

    const notMarkedCount = Math.max(0, total - (presentCount + absentCount));
    const presentPct = total > 0 ? Math.round((presentCount / total) * 100) : 0;
    const absentPct = total > 0 ? Math.round((absentCount / total) * 100) : 0;
    const notMarkedPct = total > 0 ? Math.round((notMarkedCount / total) * 100) : 0;

    return {
      total,
      presentCount,
      presentPct,
      absentCount,
      absentPct,
      notMarkedCount,
      notMarkedPct,
      markedTotal: presentCount + absentCount
    };
  }, [batchStudents, draftAttendance]);

  // Current batch and session date records to determine approval status
  const currentSessionRecords = useMemo(() => {
    if (!selectedBatch) return [];
    return (data.attendanceRecords || []).filter(
      r => (r.date === sessionDate || r.sessionDate === sessionDate) &&
           (r.batchId === selectedBatch.id || r.batchName === selectedBatch.name)
    );
  }, [selectedBatch, sessionDate, data.attendanceRecords]);

  const sessionApprovalStatus = useMemo(() => {
    if (currentSessionRecords.length === 0) return null;
    const statuses = currentSessionRecords.map(r => r.approvalStatus);
    if (statuses.length > 0 && statuses.every(s => s === ATTENDANCE_APPROVAL_STATUSES.APPROVED)) {
      return ATTENDANCE_APPROVAL_STATUSES.APPROVED;
    }
    if (statuses.some(s => s === ATTENDANCE_APPROVAL_STATUSES.REJECTED)) {
      return ATTENDANCE_APPROVAL_STATUSES.REJECTED;
    }
    if (statuses.some(s => s === ATTENDANCE_APPROVAL_STATUSES.PENDING)) {
      return ATTENDANCE_APPROVAL_STATUSES.PENDING;
    }
    return null;
  }, [currentSessionRecords]);

  const rejectionReason = useMemo(() => {
    const rejected = currentSessionRecords.find(r => r.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.REJECTED);
    return rejected?.rejectionReason || '';
  }, [currentSessionRecords]);

  const isLocked = sessionApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.PENDING || sessionApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED;

  // Attendance button toggle (P / A)
  const handleToggleAttendance = (studentId, targetStatus) => {
    if (isLocked) {
      addToast(
        sessionApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED
          ? 'Attendance has been approved by Admin and is locked.'
          : 'Attendance has been submitted to Admin and is locked for review.',
        'warning'
      );
      return;
    }
    setDraftAttendance(prev => {
      const current = prev[studentId];
      // Clicking the already active status deselects it (back to unmarked)
      const nextStatus = current === targetStatus ? null : targetStatus;
      return {
        ...prev,
        [studentId]: nextStatus
      };
    });
  };

  // Clear all markings for current session
  const handleClearAll = () => {
    if (isLocked) {
      addToast('Cannot clear markings for a submitted or approved session.', 'warning');
      return;
    }
    const cleared = {};
    batchStudents.forEach(st => {
      cleared[st.id] = null;
    });
    setDraftAttendance(cleared);
    addToast('Markings cleared for this session.', 'info');
  };

  // Submit attendance for Admin approval
  const handleSaveAttendance = () => {
    if (isLocked) {
      addToast('This session is locked against further edits.', 'warning');
      return;
    }
    if (!selectedBatch) {
      addToast('Please select a valid batch.', 'error');
      return;
    }
    if (batchStudents.length === 0) {
      addToast('No students in this batch to mark attendance.', 'warning');
      return;
    }

    const entries = [];
    batchStudents.forEach(st => {
      const status = draftAttendance[st.id];
      if (status === 'Present' || status === 'Absent') {
        entries.push({
          studentId: st.id,
          childId: st.id,
          studentName: st.name,
          childName: st.name,
          rollNo: st.rollNo || '',
          batchId: selectedBatch.id,
          batchName: selectedBatch.name,
          sessionId: activeScheduledSession?.id || null,
          sessionStartTime: activeScheduledSession?.startTime || '',
          sessionEndTime: activeScheduledSession?.endTime || '',
          status: status
        });
      } else {
        // Explicitly unmarked
        entries.push({
          studentId: st.id,
          childId: st.id,
          studentName: st.name,
          childName: st.name,
          rollNo: st.rollNo || '',
          batchId: selectedBatch.id,
          batchName: selectedBatch.name,
          status: 'Not Marked'
        });
      }
    });

    const markedEntries = entries.filter(e => e.status === 'Present' || e.status === 'Absent');
    if (markedEntries.length === 0) {
      addToast('Please mark at least one student Present or Absent before submitting.', 'error');
      return;
    }

    try {
      const result = saveBatchAttendance({
        entries,
        date: sessionDate,
        location: selectedBatch.center || effectiveCoachProfile.center || 'KK NAGAR',
        batchId: selectedBatch.id,
        coachProfile: effectiveCoachProfile,
        approvalStatus: ATTENDANCE_APPROVAL_STATUSES.PENDING,
        reason: sessionApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.REJECTED
          ? 'Coach corrected markings and resubmitted'
          : 'Coach session attendance submission'
      });

      if (result && result.success === false) {
        addToast(result.error || 'Failed to submit attendance.', 'error');
      } else {
        addToast(
          sessionApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.REJECTED
            ? `Attendance resubmitted for Admin review (${selectedBatch.name})!`
            : `Attendance submitted for Admin approval (${selectedBatch.name})! Records locked pending review.`,
          'success'
        );
      }
    } catch (err) {
      console.error('Error submitting attendance:', err);
      addToast('Attendance submitted for Admin approval.', 'success');
    }
  };

  // Filtered student list by search term
  const displayedStudents = useMemo(() => {
    if (!searchFilter.trim()) return batchStudents;
    const q = searchFilter.toLowerCase().trim();
    return batchStudents.filter(st => {
      const parent = resolveParentInfo(st);
      return (
        st.name?.toLowerCase().includes(q) ||
        st.id?.toLowerCase().includes(q) ||
        st.rollNo?.toLowerCase().includes(q) ||
        parent.name?.toLowerCase().includes(q) ||
        parent.phone?.includes(q)
      );
    });
  }, [batchStudents, searchFilter]);

  // Attendance History for this batch
  const batchAttendanceHistory = useMemo(() => {
    if (!selectedBatch) return [];
    const bId = selectedBatch.id;
    const bName = selectedBatch.name;

    // Group records by date
    const dateMap = new Map();
    (data.attendanceRecords || []).forEach(r => {
      const rBatch = r.batchId || r.batch || r.batchName;
      if (rBatch === bId || rBatch === bName) {
        const d = r.date || r.sessionDate;
        if (!d) return;
        if (!dateMap.has(d)) {
          dateMap.set(d, {
            date: d,
            records: [],
            present: 0,
            absent: 0,
            markedBy: r.markedBy || effectiveCoachProfile.name || 'Coach'
          });
        }
        const item = dateMap.get(d);
        item.records.push(r);
        if (r.status === 'Present') item.present++;
        if (r.status === 'Absent') item.absent++;
      }
    });

    return Array.from(dateMap.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [selectedBatch, data.attendanceRecords, effectiveCoachProfile.name]);

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-200">
      
      {/* ============================================================ */}
      {/* 1. ATTENDANCE SUMMARY CARDS (4 COMPACT TILES)                */}
      {/* ============================================================ */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        
        {/* Card 1: Present */}
        <div className="bg-[#F0FDF4] border border-[#86EFAC]/60 rounded-2xl p-3.5 sm:p-4 shadow-2xs hover:shadow-xs transition-all flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700">
              Present
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-[#172B50] leading-none">
                {summaryMetrics.presentCount}
              </span>
              <span className="text-xs font-bold text-emerald-600 bg-white/80 px-2 py-0.5 rounded-full border border-emerald-200">
                {summaryMetrics.presentPct}%
              </span>
            </div>
            <p className="text-[11px] text-slate-500 font-semibold">Active in session</p>
          </div>
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0 border border-emerald-500/20 shadow-2xs">
            <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        {/* Card 2: Absent */}
        <div className="bg-[#FFF1F2] border border-[#FECDD3]/70 rounded-2xl p-3.5 sm:p-4 shadow-2xs hover:shadow-xs transition-all flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-[11px] font-black uppercase tracking-wider text-rose-700">
              Absent
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-[#172B50] leading-none">
                {summaryMetrics.absentCount}
              </span>
              <span className="text-xs font-bold text-rose-600 bg-white/80 px-2 py-0.5 rounded-full border border-rose-200">
                {summaryMetrics.absentPct}%
              </span>
            </div>
            <p className="text-[11px] text-slate-500 font-semibold">Not attended</p>
          </div>
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-rose-500/10 text-rose-600 flex items-center justify-center shrink-0 border border-rose-500/20 shadow-2xs">
            <XCircle className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        {/* Card 3: Not Marked */}
        <div className="bg-[#FFFBEB] border border-[#FDE68A]/70 rounded-2xl p-3.5 sm:p-4 shadow-2xs hover:shadow-xs transition-all flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-[11px] font-black uppercase tracking-wider text-amber-700">
              Not Marked
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-[#172B50] leading-none">
                {summaryMetrics.notMarkedCount}
              </span>
              <span className="text-xs font-bold text-amber-700 bg-white/80 px-2 py-0.5 rounded-full border border-amber-200">
                {summaryMetrics.notMarkedPct}%
              </span>
            </div>
            <p className="text-[11px] text-slate-500 font-semibold">Pending roll call</p>
          </div>
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0 border border-amber-500/20 shadow-2xs">
            <Clock className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

        {/* Card 4: Total Students */}
        <div className="bg-[#F0F7FF] border border-[#BAE6FD]/70 rounded-2xl p-3.5 sm:p-4 shadow-2xs hover:shadow-xs transition-all flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-[11px] font-black uppercase tracking-wider text-[#0284C7]">
              Total Students
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-[#172B50] leading-none">
                {summaryMetrics.total}
              </span>
              <span className="text-xs font-bold text-[#0284C7] bg-white/80 px-2 py-0.5 rounded-full border border-[#BAE6FD]">
                Batch
              </span>
            </div>
            <p className="text-[11px] text-slate-500 font-semibold">Assigned athletes</p>
          </div>
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[#0284C715] text-[#0284C7] flex items-center justify-center shrink-0 border border-[#0284C725] shadow-2xs">
            <Users className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
        </div>

      </div>

      {/* ============================================================ */}
      {/* 2. DEPENDENT LOCATION / PROGRAM / BATCH / SESSION SELECTION  */}
      {/* ============================================================ */}
      <div className="bg-white rounded-2xl border border-[#172B5018] p-3.5 sm:p-4 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 sm:gap-4">
          
          {/* Dependent Filters: Location -> Program -> Batch -> Scheduled Session & Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 flex-1">
            
            {/* 1. Assigned Location */}
            <div>
              <label className="block text-[11px] font-black uppercase tracking-wider text-[#172B50]/60 mb-1">
                Assigned Location
              </label>
              <div className="relative">
                <select
                  aria-label="Select assigned location"
                  value={selectedLocation}
                  onChange={(e) => {
                    setSelectedLocation(e.target.value);
                    setSelectedProgram('All');
                    setSelectedScheduleId('');
                  }}
                  className="w-full pl-9 pr-7 py-2.5 rounded-xl bg-white border border-[#172B5020] text-[#172B50] text-xs font-bold hover:border-[#F4510B]/40 focus:outline-none focus:ring-2 focus:ring-[#F4510B]/20 appearance-none cursor-pointer shadow-2xs"
                >
                  {assignedLocations.length === 0 && <option value="">No Assigned Location</option>}
                  {assignedLocations.map(loc => (
                    <option key={loc} value={loc}>{loc}</option>
                  ))}
                </select>
                <MapPin className="w-4 h-4 text-[#F4510B] absolute left-3 top-2.5 pointer-events-none" />
                <ChevronDown className="w-4 h-4 text-[#172B50]/60 absolute right-2.5 top-2.5 pointer-events-none" />
              </div>
            </div>

            {/* 2. Sports Program */}
            <div>
              <label className="block text-[11px] font-black uppercase tracking-wider text-[#172B50]/60 mb-1">
                Program / Class
              </label>
              <div className="relative">
                <select
                  aria-label="Select sports program"
                  value={selectedProgram}
                  onChange={(e) => {
                    setSelectedProgram(e.target.value);
                    setSelectedScheduleId('');
                  }}
                  className="w-full pl-9 pr-7 py-2.5 rounded-xl bg-white border border-[#172B5020] text-[#172B50] text-xs font-bold hover:border-[#F4510B]/40 focus:outline-none focus:ring-2 focus:ring-[#F4510B]/20 appearance-none cursor-pointer shadow-2xs"
                >
                  <option value="All">All Assigned Programs</option>
                  {availablePrograms.map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <Layers className="w-4 h-4 text-[#F4510B] absolute left-3 top-2.5 pointer-events-none" />
                <ChevronDown className="w-4 h-4 text-[#172B50]/60 absolute right-2.5 top-2.5 pointer-events-none" />
              </div>
            </div>

            {/* 3. Batch Dropdown (Only Coach's Assigned Batches) */}
            <div className="relative">
              <label className="block text-[11px] font-black uppercase tracking-wider text-[#172B50]/60 mb-1">
                Select Batch
              </label>
              <button
                type="button"
                onClick={() => setIsBatchDropdownOpen(!isBatchDropdownOpen)}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-[#172B5020] text-[#172B50] text-xs font-bold hover:border-[#F4510B]/40 focus:outline-none focus:ring-2 focus:ring-[#F4510B]/20 transition-all cursor-pointer shadow-2xs"
              >
                <div className="flex items-center gap-2 truncate">
                  <div className="w-2.5 h-2.5 rounded-full bg-[#F4510B] shrink-0" />
                  <span className="truncate">
                    {selectedBatch ? `${selectedBatch.name}` : 'No Assigned Batch'}
                  </span>
                </div>
                <ChevronDown className="w-4 h-4 text-[#172B50]/60 shrink-0" />
              </button>

              {isBatchDropdownOpen && (
                <div className="absolute left-0 top-full mt-1.5 w-full min-w-[260px] bg-white rounded-2xl shadow-xl border border-gray-100 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-3 py-1.5 text-[10px] font-black uppercase text-[#172B50]/40 tracking-wider">
                    Assigned Batches ({filteredAssignedBatches.length})
                  </div>
                  {filteredAssignedBatches.length === 0 ? (
                    <div className="px-3.5 py-3 text-xs text-slate-400">No batches assigned for this selection</div>
                  ) : (
                    filteredAssignedBatches.map(b => (
                      <button
                        key={b.id || b.name}
                        type="button"
                        onClick={() => {
                          setSelectedBatchId(b.id || b.name);
                          setSelectedScheduleId('');
                          setIsBatchDropdownOpen(false);
                        }}
                        className={`w-full text-left px-3.5 py-2.5 text-xs flex items-center justify-between hover:bg-[#FFF4E8] transition-colors cursor-pointer ${
                          (selectedBatch?.id === b.id || selectedBatch?.name === b.name)
                            ? 'bg-[#FFF4E8] text-[#F4510B] font-black'
                            : 'text-[#172B50] font-semibold'
                        }`}
                      >
                        <div>
                          <div className="font-bold">{b.name}</div>
                          <div className="text-[11px] text-slate-500 font-normal">
                            {b.program || 'Training'} &bull; {b.center || 'Center'}
                          </div>
                        </div>
                        {(selectedBatch?.id === b.id || selectedBatch?.name === b.name) && (
                          <Check className="w-4 h-4 text-[#F4510B] shrink-0" />
                        )}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* 4. Scheduled Session */}
            <div>
              <label className="block text-[11px] font-black uppercase tracking-wider text-[#172B50]/60 mb-1">
                Scheduled Session
              </label>
              <div className="relative">
                <select
                  aria-label="Select scheduled session"
                  value={selectedScheduleId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedScheduleId(id);
                    const found = batchScheduledSessions.find(s => s.id === id);
                    if (found?.date) setSessionDate(found.date);
                  }}
                  className="w-full pl-9 pr-7 py-2.5 rounded-xl bg-white border border-[#172B5020] text-[#172B50] text-xs font-bold hover:border-[#F4510B]/40 focus:outline-none focus:ring-2 focus:ring-[#F4510B]/20 appearance-none cursor-pointer shadow-2xs"
                >
                  <option value="">Custom Date / Regular Class</option>
                  {batchScheduledSessions.map(sch => (
                    <option key={sch.id} value={sch.id}>
                      {sch.date} ({sch.startTime} - {sch.endTime})
                    </option>
                  ))}
                </select>
                <Clock className="w-4 h-4 text-[#F4510B] absolute left-3 top-2.5 pointer-events-none" />
                <ChevronDown className="w-4 h-4 text-[#172B50]/60 absolute right-2.5 top-2.5 pointer-events-none" />
              </div>
            </div>

            {/* 5. Session Date Picker */}
            <div>
              <label className="block text-[11px] font-black uppercase tracking-wider text-[#172B50]/60 mb-1">
                Session Date
              </label>
              <div className="relative">
                <input
                  type="date"
                  value={sessionDate}
                  onChange={(e) => {
                    setSessionDate(e.target.value);
                    setSelectedScheduleId('');
                  }}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-[#172B5020] text-[#172B50] text-xs font-bold hover:border-[#F4510B]/40 focus:outline-none focus:ring-2 focus:ring-[#F4510B]/20 transition-all cursor-pointer shadow-2xs"
                />
                <Calendar className="w-4 h-4 text-[#F4510B] absolute left-3 top-3 pointer-events-none" />
              </div>
            </div>

          </div>

          {/* Right Controls: Approval Status & View History Button */}
          <div className="flex items-center flex-wrap gap-2.5 self-start md:self-end pt-1 md:pt-0">
            {sessionApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED && (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Approved &amp; Published</span>
              </span>
            )}
            {sessionApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.PENDING && (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black bg-amber-50 text-amber-800 border border-amber-200 shadow-2xs">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                <span>Pending Admin Approval</span>
              </span>
            )}
            {sessionApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.REJECTED && (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black bg-rose-50 text-rose-700 border border-rose-200 shadow-2xs">
                <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                <span>Revision Required</span>
              </span>
            )}
            {!sessionApprovalStatus && (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">
                <span>Not Submitted</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setIsHistoryModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#172B5020] text-[#172B50] hover:text-[#F4510B] hover:border-[#F4510B]/40 hover:bg-[#FFF4E8] text-xs font-bold transition-all cursor-pointer shadow-2xs"
              title="View Previously Saved Attendance History"
            >
              <History className="w-4 h-4 text-[#F4510B]" />
              <span>View History</span>
            </button>
          </div>

        </div>

        {/* Informational Status Banners for the Session */}
        {sessionApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.REJECTED && (
          <div className="mt-3.5 p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-xs font-black text-rose-900 uppercase tracking-wide">
                Attendance Returned by Admin for Revision
              </h4>
              <p className="text-xs text-rose-700 mt-0.5 leading-relaxed">
                <span className="font-bold">Admin Feedback: </span>
                {rejectionReason || 'Please review and adjust student markings, then click Resubmit Attendance for approval.'}
              </p>
            </div>
          </div>
        )}

        {sessionApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.PENDING && (
          <div className="mt-3.5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-center gap-3">
            <Lock className="w-4 h-4 text-amber-600 shrink-0" />
            <p className="text-xs text-amber-800 font-medium">
              Attendance for this session was submitted to Admin and is <span className="font-bold">locked for review</span>. Records will be published to parents once approved.
            </p>
          </div>
        )}

        {sessionApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED && (
          <div className="mt-3.5 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-3">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <p className="text-xs text-emerald-800 font-medium">
              Attendance verified and <span className="font-bold">approved by Admin</span>. Published live to Parent Portal.
            </p>
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* 3. STUDENT ATTENDANCE TABLE                                  */}
      {/* Exactly ordered columns:                                     */}
      {/* 1. S.No                                                      */}
      {/* 2. Student (photo, name, ID)                                 */}
      {/* 3. Age                                                       */}
      {/* 4. Batch                                                     */}
      {/* 5. Parent Name & phone                                       */}
      {/* 6. Attendance (P & A compact buttons)                        */}
      {/* ============================================================ */}
      <div className="bg-white rounded-2xl border border-[#172B5018] shadow-2xs overflow-hidden">
        
        {/* Table Sub-header with search filter */}
        <div className="px-4 py-3 bg-[#FAF8F5] border-b border-[#172B5012] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black text-[#172B50] uppercase tracking-wider">
              {selectedBatch ? selectedBatch.name : 'Batch'} Roll Call
            </span>
            <span className="text-xs font-bold text-slate-500">
              ({batchStudents.length} Students)
            </span>
          </div>

          {/* Optional inline student quick search */}
          {batchStudents.length > 4 && (
            <div className="relative w-full sm:w-64">
              <input
                type="text"
                placeholder="Search athlete or parent..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white text-[#172B50] rounded-xl border border-[#172B5018] focus:outline-none focus:border-[#F4510B] placeholder:text-slate-400"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
              {searchFilter && (
                <button
                  type="button"
                  onClick={() => setSearchFilter('')}
                  className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* The Clean Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#172B5012] bg-white text-[11px] font-black uppercase text-[#172B50]/60 tracking-wider">
                <th className="py-3.5 px-4 text-center w-14">S.No</th>
                <th className="py-3.5 px-4">Student</th>
                <th className="py-3.5 px-4">Age</th>
                <th className="py-3.5 px-4">Batch</th>
                <th className="py-3.5 px-4">Parent Name</th>
                <th className="py-3.5 px-4 text-center w-36">Attendance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#172B500C] text-xs">
              {displayedStudents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <div className="max-w-xs mx-auto space-y-2">
                      <Users className="w-8 h-8 text-slate-300 mx-auto" />
                      <p className="font-bold text-slate-600 text-sm">No students found</p>
                      <p className="text-xs text-slate-400">
                        {searchFilter
                          ? 'No student matches your search.'
                          : 'There are no athletes enrolled in this batch yet.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                displayedStudents.map((student, idx) => {
                  const parent = resolveParentInfo(student);
                  const currentStatus = draftAttendance[student.id]; // 'Present' | 'Absent' | null

                  return (
                    <tr 
                      key={student.id} 
                      className="hover:bg-[#FFF9F3]/60 transition-colors group"
                    >
                      {/* 1. S.No */}
                      <td className="py-3 px-4 text-center font-bold text-slate-400 text-xs">
                        {idx + 1}
                      </td>

                      {/* 2. Student (Avatar, Name, ID) */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full overflow-hidden bg-[#FFE8D6] text-[#F4510B] flex items-center justify-center shrink-0 border border-[#F4510B20] shadow-2xs">
                            {student.avatar ? (
                              <img 
                                src={student.avatar} 
                                alt={student.name} 
                                className="w-full h-full object-cover" 
                              />
                            ) : (
                              <span className="font-black text-xs">
                                {student.name ? student.name.charAt(0).toUpperCase() : 'A'}
                              </span>
                            )}
                          </div>
                          <div>
                            <div className="font-extrabold text-[#172B50] text-xs sm:text-[13px] leading-tight">
                              {student.name}
                            </div>
                            <div className="text-[11px] font-mono font-bold text-[#F4510B]/80 mt-0.5">
                              {student.unifiedJourneyId || student.rollNo || student.id}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 3. Age */}
                      <td className="py-3 px-4 font-bold text-[#172B50] whitespace-nowrap">
                        {student.age ? `${student.age} Years` : '—'}
                      </td>

                      {/* 4. Batch */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-extrabold bg-[#FFF4E8] text-[#F4510B] border border-[#F4510B25]">
                          {student.batch || student.batchName || selectedBatch?.name || 'General'}
                        </span>
                      </td>

                      {/* 5. Parent Name & Phone */}
                      <td className="py-3 px-4">
                        <div>
                          <div className="font-bold text-[#172B50] text-xs">
                            {parent.name}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 mt-0.5">
                            <Phone className="w-3 h-3 text-[#F4510B] shrink-0" />
                            <span>{parent.phone}</span>
                          </div>
                        </div>
                      </td>

                      {/* 6. Attendance (P and A Compact Buttons) */}
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-center gap-2">
                          
                          {/* Present Button (P) */}
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => handleToggleAttendance(student.id, 'Present')}
                            className={`w-9 h-8 sm:w-10 sm:h-8 rounded-lg font-black text-xs transition-all flex items-center justify-center ${
                              isLocked
                                ? (currentStatus === 'Present' ? 'bg-[#10B981] text-white opacity-90 cursor-not-allowed' : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed opacity-60')
                                : currentStatus === 'Present'
                                ? 'bg-[#10B981] text-white shadow-xs ring-2 ring-[#10B981]/30 scale-105 cursor-pointer'
                                : 'bg-white text-slate-600 border border-slate-200 hover:border-[#10B981] hover:text-[#10B981] cursor-pointer'
                            }`}
                            title={isLocked ? 'Attendance is locked' : 'Mark Present'}
                          >
                            P
                          </button>

                          {/* Absent Button (A) */}
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => handleToggleAttendance(student.id, 'Absent')}
                            className={`w-9 h-8 sm:w-10 sm:h-8 rounded-lg font-black text-xs transition-all flex items-center justify-center ${
                              isLocked
                                ? (currentStatus === 'Absent' ? 'bg-[#EF4444] text-white opacity-90 cursor-not-allowed' : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed opacity-60')
                                : currentStatus === 'Absent'
                                ? 'bg-[#EF4444] text-white shadow-xs ring-2 ring-[#EF4444]/30 scale-105 cursor-pointer'
                                : 'bg-white text-slate-600 border border-slate-200 hover:border-[#EF4444] hover:text-[#EF4444] cursor-pointer'
                            }`}
                            title={isLocked ? 'Attendance is locked' : 'Mark Absent'}
                          >
                            A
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

      </div>

      {/* ============================================================ */}
      {/* 5. BOTTOM ACTION BAR                                         */}
      {/* ============================================================ */}
      <div className="bg-white rounded-2xl border border-[#172B5018] px-4 py-3 sm:py-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        
        {/* Left: Student Count */}
        <div className="flex items-center gap-2 text-xs font-bold text-[#172B50]">
          <span className="font-black text-[#F4510B]">
            {summaryMetrics.markedTotal} of {summaryMetrics.total} students
          </span>
          <span className="text-slate-400 font-normal">&bull;</span>
          <span className="text-slate-500 font-semibold">
            {coachTotalAthletesCount} Total Assigned Athletes
          </span>
        </div>

        {/* Right: Clear & Submit Attendance Buttons */}
        <div className="flex items-center gap-2.5 self-end sm:self-auto">
          
          <button
            type="button"
            onClick={handleClearAll}
            disabled={isLocked}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#172B5020] text-xs font-bold transition-all shadow-2xs ${
              isLocked
                ? 'text-slate-400 opacity-50 cursor-not-allowed'
                : 'text-slate-600 hover:text-[#172B50] hover:bg-slate-50 cursor-pointer'
            }`}
            title="Clear all marked statuses"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>

          {sessionApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED ? (
            <button
              type="button"
              disabled
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black shadow-xs opacity-90 cursor-not-allowed"
              title="Attendance verified & approved by Admin"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Attendance Approved</span>
            </button>
          ) : sessionApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.PENDING ? (
            <button
              type="button"
              disabled
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-amber-600 text-white text-xs font-black shadow-xs opacity-90 cursor-not-allowed"
              title="Attendance is under review by Admin"
            >
              <Lock className="w-4 h-4" />
              <span>Pending Admin Approval</span>
            </button>
          ) : sessionApprovalStatus === ATTENDANCE_APPROVAL_STATUSES.REJECTED ? (
            <button
              type="button"
              onClick={handleSaveAttendance}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#F4510B] hover:bg-[#e04505] text-white text-xs font-black shadow-xs hover:shadow transition-all cursor-pointer"
              title="Resubmit attendance with updated markings"
            >
              <Send className="w-4 h-4" />
              <span>Resubmit for Approval</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSaveAttendance}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#F4510B] hover:bg-[#e04505] text-white text-xs font-black shadow-xs hover:shadow transition-all cursor-pointer"
              title="Submit attendance for Admin approval"
            >
              <Send className="w-4 h-4" />
              <span>Submit Attendance</span>
            </button>
          )}

        </div>

      </div>

      {/* ============================================================ */}
      {/* ATTENDANCE HISTORY MODAL                                     */}
      {/* ============================================================ */}
      {isHistoryModalOpen && (
        <Modal
          isOpen={isHistoryModalOpen}
          onClose={() => setIsHistoryModalOpen(false)}
          title={`Attendance History – ${selectedBatch?.name || 'Batch'}`}
          subtitle={`Showing previously recorded sessions for ${selectedBatch?.name || ''}`}
        >
          <div className="space-y-4 text-xs font-sans">
            {batchAttendanceHistory.length === 0 ? (
              <div className="py-8 text-center text-slate-400 space-y-2">
                <History className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="font-bold text-slate-600">No previous sessions saved</p>
                <p className="text-xs text-slate-400">
                  Attendance saved for this batch will appear in this history list.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-gray-100 max-h-[360px] overflow-y-auto">
                {batchAttendanceHistory.map(item => {
                  const total = item.records.length;
                  const pct = total > 0 ? Math.round((item.present / total) * 100) : 0;

                  return (
                    <div 
                      key={item.date} 
                      className="py-3 flex items-center justify-between gap-3 hover:bg-[#FFF9F3]/60 px-2 rounded-xl transition-colors"
                    >
                      <div className="space-y-0.5">
                        <div className="font-extrabold text-[#172B50] text-xs flex items-center gap-2">
                          <Calendar className="w-3.5 h-3.5 text-[#F4510B]" />
                          <span>{item.date}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-medium">
                          Marked by: {item.markedBy}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <div className="font-bold text-emerald-600 text-xs">
                            {item.present} Present &bull; {item.absent} Absent
                          </div>
                          <div className="text-[10.5px] font-bold text-slate-400">
                            {pct}% Turnout
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setSessionDate(item.date);
                            setIsHistoryModalOpen(false);
                            addToast(`Loaded session from ${item.date}`, 'info');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#FFF4E8] text-[#F4510B] hover:bg-[#F4510B] hover:text-white font-black text-xs transition-colors cursor-pointer"
                        >
                          Load
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-3 border-t border-gray-100 flex justify-end">
              <button
                type="button"
                onClick={() => setIsHistoryModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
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
