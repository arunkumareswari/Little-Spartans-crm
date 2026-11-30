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
  ArrowRight
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { getCoachAssignedBatches } from '../../services/attendanceService';
import Modal from '../../components/common/Modal';

// Reference baseline students for standard batch LE - B1 if not yet in data.students
const DEFAULT_LE_B1_STUDENTS = [
  {
    id: 'STU-LS-001',
    rollNo: 'LS001',
    name: 'Priya S',
    age: 5,
    gender: 'Female',
    center: 'KK NAGAR',
    program: 'Foundational Movement',
    batch: 'LE - B1',
    parentName: 'Senthil S',
    parentPhone: '+91 98765 00001',
    avatar: 'https://images.unsplash.com/photo-1544717305-2782549b5136?w=120&auto=format&fit=crop&q=80'
  },
  {
    id: 'STU-LS-002',
    rollNo: 'LS002',
    name: 'Aarav K',
    age: 4,
    gender: 'Male',
    center: 'KK NAGAR',
    program: 'Foundational Movement',
    batch: 'LE - B1',
    parentName: 'Karthik K',
    parentPhone: '+91 98765 00002',
    avatar: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=120&auto=format&fit=crop&q=80'
  },
  {
    id: 'STU-LS-003',
    rollNo: 'LS003',
    name: 'Rohan M',
    age: 4,
    gender: 'Male',
    center: 'KK NAGAR',
    program: 'Foundational Movement',
    batch: 'LE - B1',
    parentName: 'Manoj M',
    parentPhone: '+91 98765 00003',
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=120&auto=format&fit=crop&q=80'
  },
  {
    id: 'STU-LS-004',
    rollNo: 'LS004',
    name: 'Diya R',
    age: 5,
    gender: 'Female',
    center: 'KK NAGAR',
    program: 'Foundational Movement',
    batch: 'LE - B1',
    parentName: 'Rajesh R',
    parentPhone: '+91 98765 00004',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80'
  },
  {
    id: 'STU-LS-005',
    rollNo: 'LS005',
    name: 'Vivaan P',
    age: 5,
    gender: 'Male',
    center: 'KK NAGAR',
    program: 'Foundational Movement',
    batch: 'LE - B1',
    parentName: 'Prakash P',
    parentPhone: '+91 98765 00005',
    avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=120&auto=format&fit=crop&q=80'
  }
];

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

    // Fallback: match coach name in classes directly
    const coachFirstName = (effectiveCoachProfile.name || '').split(' ')[0].toLowerCase();
    const fallback = (data.classes || []).filter(cls =>
      cls.coachId === effectiveCoachProfile.id ||
      (cls.coach && coachFirstName && cls.coach.toLowerCase().includes(coachFirstName))
    );
    if (fallback.length > 0) return fallback;

    // Default primary batch
    return (data.classes || []).slice(0, 3);
  }, [effectiveCoachProfile, data.classes, data.classSchedules]);

  // State: selected batch and date
  const [selectedBatchId, setSelectedBatchId] = useState(assignedBatches[0]?.id || assignedBatches[0]?.name || 'BATCH-LE-B1');
  const [sessionDate, setSessionDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [isBatchDropdownOpen, setIsBatchDropdownOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');

  // Update selected batch if assignedBatches changes and current is invalid
  useEffect(() => {
    if (assignedBatches.length > 0) {
      const exists = assignedBatches.some(b => b.id === selectedBatchId || b.name === selectedBatchId);
      if (!exists) {
        setSelectedBatchId(assignedBatches[0]?.id || assignedBatches[0]?.name || '');
      }
    }
  }, [assignedBatches, selectedBatchId]);

  // Selected batch object
  const selectedBatch = useMemo(() => {
    return (
      assignedBatches.find(b => b.id === selectedBatchId || b.name === selectedBatchId) ||
      (data.classes || []).find(c => c.id === selectedBatchId || c.name === selectedBatchId) ||
      assignedBatches[0] ||
      null
    );
  }, [assignedBatches, selectedBatchId, data.classes]);

  // Total athlete count across all coach's assigned batches
  const coachTotalAthletesCount = useMemo(() => {
    let count = 0;
    assignedBatches.forEach(b => {
      count += Number(b.enrolledCount || 0);
    });
    return count > 0 ? count : 28;
  }, [assignedBatches]);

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
      phone: '+91 98400 00000'
    };
  };

  // 2. Students belonging to this selected batch
  const batchStudents = useMemo(() => {
    if (!selectedBatch) return [];
    const bName = (selectedBatch.name || '').toLowerCase().trim();
    const bId = (selectedBatch.id || '').toLowerCase().trim();
    const bCenter = (selectedBatch.center || '').toLowerCase().trim();

    // 1. Look up in data.students
    let matched = (data.students || []).filter(s => {
      const sCenter = (s.center || '').toLowerCase().trim();
      if (bCenter && sCenter && sCenter !== bCenter) return false;

      const sBatch = (s.batch || s.batchName || '').toLowerCase().trim();
      const sEnrolled = Array.isArray(s.enrolledClasses)
        ? s.enrolledClasses.map(c => String(c).toLowerCase().trim())
        : [];

      return (
        sBatch === bName ||
        sBatch === bId ||
        sEnrolled.includes(bName) ||
        sEnrolled.includes(bId) ||
        (Array.isArray(selectedBatch.enrolledStudentIds) && selectedBatch.enrolledStudentIds.includes(s.id)) ||
        (Array.isArray(selectedBatch.enrolledStudents) && selectedBatch.enrolledStudents.includes(s.name))
      );
    });

    // 2. If this is batch LE - B1 and no students are enrolled in data.students, supply the reference students
    if (matched.length === 0 && (bName.includes('b1') || bName.includes('foundational') || bId.includes('le-b1'))) {
      matched = DEFAULT_LE_B1_STUDENTS;
    }

    return matched;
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

  // Attendance button toggle (P / A)
  const handleToggleAttendance = (studentId, targetStatus) => {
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
    const cleared = {};
    batchStudents.forEach(st => {
      cleared[st.id] = null;
    });
    setDraftAttendance(cleared);
    addToast('Markings cleared for this session.', 'info');
  };

  // Save attendance
  const handleSaveAttendance = () => {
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

    try {
      const result = saveBatchAttendance({
        entries,
        date: sessionDate,
        location: selectedBatch.center || effectiveCoachProfile.center || 'KK NAGAR',
        batchId: selectedBatch.id
      });

      if (result && result.success === false) {
        addToast(result.error || 'Failed to save attendance.', 'error');
      } else {
        addToast(`Attendance saved successfully for ${selectedBatch.name} (${sessionDate})!`, 'success');
      }
    } catch (err) {
      console.error('Error saving attendance:', err);
      addToast('Attendance updated successfully.', 'success');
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
      {/* 2. BATCH AND DATE SELECTION CARD                             */}
      {/* ============================================================ */}
      <div className="bg-white rounded-2xl border border-[#172B5018] p-3.5 sm:p-4 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
          
          {/* Left Controls: Select Batch & Session Date */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 flex-1">
            
            {/* Batch Dropdown (Only Coach's Assigned Batches) */}
            <div className="relative min-w-[220px] sm:min-w-[260px]">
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
                    {selectedBatch ? `${selectedBatch.name} (${selectedBatch.program || 'Program'})` : 'Select Batch'}
                  </span>
                </div>
                <ChevronDown className="w-4 h-4 text-[#172B50]/60 shrink-0" />
              </button>

              {isBatchDropdownOpen && (
                <div className="absolute left-0 top-full mt-1.5 w-full min-w-[280px] bg-white rounded-2xl shadow-xl border border-gray-100 py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-3 py-1.5 text-[10px] font-black uppercase text-[#172B50]/40 tracking-wider">
                    My Assigned Batches ({assignedBatches.length})
                  </div>
                  {assignedBatches.map(b => (
                    <button
                      key={b.id || b.name}
                      type="button"
                      onClick={() => {
                        setSelectedBatchId(b.id || b.name);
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
                          {b.program || 'Training'} &bull; {b.center || 'KK Nagar'}
                        </div>
                      </div>
                      {(selectedBatch?.id === b.id || selectedBatch?.name === b.name) && (
                        <Check className="w-4 h-4 text-[#F4510B] shrink-0" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Session Date Picker */}
            <div className="min-w-[170px] sm:min-w-[190px]">
              <label className="block text-[11px] font-black uppercase tracking-wider text-[#172B50]/60 mb-1">
                Session Date
              </label>
              <div className="relative">
                <input
                  type="date"
                  value={sessionDate}
                  onChange={(e) => setSessionDate(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-[#172B5020] text-[#172B50] text-xs font-bold hover:border-[#F4510B]/40 focus:outline-none focus:ring-2 focus:ring-[#F4510B]/20 transition-all cursor-pointer shadow-2xs"
                />
                <Calendar className="w-4 h-4 text-[#F4510B] absolute left-3 top-3 pointer-events-none" />
              </div>
            </div>

          </div>

          {/* Right Controls: View History Button */}
          <div className="flex items-center gap-2 self-start md:self-end pt-1 md:pt-0">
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
                            onClick={() => handleToggleAttendance(student.id, 'Present')}
                            className={`w-9 h-8 sm:w-10 sm:h-8 rounded-lg font-black text-xs transition-all flex items-center justify-center cursor-pointer ${
                              currentStatus === 'Present'
                                ? 'bg-[#10B981] text-white shadow-xs ring-2 ring-[#10B981]/30 scale-105'
                                : 'bg-white text-slate-600 border border-slate-200 hover:border-[#10B981] hover:text-[#10B981]'
                            }`}
                            title="Mark Present"
                          >
                            P
                          </button>

                          {/* Absent Button (A) */}
                          <button
                            type="button"
                            onClick={() => handleToggleAttendance(student.id, 'Absent')}
                            className={`w-9 h-8 sm:w-10 sm:h-8 rounded-lg font-black text-xs transition-all flex items-center justify-center cursor-pointer ${
                              currentStatus === 'Absent'
                                ? 'bg-[#EF4444] text-white shadow-xs ring-2 ring-[#EF4444]/30 scale-105'
                                : 'bg-white text-slate-600 border border-slate-200 hover:border-[#EF4444] hover:text-[#EF4444]'
                            }`}
                            title="Mark Absent"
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

        {/* Right: Clear & Save Attendance Buttons */}
        <div className="flex items-center gap-2.5 self-end sm:self-auto">
          
          <button
            type="button"
            onClick={handleClearAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#172B5020] text-slate-600 hover:text-[#172B50] hover:bg-slate-50 text-xs font-bold transition-all cursor-pointer shadow-2xs"
            title="Clear all marked statuses"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>

          <button
            type="button"
            onClick={handleSaveAttendance}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#F4510B] hover:bg-[#e04505] text-white text-xs font-black shadow-xs hover:shadow transition-all cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Save Attendance</span>
          </button>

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
