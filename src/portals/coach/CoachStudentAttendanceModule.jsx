import React, { useState, useMemo, useEffect } from 'react';
import {
  Users,
  CheckCircle2,
  Clock,
  Calendar,
  ChevronDown,
  History,
  Phone,
  Save,
  RotateCcw,
  Check,
  X,
  Search,
  Sparkles,
  ArrowRight,
  Send,
  MapPin,
  Layers
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import Modal from '../../components/common/Modal';
import { useCoachPortalApi } from '../../features/coach/useCoachPortalApi';
import { batchesOnDay } from '../../features/attendance/dayRegister';
import { addDaysIso } from '../../features/scheduling/sessionAdapter';
import { useCoachAttendanceApi } from '../../features/coach/useCoachAttendanceApi';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listAllDemos, markDemo } from '../../services/demos';
import { DateInput } from '../../components/common/DateTimeInputs';
import AppSelect from '../../components/common/AppSelect';

// A demo's outcome on the server, as the register shows it.
const DEMO_OUTCOME_TO_MARK = { ATTENDED: 'Present', NO_SHOW: 'Absent' };

export default function CoachStudentAttendanceModule({ coachProfile }) {
  const { addToast } = useCrm();
  // The coach's own batches, sessions and kids come from the API.
  const portal = useCoachPortalApi();
  const effectiveCoachProfile = coachProfile && coachProfile.id ? coachProfile : portal.coachProfile;
  const assignedBatches = portal.myClasses;
  const data = { classSchedules: portal.mySchedules, students: portal.myStudents, parents: [], userAccounts: [] };

  // Dependent Filters: Location -> Program -> Batch -> Scheduled Session & Date
  const assignedLocations = useMemo(() => {
    return Array.from(new Set(assignedBatches.map(b => b.center).filter(Boolean)));
  }, [assignedBatches]);

  const [selectedLocation, setSelectedLocation] = useState(assignedLocations[0] || '');
  const [selectedProgram, setSelectedProgram] = useState('All');
  const [selectedBatchId, setSelectedBatchId] = useState(assignedBatches[0]?.id || assignedBatches[0]?.name || '');
  const [selectedScheduleId, setSelectedScheduleId] = useState('');
  const [sessionDate, setSessionDate] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [isBatchDropdownOpen, setIsBatchDropdownOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  // Three screens: the day's classes and demos (overview), one class's present and absent kids (details), the register (mark).
  const [screenMode, setScreenMode] = useState('overview');
  const [detailTab, setDetailTab] = useState('Present');
  const [kidsTab, setKidsTab] = useState('classes');
  const [selectedDemo, setSelectedDemo] = useState(null);
  const [selectedDemoAttendance, setSelectedDemoAttendance] = useState('Present');
  const [batchSearchTerm, setBatchSearchTerm] = useState('');

  // GET /demos gives a coach only the demos of their classes and the ones the Admin gave them (D-10, D-11); booked ones and the ones already marked.
  const qc = useQueryClient();
  const demosQuery = useQuery({ queryKey: ['coach-portal', 'demos'], queryFn: listAllDemos });
  const markDemoMutation = useMutation({
    mutationFn: ({ id, outcome }) => markDemo(id, { outcome }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coach-portal', 'demos'] }),
  });
  const myDemos = useMemo(
    () =>
      (demosQuery.data || [])
        .filter((d) => d.status === 'BOOKED' || d.status === 'ATTENDED' || d.status === 'NO_SHOW')
        .map((d) => ({
          ...d,
          date: d.demoDate,
          time: d.startTime && d.endTime ? `${d.startTime} - ${d.endTime}` : d.startTime || '',
          location: d.centerName,
          program: d.programName,
          attendanceStatus: DEMO_OUTCOME_TO_MARK[d.status] || null,
        })),
    [demosQuery.data],
  );
  const saveDemoAttendance = async () => {
    if (!selectedDemo) return;
    if (selectedDemo.attendanceStatus === selectedDemoAttendance) {
      addToast(`Attendance for ${selectedDemo.childName} is already saved as ${selectedDemoAttendance}.`, 'info');
      return;
    }
    try {
      await markDemoMutation.mutateAsync({ id: selectedDemo.id, outcome: selectedDemoAttendance === 'Present' ? 'ATTENDED' : 'NO_SHOW' });
      addToast(`Demo attendance for ${selectedDemo.childName} saved as ${selectedDemoAttendance}.`, 'success');
      setSelectedDemo(null);
    } catch (error) {
      addToast(error.message, 'error');
    }
  };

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

  // The roster of that session and the coach's own marks.
  const attendanceApi = useCoachAttendanceApi(activeScheduledSession?.id);

  // Total athlete count across all coach's assigned batches
  const coachTotalAthletesCount = portal.myStudents.length;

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
      name: '—',
      phone: '—'
    };
  };

  // 2. Students actively enrolled in this selected batch & location (with demo fallback when API has no roster)
  const batchStudents = useMemo(() => {
    if (attendanceApi.students && attendanceApi.students.length > 0) return attendanceApi.students;
    if (selectedBatch && (portal.myStudents || []).length > 0) {
      const matched = portal.myStudents.filter(
        (s) =>
          s.batchIds?.includes(selectedBatch.id) ||
          s.enrolledClasses?.includes(selectedBatch.name) ||
          s.enrolledClasses?.includes(selectedBatch.batch)
      );
      return matched.length > 0 ? matched : portal.myStudents;
    }
    return [];
  }, [attendanceApi.students, selectedBatch, portal.myStudents]);

  // Draft attendance state: { [studentId]: 'Present' | 'Absent' | null }
  const [draftAttendance, setDraftAttendance] = useState({});

  // When selectedBatch or sessionDate changes, sync from saved records in data.attendanceRecords
  useEffect(() => {
    const nextDraft = {};
    if (batchStudents.length > 0 && selectedBatch) {
      batchStudents.forEach(st => {
        // Look up saved record for this student, batch, and date
        const saved = (attendanceApi.records || []).find(r => {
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
  }, [selectedBatch, sessionDate, batchStudents, attendanceApi.records]);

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

  // The marks already saved for this batch and date
  const currentSessionRecords = useMemo(() => {
    if (!selectedBatch) return [];
    return (attendanceApi.records || []).filter(
      r => (r.date === sessionDate || r.sessionDate === sessionDate) &&
           (r.batchId === selectedBatch.id || r.batchName === selectedBatch.name)
    );
  }, [selectedBatch, sessionDate, attendanceApi.records]);

  const savedMarks = useMemo(() => new Map(currentSessionRecords.map(r => [r.studentId, r.status])), [currentSessionRecords]);
  const isSaved = savedMarks.size > 0;
  const hasChanges = batchStudents.some(st => draftAttendance[st.id] && draftAttendance[st.id] !== savedMarks.get(st.id));

  // The server says when marking is not open (not your session, or outside the marking window).
  const serverLocked = Boolean(attendanceApi.roster && attendanceApi.roster.canMark === false);
  const isLocked = serverLocked;

  // Attendance button toggle (P / A)
  const handleToggleAttendance = (studentId, targetStatus) => {
    if (isLocked) {
      addToast(attendanceApi.roster.lockedReason || 'Attendance cannot be marked for this session now.', 'warning');
      return;
    }
    setDraftAttendance(prev => {
      const current = prev[studentId];
      // Clicking the active status again takes the change back: to the saved mark, or to unmarked.
      const nextStatus = current === targetStatus ? savedMarks.get(studentId) || null : targetStatus;
      return {
        ...prev,
        [studentId]: nextStatus
      };
    });
  };

  // Clear the markings that are not saved yet
  const handleClearAll = () => {
    if (isLocked) {
      addToast(attendanceApi.roster.lockedReason || 'Attendance cannot be marked for this session now.', 'warning');
      return;
    }
    const cleared = {};
    batchStudents.forEach(st => {
      cleared[st.id] = savedMarks.get(st.id) || null;
    });
    setDraftAttendance(cleared);
    addToast('Markings cleared for this session.', 'info');
  };

  // Save the marks; they are final at once
  const handleSaveAttendance = async () => {
    if (isLocked) {
      addToast('This session is locked against further edits.', 'warning');
      return;
    }
    if (!selectedBatch) {
      addToast('Please select a valid batch.', 'error');
      return;
    }
    if (batchStudents.length === 0) {
      addToast('No kids in this batch to mark attendance.', 'warning');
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
      addToast('Please mark at least one kid Present or Absent before submitting.', 'error');
      return;
    }
    if (!activeScheduledSession) {
      addToast('There is no class of this batch on the chosen date. Pick a scheduled session.', 'error');
      return;
    }

    const result = await attendanceApi.submit(
      activeScheduledSession.id,
      markedEntries.map(e => ({ childId: e.childId, status: e.status }))
    );
    if (result.success) {
      addToast(`Attendance saved (${selectedBatch.name}).`, 'success');
    } else {
      addToast(result.error || 'Failed to submit attendance.', 'error');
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
    (attendanceApi.records || []).forEach(r => {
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
  }, [selectedBatch, attendanceApi.records, effectiveCoachProfile.name]);

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-200">
      {screenMode === 'overview' && (
        <div className="space-y-4">
          {/* Date Selector with Prev / Next & Week View */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-[#172B5018] p-3 shadow-2xs">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#F4510B]" />
              <DateInput
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className="text-xs font-bold text-[#172B50] bg-transparent outline-none cursor-pointer"
              />
              <button
                type="button"
                onClick={() => {
                  setSessionDate(addDaysIso(sessionDate, -1));
                }}
                className="w-7 h-7 rounded-full border border-[#172B5018] flex items-center justify-center text-[#172B50]/70 hover:bg-[#FFF4E8] hover:text-[#F4510B] cursor-pointer"
                title="Previous Day"
              >
                &lt;
              </button>
              <button
                type="button"
                onClick={() => {
                  setSessionDate(addDaysIso(sessionDate, 1));
                }}
                className="w-7 h-7 rounded-full border border-[#172B5018] flex items-center justify-center text-[#172B50]/70 hover:bg-[#FFF4E8] hover:text-[#F4510B] cursor-pointer"
                title="Next Day"
              >
                &gt;
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIsHistoryModalOpen(true)}
              className="px-3 py-1.5 rounded-xl border border-[#172B5018] text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] flex items-center gap-1.5 cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Week View</span>
            </button>
          </div>

          {/* Four KPI Cards: Total Kids, Present, Absent, Attendance % */}
          {(() => {
            const assignedIds = new Set(assignedBatches.map((b) => b.id).filter(Boolean));
            const assignedNames = new Set(assignedBatches.map((b) => (b.name || '').toLowerCase()).filter(Boolean));
            const filteredKpiRecords = attendanceApi.records.filter((r) => {
              if (r.date !== sessionDate) return false;
              const inAssigned =
                (r.batchId && assignedIds.has(r.batchId)) ||
                (r.batchName && assignedNames.has(r.batchName.toLowerCase()));
              if (assignedBatches.length > 0 && !inAssigned) return false;
              return true;
            });
            const presentCount = filteredKpiRecords.filter((r) => r.status === 'Present').length;
            const absentCount = filteredKpiRecords.filter((r) => r.status === 'Absent').length;
            const totalKidsCount = presentCount + absentCount;
            const attendancePct = totalKidsCount > 0 ? Math.round((presentCount / totalKidsCount) * 100) : 0;

            return (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-[#F5F3FF] border border-[#DDD6FE] flex items-center gap-3 shadow-2xs rounded-2xl p-4 h-[98px] overflow-hidden">
                  <div className="w-11 h-11 rounded-full bg-white border border-[#DDD6FE] flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5 text-[#F4510B]" />
                  </div>
                  <div>
                    <p className="text-2xl font-black text-[#172B50] leading-none">{totalKidsCount}</p>
                    <p className="text-[11px] font-bold text-[#172B50]/65 mt-1">Total Kids</p>
                  </div>
                </div>
                <div className="bg-[#ECFDF3] border border-[#BBF7D0] flex items-center gap-3 shadow-2xs rounded-2xl p-4 h-[98px] overflow-hidden">
                  <div className="w-11 h-11 rounded-full bg-white border border-[#BBF7D0] flex items-center justify-center shrink-0">
                    <Check className="w-5 h-5 text-[#16A34A]" />
                  </div>
                  <div>
                    <p className="text-2xl font-black text-[#172B50] leading-none">{presentCount}</p>
                    <p className="text-[11px] font-bold text-[#15803D] mt-1">Present</p>
                  </div>
                </div>
                <div className="bg-[#FFF1F2] border border-[#FECDD3] flex items-center gap-3 shadow-2xs rounded-2xl p-4 h-[98px] overflow-hidden">
                  <div className="w-11 h-11 rounded-full bg-white border border-[#FECDD3] flex items-center justify-center shrink-0">
                    <X className="w-5 h-5 text-[#E11D48]" />
                  </div>
                  <div>
                    <p className="text-2xl font-black text-[#172B50] leading-none">{absentCount}</p>
                    <p className="text-[11px] font-bold text-[#E11D48] mt-1">Absent</p>
                  </div>
                </div>
                <div className="bg-[#FFF4E8] border border-[#FED7AA] flex items-center gap-3 shadow-2xs rounded-2xl p-4 h-[98px] overflow-hidden">
                  <div className="w-11 h-11 rounded-full bg-white border border-[#FED7AA] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5 text-[#16A34A]" />
                  </div>
                  <div>
                    <p className="text-2xl font-black text-[#172B50] leading-none">{attendancePct}%</p>
                    <p className="text-[11px] font-bold text-[#172B50]/65 mt-1">Attendance</p>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Classes & Demos Tabs + Search */}
          {(() => {
            const assignedDemos = myDemos.filter((d) => {
              if (d.date && d.date !== sessionDate) return false;
              const q = batchSearchTerm.trim().toLowerCase();
              if (!q) return true;
              return (
                (d.program || '').toLowerCase().includes(q) ||
                (d.childName || '').toLowerCase().includes(q) ||
                (d.location || '').toLowerCase().includes(q)
              );
            });

            const today = batchesOnDay(data.classSchedules, sessionDate);
            const filteredClasses = assignedBatches.filter((b) => {
              if (!today.has(b.id)) return false; // only the classes held on the chosen day
              const q = batchSearchTerm.trim().toLowerCase();
              if (!q) return true;
              return (
                (b.name || '').toLowerCase().includes(q) ||
                (b.program || '').toLowerCase().includes(q) ||
                (b.center || '').toLowerCase().includes(q)
              );
            });

            return (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setKidsTab('classes'); setSelectedDemo(null); }}
                      className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                        kidsTab === 'classes'
                          ? 'bg-[#F4510B] text-white shadow-xs'
                          : 'bg-white text-[#172B50] border border-[#172B5018] hover:bg-[#FFF4E8]'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Classes ({filteredClasses.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setKidsTab('demos')}
                      className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                        kidsTab === 'demos'
                          ? 'bg-[#F4510B] text-white shadow-xs'
                          : 'bg-white text-[#172B50] border border-[#172B5018] hover:bg-[#FFF4E8]'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Demos ({assignedDemos.length})</span>
                    </button>
                  </div>

                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-[#172B50]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={batchSearchTerm}
                      onChange={(e) => setBatchSearchTerm(e.target.value)}
                      placeholder="Search batch or program"
                      className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#172B5018] rounded-xl text-[#172B50] outline-none focus:border-[#F4510B]"
                    />
                  </div>
                </div>

                <div className={`grid grid-cols-1 ${selectedDemo ? 'lg:grid-cols-12' : ''} gap-4 items-start`}>
                  <div className={`${selectedDemo ? 'lg:col-span-7' : ''} space-y-3`}>
                    {kidsTab === 'classes' ? (
                      <div className="space-y-2.5">
                        <h3 className="text-xs font-black text-[#172B50]">My Classes ({filteredClasses.length})</h3>
                        {filteredClasses.length === 0 ? (
                          <div className="bg-white rounded-2xl border border-[#172B5014] p-6 text-center text-xs text-[#172B50]/60">
                            {batchSearchTerm.trim() ? 'No class matches your search.' : 'No class on this day.'}
                          </div>
                        ) : (
                          filteredClasses.map((batch) => {
                            const enrolledCount = batch.enrolledCount ?? (data.students || []).filter((s) => (s.batchIds || []).includes(batch.id)).length;
                            return (
                              <div
                                key={batch.id || batch.name}
                                className="bg-white rounded-2xl border border-[#172B5014] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs hover:border-[#F4510B40] transition-all"
                              >
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 rounded-xl bg-[#FFF4E8] text-[#F4510B] font-black text-sm flex items-center justify-center shrink-0">
                                    {(batch.name || 'C').charAt(0).toUpperCase()}
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-sm font-black text-[#172B50]">{batch.name}</span>
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EEF2FF] text-[#4338CA]">
                                        Regular Class
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-3 text-[11px] text-[#172B50]/65 mt-1 flex-wrap">
                                      <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {batch.center || 'Academy'}</span>
                                      <span className="flex items-center gap-1"><Users className="w-3 h-3" /> {enrolledCount} Kids</span>
                                      <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {batch.schedule || batch.time || 'Scheduled'}</span>
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (batch.center) setSelectedLocation(batch.center);
                                    setSelectedProgram('All');
                                    setSelectedBatchId(batch.id || batch.name);
                                    setSelectedScheduleId('');
                                    setScreenMode('details');
                                  }}
                                  className="px-4 py-2 rounded-full border border-[#F4510B]/30 text-[#F4510B] text-xs font-bold hover:bg-[#FFF4E8] flex items-center gap-1.5 shrink-0 cursor-pointer"
                                >
                                  <span>Mark Attendance</span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <h3 className="text-xs font-black text-[#172B50]">Assigned Demos ({assignedDemos.length})</h3>
                        {assignedDemos.length === 0 ? (
                          <div className="bg-white rounded-2xl border border-[#172B5014] p-6 text-center text-xs text-[#172B50]/60">
                            No demo sessions assigned for {sessionDate}.
                          </div>
                        ) : (
                          assignedDemos.map((demo) => {
                            const isSelected = selectedDemo?.id === demo.id;
                            return (
                              <div
                                key={demo.id}
                                className={`rounded-2xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${
                                  isSelected
                                    ? 'bg-[#FFF4E8]/70 border-[#F4510B]'
                                    : 'bg-white border-[#172B5014] hover:border-[#F4510B40]'
                                }`}
                              >
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 rounded-xl bg-[#ECFDF3] text-[#16A34A] font-black text-sm flex items-center justify-center shrink-0">
                                    {(demo.program || 'D').charAt(0).toUpperCase()}
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-sm font-black text-[#172B50]">
                                        Demo – {demo.program || 'Sports'}
                                      </span>
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FFF4E8] text-[#F4510B]">
                                        Demo Session
                                      </span>
                                      {demo.attendanceStatus && (
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                          demo.attendanceStatus === 'Present'
                                            ? 'bg-[#DCFCE7] text-[#15803D]'
                                            : 'bg-[#FFE4E6] text-[#E11D48]'
                                        }`}>
                                          {demo.attendanceStatus}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-3 text-[11px] text-[#172B50]/65 mt-1 flex-wrap">
                                      <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {demo.location || 'Academy'}</span>
                                      <span className="flex items-center gap-1"><Users className="w-3 h-3" /> 1 Kid ({demo.childName || 'Kid'})</span>
                                      <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {demo.time || 'Scheduled'}</span>
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedDemo(demo);
                                    setSelectedDemoAttendance(demo.attendanceStatus || 'Present');
                                  }}
                                  className="px-4 py-2 rounded-full border border-[#F4510B]/30 text-[#F4510B] text-xs font-bold hover:bg-[#FFF4E8] flex items-center gap-1.5 shrink-0 cursor-pointer"
                                >
                                  <span>Mark Demo Attendance</span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  {/* Right-Side Mark Demo Attendance Panel */}
                  {selectedDemo && (
                    <div className="lg:col-span-5 bg-white rounded-2xl border border-[#172B5018] p-4 shadow-sm space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-base font-black text-[#172B50]">
                              Demo – {selectedDemo.program || 'Sports'}
                            </h4>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FFF4E8] text-[#F4510B]">
                              Demo Session
                            </span>
                          </div>
                          <div className="flex items-center gap-3 text-[11px] text-[#172B50]/65 mt-1.5 flex-wrap">
                            <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> {selectedDemo.date || sessionDate}</span>
                            <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {selectedDemo.time || 'Scheduled'}</span>
                            <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {selectedDemo.location || 'Academy'}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedDemo(null)}
                          className="p-1 rounded-lg hover:bg-slate-100 text-[#172B50]/60 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-black text-[#172B50]">Kids (1)</p>
                        <div className="p-3 rounded-xl border border-[#172B5015] flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-[#FFF4E8] text-[#F4510B] font-black text-xs flex items-center justify-center shrink-0">
                              {(selectedDemo.childName || 'K').charAt(0).toUpperCase()}
                            </div>
                            <span className="text-xs font-bold text-[#172B50] truncate">
                              {selectedDemo.childName || 'Assigned Kid'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setSelectedDemoAttendance('Present')}
                              className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition-all ${
                                selectedDemoAttendance === 'Present'
                                  ? 'bg-[#DCFCE7] text-[#15803D] border-[#86EFAC]'
                                  : 'bg-white text-[#172B50]/70 border-[#172B5020]'
                              }`}
                            >
                              Present
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedDemoAttendance('Absent')}
                              className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition-all ${
                                selectedDemoAttendance === 'Absent'
                                  ? 'bg-[#FFE4E6] text-[#E11D48] border-[#FDA4AF]'
                                  : 'bg-white text-[#172B50]/70 border-[#172B5020]'
                              }`}
                            >
                              Absent
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#172B5010]">
                        <button
                          type="button"
                          onClick={() => setSelectedDemo(null)}
                          className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] border border-[#172B5020] hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={saveDemoAttendance}
                          disabled={markDemoMutation.isPending}
                          className="px-5 py-2 rounded-xl text-xs font-bold bg-[#F4510B] text-white hover:bg-[#E04505] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Save Attendance</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

        </div>
      )}

      {screenMode === 'details' && selectedBatch && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-[#172B5014] p-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setScreenMode('overview')}
                className="p-2 rounded-xl bg-[#FFF4E8] text-[#172B50] hover:bg-[#F4510B] hover:text-white transition-colors cursor-pointer"
              >
                <ArrowRight className="w-4 h-4 rotate-180" />
              </button>
              <div>
                <h3 className="text-base font-black text-[#172B50]">{selectedBatch.name}</h3>
                <p className="text-xs text-[#172B50]/65">
                  {selectedBatch.center || selectedBatch.location || 'Academy'} • {batchStudents.length} enrolled • {sessionDate}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setScreenMode('mark')}
              className="px-4 py-2 rounded-xl bg-[#F4510B] text-white text-xs font-extrabold hover:brightness-110 transition-all cursor-pointer shadow-xs"
            >
              Mark Attendance
            </button>
          </div>

          <div className="flex items-center gap-2 bg-white p-1 rounded-full border border-[#172B5014] w-fit">
            {['Present', 'Absent'].map((tab) => {
              const count = batchStudents.filter((s) => draftAttendance[s.id] === tab).length;
              const active = detailTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setDetailTab(tab)}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    active ? 'bg-[#F4510B] text-white' : 'text-[#172B50] hover:bg-[#FFF4E8]'
                  }`}
                >
                  {tab} ({count})
                </button>
              );
            })}
          </div>

          <div className="bg-white rounded-2xl border border-[#172B5014] divide-y divide-[#172B500C]">
            {batchStudents
              .filter((s) => draftAttendance[s.id] === detailTab)
              .map((s) => {
                const hist = attendanceApi.records.filter((r) => r.studentId === s.id);
                const pHist = hist.filter((r) => r.status === 'Present').length;
                const aHist = hist.filter((r) => r.status === 'Absent').length;
                return (
                  <div key={s.id} className="p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-[#FFF4E8] text-[#F4510B] font-black text-xs flex items-center justify-center shrink-0">
                        {(s.name || 'S').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-[#172B50] truncate">{s.name}</div>
                        <div className="text-[11px] text-[#172B50]/65 truncate">
                          {s.program || selectedBatch.program} • {selectedBatch.name}
                        </div>
                        <div className="text-[11px] font-bold">
                          <span className="text-emerald-600">{pHist}P</span>
                          <span className="text-gray-300 mx-1">|</span>
                          <span className="text-rose-600">{aHist}A</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            {batchStudents.filter((s) => draftAttendance[s.id] === detailTab).length === 0 && (
              <div className="p-6 text-center text-xs text-[#172B50]/60">
                No kids marked {detailTab} for {sessionDate}.
              </div>
            )}
          </div>
        </div>
      )}

      {screenMode === 'mark' && (
      <>
      <div className="flex items-center justify-between bg-white rounded-2xl border border-[#172B5014] px-4 py-2.5">
        <button
          type="button"
          onClick={() => setScreenMode('details')}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#172B50] hover:text-[#F4510B] cursor-pointer"
        >
          <ArrowRight className="w-4 h-4 rotate-180" />
          <span>Back to Class Details</span>
        </button>
        <span className="text-xs font-extrabold text-[#172B50]">Mark Attendance</span>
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
                <AppSelect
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
                </AppSelect>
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
                <AppSelect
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
                </AppSelect>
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
                <AppSelect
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
                </AppSelect>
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
                <DateInput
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

          {/* Right Controls: Saved Status & View History Button */}
          <div className="flex items-center flex-wrap gap-2.5 self-start md:self-end pt-1 md:pt-0">
            {isSaved && (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Attendance Saved</span>
              </span>
            )}
            {!isSaved && (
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
              ({batchStudents.length} Kids)
            </span>
          </div>

          {/* Optional inline student quick search */}
          {batchStudents.length > 4 && (
            <div className="relative w-full sm:w-64">
              <input
                type="text"
                placeholder="Search kid or parent..."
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

        {/* Mobile Roll Call Summary + Search + Student Cards (< md) */}
        <div className="md:hidden p-3.5 space-y-3">
          {/* Batch Roll Call Summary Card */}
          <div className="bg-[#FFF9F3] rounded-2xl border border-[#F4510B20] p-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white border border-[#F4510B20] text-[#F4510B] flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-black text-[#172B50] truncate">Batch Roll Call</div>
                <div className="text-[11px] font-bold text-[#172B50]/65">{batchStudents.length} Kids</div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="px-2.5 py-1.5 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-center min-w-[54px]">
                <div className="flex items-center justify-center gap-1">
                  <span className="w-4 h-4 rounded-full bg-[#16A34A] text-white text-[9px] font-black flex items-center justify-center">P</span>
                  <span className="text-xs font-black text-[#15803D]">{summaryMetrics.present}</span>
                </div>
                <div className="text-[9px] font-bold text-[#15803D]">Present</div>
              </div>
              <div className="px-2.5 py-1.5 rounded-xl bg-[#FFF1F2] border border-[#FECDD3] text-center min-w-[54px]">
                <div className="flex items-center justify-center gap-1">
                  <span className="w-4 h-4 rounded-full bg-[#E11D48] text-white text-[9px] font-black flex items-center justify-center">A</span>
                  <span className="text-xs font-black text-[#E11D48]">{summaryMetrics.absent}</span>
                </div>
                <div className="text-[9px] font-bold text-[#E11D48]">Absent</div>
              </div>
            </div>
          </div>

          {/* Full-width Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search kid name or ID..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="w-full pl-9 pr-8 py-2 text-xs bg-white text-[#172B50] rounded-xl border border-[#172B5018] focus:outline-none focus:border-[#F4510B] placeholder:text-slate-400"
            />
            {searchFilter && (
              <button
                type="button"
                onClick={() => setSearchFilter('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Student Cards */}
          {displayedStudents.length === 0 ? (
            <div className="py-10 text-center text-slate-400">
              <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="font-bold text-slate-600 text-sm">No kids found</p>
              <p className="text-xs text-slate-400 mt-0.5">
                {searchFilter ? 'No kid matches your search.' : 'There are no kids enrolled in this batch yet.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayedStudents.map((student) => {
                const currentStatus = draftAttendance[student.id];
                return (
                  <div
                    key={student.id}
                    className="p-3 rounded-2xl border border-[#172B5014] bg-white shadow-2xs flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-11 h-11 rounded-xl overflow-hidden bg-[#FFE8D6] text-[#F4510B] flex items-center justify-center shrink-0 border border-[#F4510B20]">
                        {student.avatar ? (
                          <img src={student.avatar} alt={student.name} className="w-full h-full object-cover" />
                        ) : (
                          <span className="font-black text-sm">{student.name ? student.name.charAt(0).toUpperCase() : 'A'}</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-extrabold text-[#172B50] text-xs truncate">{student.name}</div>
                        <div className="text-[10px] font-bold text-[#172B50]/60 truncate">
                          {student.unifiedJourneyId || student.rollNo || student.id}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-[#172B50] text-[10px] font-bold">
                            {student.age ? `${student.age} Years` : '—'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-md bg-[#FFF4E8] text-[#F4510B] text-[10px] font-bold">
                            {student.batch || student.batchName || selectedBatch?.name || 'General'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Segmented P / A Toggle */}
                    <div className="inline-flex items-center rounded-full bg-slate-100 p-0.5 border border-[#172B5012] shrink-0">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => handleToggleAttendance(student.id, 'Present')}
                        className={`px-3 py-1.5 rounded-full text-xs font-black flex items-center gap-1 transition-all cursor-pointer ${
                          currentStatus === 'Present'
                            ? 'bg-[#16A34A] text-white shadow-xs'
                            : 'text-[#16A34A] hover:bg-emerald-50'
                        } ${isLocked ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        <span>P</span>
                        {currentStatus === 'Present' && <Check className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => handleToggleAttendance(student.id, 'Absent')}
                        className={`px-3 py-1.5 rounded-full text-xs font-black flex items-center gap-1 transition-all cursor-pointer ${
                          currentStatus === 'Absent'
                            ? 'bg-[#E11D48] text-white shadow-xs'
                            : 'text-[#E11D48] hover:bg-rose-50'
                        } ${isLocked ? 'opacity-50 cursor-not-allowed' : ''}`}
                      >
                        <span>A</span>
                        {currentStatus === 'Absent' && <Check className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* The Clean Table (Desktop md+) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#172B5012] bg-white text-[11px] font-black uppercase text-[#172B50]/60 tracking-wider">
                <th className="py-3.5 px-4 text-center w-14">S.No</th>
                <th className="py-3.5 px-4">Kid</th>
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
                      <p className="font-bold text-slate-600 text-sm">No kids found</p>
                      <p className="text-xs text-slate-400">
                        {searchFilter
                          ? 'No kid matches your search.'
                          : 'There are no kids enrolled in this batch yet.'}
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
                            <div className="text-[11px] font-bold text-[#F4510B]/80 mt-0.5">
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
      {/* Mobile Sticky Action Bar (< md) */}
      <div className="md:hidden sticky bottom-20 z-30 bg-white/95 backdrop-blur-xs rounded-2xl border border-[#172B5018] px-3 py-2.5 shadow-lg flex items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={handleClearAll}
          disabled={isLocked}
          className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-white border border-[#172B5025] text-xs font-bold transition-all ${
            isLocked
              ? 'text-slate-400 opacity-50 cursor-not-allowed'
              : 'text-[#172B50] hover:bg-slate-50 cursor-pointer'
          }`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>

        <button
          type="button"
          onClick={handleSaveAttendance}
          disabled={isLocked || attendanceApi.saving || (isSaved && !hasChanges)}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-[#F4510B] text-white text-xs font-black shadow-xs hover:bg-[#E04505] disabled:opacity-60 cursor-pointer transition-all"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>
            {attendanceApi.saving
              ? 'Saving...'
              : isSaved && !hasChanges
              ? `Saved (${summaryMetrics.markedTotal}/${summaryMetrics.total})`
              : `Save Attendance (${summaryMetrics.markedTotal}/${summaryMetrics.total})`}
          </span>
        </button>
      </div>

      {/* Desktop Bottom Action Bar (md+) */}
      <div className="hidden md:flex bg-white rounded-2xl border border-[#172B5018] px-4 py-3 sm:py-3.5 shadow-2xs flex-col sm:flex-row sm:items-center justify-between gap-3">
        
        {/* Left: Student Count */}
        <div className="flex items-center gap-2 text-xs font-bold text-[#172B50]">
          <span className="font-black text-[#F4510B]">
            {summaryMetrics.markedTotal} of {summaryMetrics.total} kids
          </span>
          <span className="text-slate-400 font-normal">&bull;</span>
          <span className="text-slate-500 font-semibold">
            {coachTotalAthletesCount} Total Assigned Kids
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

          {isSaved && !hasChanges ? (
            <button
              type="button"
              disabled
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black shadow-xs opacity-90 cursor-not-allowed"
              title="All marks are saved"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Attendance Saved</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSaveAttendance}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#F4510B] hover:bg-[#e04505] text-white text-xs font-black shadow-xs hover:shadow transition-all cursor-pointer"
              title="Submit attendance"
            >
              <Send className="w-4 h-4" />
              <span>Submit Attendance</span>
            </button>
          )}

        </div>

      </div>
      </>
      )}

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
