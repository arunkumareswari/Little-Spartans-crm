import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  MapPin,
  Clock,
  Users,
  Search,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Target,
  BookOpen,
  TrendingUp,
  UserCheck,
  X,
  ClipboardList,
  Phone,
  Mail,
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { isRecordVisibleToParent } from '../../services/attendanceService';
import {
  PROGRAM_CATEGORIES,
  SKILL_LEVELS,
  ENROLLMENT_REQUEST_STATUSES,
  normalizeProgramRecord,
  isProgramAvailableAtLocation,
  getBatchMetrics,
  doesChildSatisfyAge,
  findExistingChildProgramState,
  getChildConfirmedEnrollments,
  normalizeLoc,
  normalizeName,
} from '../../services/programCatalogService';
import AppSelect from '../../components/common/AppSelect';

const CONFIRMED_BADGE_STYLES = {
  Enrolled: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Completed: 'bg-blue-50 text-blue-700 border-blue-200',
  Inactive: 'bg-slate-100 text-slate-600 border-slate-200',
  'Historical / Inactive': 'bg-slate-100 text-slate-600 border-slate-200',
  'Inactive / Historical': 'bg-slate-100 text-slate-600 border-slate-200',
};

const REQUEST_BADGE_STYLES = {
  [ENROLLMENT_REQUEST_STATUSES.PENDING]: 'bg-amber-50 text-amber-700 border-amber-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  [ENROLLMENT_REQUEST_STATUSES.APPROVED]: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  [ENROLLMENT_REQUEST_STATUSES.REJECTED]: 'bg-rose-50 text-rose-700 border-rose-200',
};

const isPendingReqStatus = (status) =>
  status === ENROLLMENT_REQUEST_STATUSES.PENDING || status === 'Pending';

const ParentProgramsModule = ({
  parentProfile,
  myChildren = [],
  activeChild,
  selectedChildId,
  onSelectChild,
  onNavigateView,
}) => {
  const { data, submitProgramEnrollmentRequest } = useCrm();

  const effectiveChild = useMemo(() => {
    if (activeChild) return activeChild;
    if (selectedChildId) {
      const found = myChildren.find((c) => c.id === selectedChildId);
      if (found) return found;
    }
    return myChildren[0] || null;
  }, [activeChild, myChildren, selectedChildId]);

  const [primaryTab, setPrimaryTab] = useState('enrolled'); // 'enrolled' | 'explore'
  const [selectedEnrollmentKey, setSelectedEnrollmentKey] = useState(null);
  const [detailSubTab, setDetailSubTab] = useState('overview'); // 'overview' | 'schedule' | 'progress'

  // Explore Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [locationFilter, setLocationFilter] = useState('All');
  const [skillFilter, setSkillFilter] = useState('All');
  const [availabilityFilter, setAvailabilityFilter] = useState('All'); // 'All' | 'seats' | 'age_match'

  // Modals
  const [viewProgramModal, setViewProgramModal] = useState(null);
  const [enrollModalProgram, setEnrollModalProgram] = useState(null);
  const [enrollStep, setEnrollStep] = useState(1); // 1..6
  const [enrollForm, setEnrollForm] = useState({
    childId: '',
    locationName: '',
    batchId: '',
    notes: '',
  });
  const [enrollError, setEnrollError] = useState('');
  const [enrollConfirmation, setEnrollConfirmation] = useState(null);

  const allLocations = data.locations || [];
  const activeLocations = useMemo(
    () => allLocations.filter((l) => (l.status || 'Active') !== 'Inactive'),
    [allLocations]
  );

  const allBatches = data.classes || [];
  const confirmedEnrollments = data.programEnrollments || [];
  const enrollmentRequests = data.programEnrollmentRequests || [];

  // Child-isolated confirmed enrollments
  const childConfirmedEnrollments = useMemo(() => {
    if (!effectiveChild) return [];
    return getChildConfirmedEnrollments(effectiveChild, data);
  }, [effectiveChild, data]);

  // Child-isolated pending / historical requests (strictly filtered to effectiveChild + parentProfile)
  const childRequests = useMemo(() => {
    if (!effectiveChild) return [];
    return enrollmentRequests
      .filter((req) => {
        if (req.childId !== effectiveChild.id) return false;
        if (parentProfile?.id && req.parentId && req.parentId !== parentProfile.id) return false;
        return req.status !== 'Approved'; // Approved requests live in Confirmed Enrollments
      })
      .sort((a, b) => String(b.createdAt || b.requestDate || '').localeCompare(String(a.createdAt || a.requestDate || '')));
  }, [enrollmentRequests, effectiveChild, parentProfile]);

  // Keep selected enrolled card valid when child changes
  useEffect(() => {
    if (childConfirmedEnrollments.length === 0) {
      setSelectedEnrollmentKey(null);
      return;
    }
    const stillExists = childConfirmedEnrollments.some(
      (item) => (item.enrollmentId || `${item.programId}-${item.batchId}`) === selectedEnrollmentKey
    );
    if (!stillExists) {
      const first = childConfirmedEnrollments[0];
      setSelectedEnrollmentKey(first.enrollmentId || `${first.programId}-${first.batchId}`);
    }
  }, [childConfirmedEnrollments, selectedEnrollmentKey]);

  const selectedEnrollment = useMemo(() => {
    if (!childConfirmedEnrollments.length) return null;
    return (
      childConfirmedEnrollments.find(
        (item) => (item.enrollmentId || `${item.programId}-${item.batchId}`) === selectedEnrollmentKey
      ) || childConfirmedEnrollments[0]
    );
  }, [childConfirmedEnrollments, selectedEnrollmentKey]);

  // Active Admin-created programs only for Explore All Programs
  const activeCatalogPrograms = useMemo(() => {
    return (data.programs || [])
      .filter((p) => (p.status || 'Active') === 'Active')
      .map((p) =>
        normalizeProgramRecord(p, {
          classes: allBatches,
          locations: allLocations,
          confirmedEnrollments,
          students: data.students || [],
        })
      );
  }, [data.programs, allBatches, allLocations, confirmedEnrollments, data.students]);

  const getActiveBatchesForProgram = (program, filterLocation = null) => {
    return allBatches.filter((b) => {
      if ((b.status || 'Active') !== 'Active') return false;
      const progMatch =
        (program.id && b.programId === program.id) ||
        normalizeName(b.program) === normalizeName(program.name);
      if (!progMatch) return false;
      const batchLoc = b.center || b.location || '';
      // Ensure location itself is active
      const locRec = allLocations.find((l) => normalizeLoc(l.name) === normalizeLoc(batchLoc));
      if (locRec && locRec.status === 'Inactive') return false;
      if (filterLocation && normalizeLoc(batchLoc) !== normalizeLoc(filterLocation)) return false;
      return true;
    });
  };

  const filteredExplorePrograms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeCatalogPrograms.filter((prog) => {
      if (categoryFilter !== 'All' && prog.category !== categoryFilter) return false;
      if (skillFilter !== 'All' && prog.skillLevel !== skillFilter) return false;
      if (locationFilter !== 'All' && !isProgramAvailableAtLocation(prog, locationFilter, allLocations)) {
        return false;
      }
      const progActiveBatches = getActiveBatchesForProgram(
        prog,
        locationFilter !== 'All' ? locationFilter : null
      );
      if (availabilityFilter === 'seats') {
        const hasSeats = progActiveBatches.some((b) => {
          const m = getBatchMetrics(b, { confirmedEnrollments, students: data.students || [] });
          return m.availableSeats > 0;
        });
        if (!hasSeats) return false;
      } else if (availabilityFilter === 'age_match' && effectiveChild) {
        if (!doesChildSatisfyAge(effectiveChild, prog).eligible) return false;
      }

      if (q) {
        const haystack = [
          prog.name,
          prog.category,
          prog.description,
          prog.skillLevel,
          prog.programType,
          ...(prog.highlights || []),
          ...(prog.locations || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    activeCatalogPrograms,
    categoryFilter,
    skillFilter,
    locationFilter,
    availabilityFilter,
    searchQuery,
    allLocations,
    effectiveChild,
    allBatches,
    confirmedEnrollments,
    data.students,
  ]);

  // Live schedule sessions for selected confirmed enrollment
  const selectedEnrollmentSchedules = useMemo(() => {
    if (!selectedEnrollment) return [];
    const schedules = data.classSchedules || [];
    return schedules
      .filter((sch) => {
        const batchMatch =
          (selectedEnrollment.batchId && sch.batchId === selectedEnrollment.batchId) ||
          (selectedEnrollment.batchName &&
            normalizeName(sch.batch || sch.batchName) === normalizeName(selectedEnrollment.batchName));
        const progMatch =
          !selectedEnrollment.programName ||
          normalizeName(sch.program || sch.sport) === normalizeName(selectedEnrollment.programName);
        return batchMatch || (progMatch && normalizeLoc(sch.location || sch.center) === normalizeLoc(selectedEnrollment.locationName));
      })
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
      .slice(0, 8);
  }, [selectedEnrollment, data.classSchedules]);

  // Strictly approved evaluations & approved attendance for selected child & program
  const selectedChildProgress = useMemo(() => {
    if (!effectiveChild || !selectedEnrollment) {
      return { approvedEvaluations: [], attendanceTotal: 0, attendancePresent: 0 };
    }
    const approvedEvaluations = (data.evaluations || []).filter((ev) => {
      if (ev.studentId !== effectiveChild.id) return false;
      if (ev.status !== 'Approved') return false;
      if (
        ev.program &&
        selectedEnrollment.programName &&
        normalizeName(ev.program) !== normalizeName(selectedEnrollment.programName)
      ) {
        return false;
      }
      return true;
    });

    const visibleAttendance = (data.attendanceRecords || []).filter((rec) => {
      if (!isRecordVisibleToParent(rec)) return false;
      if (rec.studentId !== effectiveChild.id) return false;
      if (
        rec.program &&
        selectedEnrollment.programName &&
        normalizeName(rec.program) !== normalizeName(selectedEnrollment.programName)
      ) {
        return false;
      }
      return true;
    });
    const presentCount = visibleAttendance.filter((r) => r.status === 'Present').length;
    return {
      approvedEvaluations,
      attendanceTotal: visibleAttendance.length,
      attendancePresent: presentCount,
    };
  }, [effectiveChild, selectedEnrollment, data.evaluations, data.attendanceRecords]);

  // 6-step Enroll Workflow Helpers
  const openEnrollmentFlow = (program, preselectedBatch = null) => {
    const defaultChildId = effectiveChild?.id || myChildren[0]?.id || '';
    const availableLocs = (program.locations || []).filter((locName) =>
      activeLocations.some((l) => normalizeLoc(l.name) === normalizeLoc(locName))
    );
    const defaultLocation =
      preselectedBatch?.center ||
      preselectedBatch?.location ||
      (locationFilter !== 'All' && availableLocs.some((l) => normalizeLoc(l) === normalizeLoc(locationFilter))
        ? locationFilter
        : availableLocs[0] || '');

    setEnrollError('');
    setEnrollConfirmation(null);
    setEnrollStep(1);
    setEnrollForm({
      childId: defaultChildId,
      locationName: defaultLocation,
      batchId: preselectedBatch?.id || '',
      notes: '',
    });
    setEnrollModalProgram(program);
  };

  const enrollSelectedChild = useMemo(
    () => myChildren.find((c) => c.id === enrollForm.childId) || null,
    [myChildren, enrollForm.childId]
  );

  const enrollAvailableLocations = useMemo(() => {
    if (!enrollModalProgram) return [];
    const activeLocNames = new Set(activeLocations.map((l) => normalizeLoc(l.name)));
    const declared = (enrollModalProgram.locations || []).filter((l) => activeLocNames.has(normalizeLoc(l)));
    if (declared.length > 0) return declared;
    // Fallback to active locations that actually have active batches for this program
    const fromBatches = Array.from(
      new Set(getActiveBatchesForProgram(enrollModalProgram).map((b) => b.center || b.location).filter(Boolean))
    );
    return fromBatches.filter((l) => activeLocNames.has(normalizeLoc(l)));
  }, [enrollModalProgram, activeLocations, allBatches]);

  const enrollBatchesAtLocation = useMemo(() => {
    if (!enrollModalProgram || !enrollForm.locationName) return [];
    return getActiveBatchesForProgram(enrollModalProgram, enrollForm.locationName);
  }, [enrollModalProgram, enrollForm.locationName, allBatches]);

  const enrollSelectedBatch = useMemo(
    () => enrollBatchesAtLocation.find((b) => b.id === enrollForm.batchId) || null,
    [enrollBatchesAtLocation, enrollForm.batchId]
  );

  const handleNextEnrollStep = () => {
    setEnrollError('');
    if (!enrollModalProgram) return;

    if (enrollStep === 1) {
      if (!enrollSelectedChild) {
        setEnrollError('Please select a child to continue.');
        return;
      }
      const ageCheck = doesChildSatisfyAge(enrollSelectedChild, enrollModalProgram);
      if (!ageCheck.eligible) {
        setEnrollError(ageCheck.reason);
        return;
      }
      const existingState = findExistingChildProgramState({
        childId: enrollSelectedChild.id,
        programId: enrollModalProgram.id,
        programName: enrollModalProgram.name,
        enrollmentRequests,
        confirmedEnrollments,
        student: enrollSelectedChild,
      });
      if (existingState.exists) {
        setEnrollError(
          existingState.type === 'Enrolled'
            ? `${enrollSelectedChild.name} is already enrolled in ${enrollModalProgram.name}.`
            : `${enrollSelectedChild.name} already has a pending enrollment request for ${enrollModalProgram.name}.`
        );
        return;
      }
      setEnrollStep(2);
    } else if (enrollStep === 2) {
      if (!enrollForm.locationName) {
        setEnrollError('Please choose an available academy location.');
        return;
      }
      if (enrollBatchesAtLocation.length === 0) {
        setEnrollError(`No active training batches are currently open at ${enrollForm.locationName}.`);
        return;
      }
      // Auto-pick first batch with seats if none selected
      if (!enrollForm.batchId || !enrollBatchesAtLocation.some((b) => b.id === enrollForm.batchId)) {
        const firstOpen = enrollBatchesAtLocation.find((b) => {
          const m = getBatchMetrics(b, { confirmedEnrollments, students: data.students || [] });
          return m.availableSeats > 0;
        });
        setEnrollForm((prev) => ({
          ...prev,
          batchId: (firstOpen || enrollBatchesAtLocation[0])?.id || '',
        }));
      }
      setEnrollStep(3);
    } else if (enrollStep === 3) {
      if (!enrollSelectedBatch) {
        setEnrollError('Please select a training batch.');
        return;
      }
      const metrics = getBatchMetrics(enrollSelectedBatch, {
        confirmedEnrollments,
        students: data.students || [],
      });
      if (metrics.availableSeats <= 0) {
        setEnrollError('The selected batch has reached full capacity. Please choose another batch.');
        return;
      }
      if (enrollSelectedChild) {
        const batchAgeCheck = doesChildSatisfyAge(enrollSelectedChild, enrollSelectedBatch);
        if (!batchAgeCheck.eligible) {
          setEnrollError(batchAgeCheck.reason);
          return;
        }
      }
      setEnrollStep(4);
    } else if (enrollStep === 4) {
      setEnrollStep(5);
    }
  };

  const handleSubmitEnrollmentRequest = () => {
    setEnrollError('');
    if (!enrollModalProgram || !enrollSelectedChild || !enrollForm.locationName || !enrollForm.batchId) {
      setEnrollError('Incomplete enrollment details.');
      return;
    }
    const res = submitProgramEnrollmentRequest({
      childId: enrollSelectedChild.id,
      programId: enrollModalProgram.id,
      locationName: enrollForm.locationName,
      batchId: enrollForm.batchId,
      notes: enrollForm.notes.trim(),
    });
    if (!res?.success) {
      setEnrollError(res?.error || 'Could not submit enrollment request.');
      return;
    }
    setEnrollConfirmation(res.request);
    setEnrollStep(6);
  };

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="bg-[#172B50] text-white rounded-2xl p-6 sm:p-7 border border-[#172B50] shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F4510B] text-white text-xs font-extrabold tracking-wide uppercase mb-3">
              <Award className="w-3.5 h-3.5" /> Little Spartans Programs
            </span>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Academy Programs &amp; Enrollments
            </h1>
            <p className="text-sm text-slate-300 mt-1.5 max-w-2xl">
              View confirmed programs for each of your children, inspect live batch schedules and Admin-approved progress, or request enrollment into open academy programs.
            </p>
          </div>

          {/* Child Selector (Isolated per Child & Parent) */}
          {myChildren.length > 0 && (
            <div className="bg-white text-[#172B50] rounded-2xl p-3.5 border border-[#F5D5B8] min-w-[260px]">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                Viewing Programs For Child
              </p>
              <div className="flex flex-wrap gap-1.5">
                {myChildren.map((child) => {
                  const selected = effectiveChild?.id === child.id;
                  return (
                    <button
                      key={child.id}
                      type="button"
                      onClick={() => onSelectChild && onSelectChild(child.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                        selected
                          ? 'bg-[#F4510B] text-white border-[#F4510B]'
                          : 'bg-[#FFF4E8] text-[#172B50] border-[#F5D5B8] hover:bg-orange-100'
                      }`}
                    >
                      {child.name} {child.age ? `(${child.age}y)` : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Two Primary Navigation Tabs */}
        <div className="mt-6 pt-5 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPrimaryTab('enrolled')}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
                primaryTab === 'enrolled'
                  ? 'bg-[#F4510B] text-white'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              1. My Enrolled Programs
              <span className="px-2 py-0.5 rounded-full bg-white text-[#172B50] text-[11px] font-black">
                {childConfirmedEnrollments.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPrimaryTab('explore')}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
                primaryTab === 'explore'
                  ? 'bg-[#F4510B] text-white'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              2. Explore All Programs
              <span className="px-2 py-0.5 rounded-full bg-white text-[#172B50] text-[11px] font-black">
                {activeCatalogPrograms.length}
              </span>
            </button>
          </div>

          {childRequests.filter((r) => isPendingReqStatus(r.status)).length > 0 && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400/20 border border-amber-300/40 text-amber-100 text-xs font-bold">
              <ClipboardList className="w-3.5 h-3.5" />
              {childRequests.filter((r) => isPendingReqStatus(r.status)).length} Pending Enrollment Request(s)
            </span>
          )}
        </div>
      </div>

      {/* ============================================================
          TAB 1: MY ENROLLED PROGRAMS (Confirmed Enrollments Only)
         ============================================================ */}
      {primaryTab === 'enrolled' && (
        <div className="space-y-6">
          {!effectiveChild ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
              <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h3 className="text-lg font-extrabold text-[#172B50]">No child profile linked</h3>
              <p className="text-xs text-slate-500 mt-1">Please contact academy administration to link your child profile.</p>
            </div>
          ) : (
            <>
              {childConfirmedEnrollments.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#F5D5B8] p-10 text-center space-y-3">
                  <Award className="w-11 h-11 text-[#F4510B] mx-auto" />
                  <h3 className="text-lg font-extrabold text-[#172B50]">
                    No Confirmed Program Enrollments for {effectiveChild.name}
                  </h3>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    Confirmed enrollments appear here once an Admin approves a request or assigns {effectiveChild.name} to a training batch. Explore active academy programs below to request enrollment.
                  </p>
                  <button
                    type="button"
                    onClick={() => setPrimaryTab('explore')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#F4510B] hover:bg-orange-600 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Explore All Programs <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left: Confirmed Enrollment Cards */}
                  <div className="lg:col-span-5 space-y-3">
                    {childConfirmedEnrollments.map((enr) => {
                      const key = enr.enrollmentId || `${enr.programId}-${enr.batchId}`;
                      const isSelected =
                        (selectedEnrollment?.enrollmentId ||
                          `${selectedEnrollment?.programId}-${selectedEnrollment?.batchId}`) === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setSelectedEnrollmentKey(key);
                            setDetailSubTab('overview');
                          }}
                          className={`w-full text-left bg-white rounded-2xl border p-4 transition-all cursor-pointer ${
                            isSelected
                              ? 'border-[#F4510B] ring-2 ring-[#F4510B]/20 shadow-sm'
                              : 'border-slate-200 hover:border-[#F5D5B8]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-[10px] font-bold uppercase tracking-wider text-[#F4510B]">
                                {enr.category}
                              </span>
                              <h3 className="text-base font-extrabold text-[#172B50] mt-0.5">
                                {enr.programName}
                              </h3>
                            </div>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${
                                CONFIRMED_BADGE_STYLES[enr.status] || 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {enr.status}
                            </span>
                          </div>

                          <div className="mt-3 space-y-1.5 text-xs text-slate-600">
                            <p className="flex items-center gap-1.5 font-semibold text-[#172B50]">
                              <Users className="w-3.5 h-3.5 text-[#F4510B]" /> Batch: {enr.batchName}
                            </p>
                            <p className="flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-[#F4510B]" /> {enr.locationName}
                            </p>
                            <p className="flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-[#F4510B]" /> {enr.availableDays} • {enr.startTime} - {enr.endTime}
                            </p>
                            <p className="text-[11px] text-slate-500 pt-1">
                              Coach: <strong className="text-[#172B50]">{enr.coachName}</strong>
                              {enr.confirmationDate ? ` • Confirmed ${enr.confirmationDate}` : ''}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Right Sticky Details Panel: Program Overview | Schedule | Progress */}
                  {selectedEnrollment && (
                    <div className="lg:col-span-7 bg-white rounded-2xl border border-[#F5D5B8] overflow-hidden shadow-xs">
                      <div className="bg-[#FFF4E8] px-6 py-4 border-b border-[#F5D5B8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#F4510B]">
                            {selectedEnrollment.category} • {selectedEnrollment.ageGroup}
                          </span>
                          <h2 className="text-xl font-black text-[#172B50] mt-0.5">
                            {selectedEnrollment.programName}
                          </h2>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Enrolled Child: <strong className="text-[#172B50]">{effectiveChild.name}</strong> • {selectedEnrollment.batchName}
                          </p>
                        </div>
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-extrabold border self-start ${
                            CONFIRMED_BADGE_STYLES[selectedEnrollment.status] || 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {selectedEnrollment.status}
                        </span>
                      </div>

                      {/* Sub Tabs */}
                      <div className="px-6 pt-3 border-b border-slate-100 flex items-center gap-2 overflow-x-auto">
                        {[
                          { id: 'overview', label: 'Program Overview', icon: BookOpen },
                          { id: 'schedule', label: 'Schedule', icon: Calendar },
                          { id: 'progress', label: 'Progress', icon: TrendingUp },
                        ].map((tab) => {
                          const Icon = tab.icon;
                          const active = detailSubTab === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setDetailSubTab(tab.id)}
                              className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-extrabold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                                active
                                  ? 'border-[#F4510B] text-[#F4510B]'
                                  : 'border-transparent text-slate-500 hover:text-[#172B50]'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" /> {tab.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="p-6 space-y-5 text-sm">
                        {detailSubTab === 'overview' && (
                          <>
                            <div>
                              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-1.5">
                                Curriculum Overview
                              </h4>
                              <p className="text-slate-700 leading-relaxed">
                                {selectedEnrollment.description ||
                                  'Structured coaching curriculum curated by Little Spartans academy directors.'}
                              </p>
                            </div>

                            {selectedEnrollment.highlights?.length > 0 && (
                              <div>
                                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                                  Program Highlights
                                </h4>
                                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  {selectedEnrollment.highlights.map((item, idx) => (
                                    <li
                                      key={idx}
                                      className="flex items-start gap-2 bg-[#FFF4E8] p-2.5 rounded-xl border border-[#F5D5B8] text-xs font-semibold text-[#172B50]"
                                    >
                                      <CheckCircle2 className="w-4 h-4 text-[#F4510B] shrink-0 mt-0.5" />
                                      <span>{item}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {selectedEnrollment.objectives?.length > 0 && (
                              <div>
                                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                                  Learning Objectives
                                </h4>
                                <ul className="space-y-1.5">
                                  {selectedEnrollment.objectives.map((obj, idx) => (
                                    <li key={idx} className="flex items-start gap-2 text-xs text-slate-700">
                                      <Target className="w-3.5 h-3.5 text-[#F4510B] shrink-0 mt-0.5" />
                                      <span>{obj}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
                              <div className="bg-slate-50 rounded-xl p-3">
                                <span className="text-[10px] font-bold uppercase text-slate-400 block">Location</span>
                                <span className="font-bold text-[#172B50]">{selectedEnrollment.locationName}</span>
                              </div>
                              <div className="bg-slate-50 rounded-xl p-3">
                                <span className="text-[10px] font-bold uppercase text-slate-400 block">Coach</span>
                                <span className="font-bold text-[#172B50]">{selectedEnrollment.coachName}</span>
                              </div>
                              <div className="bg-slate-50 rounded-xl p-3">
                                <span className="text-[10px] font-bold uppercase text-slate-400 block">Duration</span>
                                <span className="font-bold text-[#172B50]">{selectedEnrollment.duration}</span>
                              </div>
                            </div>
                          </>
                        )}

                        {detailSubTab === 'schedule' && (
                          <div className="space-y-4">
                            <div className="bg-[#FFF4E8] rounded-xl p-4 border border-[#F5D5B8]">
                              <p className="text-xs font-bold uppercase text-[#F4510B]">Regular Batch Cadence</p>
                              <p className="text-base font-extrabold text-[#172B50] mt-1">
                                {selectedEnrollment.availableDays} • {selectedEnrollment.startTime} – {selectedEnrollment.endTime}
                              </p>
                              <p className="text-xs text-slate-600 mt-1">
                                Centre: {selectedEnrollment.locationName} • Coach: {selectedEnrollment.coachName}
                              </p>
                            </div>

                            <div>
                              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                                Live Scheduled Sessions
                              </h4>
                              {selectedEnrollmentSchedules.length === 0 ? (
                                <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-4">
                                  No upcoming individual session entries are published yet for this batch; regular batch days above apply.
                                </p>
                              ) : (
                                <div className="space-y-2">
                                  {selectedEnrollmentSchedules.map((sch) => (
                                    <div
                                      key={sch.id}
                                      className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-white text-xs"
                                    >
                                      <div>
                                        <p className="font-bold text-[#172B50]">
                                          {sch.date || sch.day || 'Scheduled Session'} • {sch.startTime || sch.timing || selectedEnrollment.startTime}
                                        </p>
                                        <p className="text-slate-500 mt-0.5">
                                          {sch.location || sch.center || selectedEnrollment.locationName} • Coach: {sch.coach || selectedEnrollment.coachName}
                                        </p>
                                      </div>
                                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[11px]">
                                        {sch.status || 'Scheduled'}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {detailSubTab === 'progress' && (
                          <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-3">
                              <div className="bg-[#FFF4E8] rounded-xl p-4 border border-[#F5D5B8]">
                                <p className="text-[11px] font-bold uppercase text-slate-500">Approved Attendance</p>
                                <p className="text-2xl font-black text-[#172B50] mt-1">
                                  {selectedChildProgress.attendancePresent} / {selectedChildProgress.attendanceTotal}
                                </p>
                                <p className="text-[11px] text-slate-500 mt-0.5">Admin-approved sessions only</p>
                              </div>
                              <div className="bg-emerald-50 rounded-xl p-4 border border-emerald-200">
                                <p className="text-[11px] font-bold uppercase text-emerald-700">Published Evaluations</p>
                                <p className="text-2xl font-black text-emerald-700 mt-1">
                                  {selectedChildProgress.approvedEvaluations.length}
                                </p>
                                <p className="text-[11px] text-emerald-700/80 mt-0.5">Verified by academy Admin</p>
                              </div>
                            </div>

                            {selectedChildProgress.approvedEvaluations.length === 0 ? (
                              <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-4">
                                No Admin-approved skill evaluations are published for {effectiveChild.name} in {selectedEnrollment.programName} yet.
                              </p>
                            ) : (
                              <div className="space-y-2.5">
                                {selectedChildProgress.approvedEvaluations.map((ev) => (
                                  <div key={ev.id} className="rounded-xl border border-slate-200 p-3.5 bg-white">
                                    <div className="flex items-center justify-between text-xs">
                                      <span className="font-extrabold text-[#172B50]">
                                        {ev.term || ev.period || 'Assessment'} — {ev.date || ''}
                                      </span>
                                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                                        Approved
                                      </span>
                                    </div>
                                    {ev.parentVisibleFeedback && (
                                      <p className="text-xs text-slate-600 mt-1.5">{ev.parentVisibleFeedback}</p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            {onNavigateView && (
                              <button
                                type="button"
                                onClick={() => onNavigateView('attendance')}
                                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#F4510B] hover:underline cursor-pointer"
                              >
                                Open full child Attendance &amp; Progress logs <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Child's Pending / Rejected Requests Section (Clearly Separated from Confirmed Enrollments) */}
              {childRequests.length > 0 && (
                <div className="bg-white rounded-2xl border border-[#F5D5B8] p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-extrabold text-[#172B50]">
                        Enrollment Requests for {effectiveChild.name}
                      </h3>
                      <p className="text-xs text-slate-500">
                        Pending requests await Admin confirmation before becoming active enrolled programs.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {childRequests.map((req) => (
                      <div
                        key={req.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-500">{req.id}</span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-bold border ${
                              REQUEST_BADGE_STYLES[req.status] || 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {req.status}
                          </span>
                        </div>
                        <p className="text-sm font-extrabold text-[#172B50]">{req.programName}</p>
                        <p className="text-slate-600">
                          {req.locationName} • Batch: {req.assignedBatchName || req.preferredBatchName || req.preferredBatchId || req.batchName || req.batchId} • Requested {req.requestDate}
                        </p>
                        {req.status === ENROLLMENT_REQUEST_STATUSES.REJECTED && req.rejectionReason && (
                          <div className="bg-rose-50 border border-rose-200 rounded-lg p-2.5 text-rose-800">
                            <strong>Reason:</strong> {req.rejectionReason}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ============================================================
          TAB 2: EXPLORE ALL PROGRAMS (Active Admin Programs Only)
         ============================================================ */}
      {primaryTab === 'explore' && (
        <div className="space-y-5">
          {/* Explore Filters Bar */}
          <div className="bg-white rounded-2xl border border-[#F5D5B8] p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search sports, programs, or academy locations..."
                className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#F4510B]"
              />
            </div>

            <AppSelect
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2.5 text-xs font-bold rounded-xl border border-slate-200 bg-white text-[#172B50]"
            >
              <option value="All">All Categories</option>
              {PROGRAM_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </AppSelect>

            <AppSelect
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="px-3 py-2.5 text-xs font-bold rounded-xl border border-slate-200 bg-white text-[#172B50]"
            >
              <option value="All">All Locations</option>
              {activeLocations.map((loc) => (
                <option key={loc.id} value={loc.name}>
                  {loc.name}
                </option>
              ))}
            </AppSelect>

            <AppSelect
              value={skillFilter}
              onChange={(e) => setSkillFilter(e.target.value)}
              className="px-3 py-2.5 text-xs font-bold rounded-xl border border-slate-200 bg-white text-[#172B50]"
            >
              <option value="All">All Skill Levels</option>
              {SKILL_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </AppSelect>

            <AppSelect
              value={availabilityFilter}
              onChange={(e) => setAvailabilityFilter(e.target.value)}
              className="px-3 py-2.5 text-xs font-bold rounded-xl border border-slate-200 bg-white text-[#172B50]"
            >
              <option value="All">All Availability</option>
              <option value="seats">Open Seats Available</option>
              {effectiveChild && (
                <option value="age_match">Suitable for {effectiveChild.name}</option>
              )}
            </AppSelect>
          </div>

          {filteredExplorePrograms.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 py-14 px-6 text-center">
              <Award className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-base font-bold text-[#172B50]">No active programs match your filters</p>
              <p className="text-xs text-slate-500 mt-1">Try broadening location, category, or availability filters.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredExplorePrograms.map((prog) => {
                const progActiveBatches = getActiveBatchesForProgram(
                  prog,
                  locationFilter !== 'All' ? locationFilter : null
                );
                const openSeatsTotal = progActiveBatches.reduce((sum, b) => {
                  const m = getBatchMetrics(b, { confirmedEnrollments, students: data.students || [] });
                  return sum + m.availableSeats;
                }, 0);
                const childState = effectiveChild
                  ? findExistingChildProgramState({
                      childId: effectiveChild.id,
                      programId: prog.id,
                      programName: prog.name,
                      enrollmentRequests,
                      confirmedEnrollments,
                      student: effectiveChild,
                    })
                  : { exists: false };

                return (
                  <div
                    key={prog.id}
                    className="bg-white rounded-2xl border border-[#F5D5B8] overflow-hidden flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
                  >
                    <div>
                      <div className="relative h-40 bg-[#172B50] overflow-hidden">
                        {prog.coverImage ? (
                          <img src={prog.coverImage} alt={prog.name} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-[#172B50] via-[#223e70] to-[#F4510B] flex items-center justify-center p-4">
                            <Award className="w-10 h-10 text-white/80" />
                          </div>
                        )}
                        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-white text-[#172B50] text-[11px] font-extrabold">
                          {prog.category}
                        </span>
                        {childState.exists && (
                          <span
                            className={`absolute top-3 right-3 px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                              childState.type === 'Enrolled'
                                ? 'bg-emerald-500 text-white'
                                : 'bg-amber-400 text-[#172B50]'
                            }`}
                          >
                            {childState.type === 'Enrolled' ? 'Enrolled' : 'Pending Request'}
                          </span>
                        )}
                      </div>

                      <div className="p-5 space-y-3">
                        <div>
                          <div className="flex items-center justify-between text-[11px] font-bold text-[#F4510B]">
                            <span>{prog.skillLevel}</span>
                            <span>{prog.programType}</span>
                          </div>
                          <h3 className="text-lg font-extrabold text-[#172B50] mt-0.5">{prog.name}</h3>
                          <p className="text-xs text-slate-600 mt-1 line-clamp-2">{prog.description}</p>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="bg-[#FFF4E8] rounded-xl p-2.5 border border-[#F5D5B8]">
                            <span className="text-[10px] font-bold uppercase text-slate-500 block">Age Group</span>
                            <span className="font-bold text-[#172B50]">
                              {prog.minAge}–{prog.maxAge} yrs
                            </span>
                          </div>
                          <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200">
                            <span className="text-[10px] font-bold uppercase text-slate-500 block">Availability</span>
                            <span className="font-bold text-emerald-700">
                              {progActiveBatches.length} Batches • {openSeatsTotal} Seats
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {(prog.locations || [])
                            .filter((locName) =>
                              activeLocations.some((l) => normalizeLoc(l.name) === normalizeLoc(locName))
                            )
                            .map((locName) => (
                              <span
                                key={locName}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-orange-50 text-[#172B50] border border-[#F5D5B8] text-[11px] font-bold"
                              >
                                <MapPin className="w-3 h-3 text-[#F4510B]" /> {locName}
                              </span>
                            ))}
                        </div>
                      </div>
                    </div>

                    <div className="px-5 py-3.5 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setViewProgramModal(prog)}
                        className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#172B50] text-[#172B50] text-xs font-bold cursor-pointer"
                      >
                        View Details
                      </button>

                      <button
                        type="button"
                        disabled={childState.exists}
                        onClick={() => openEnrollmentFlow(prog)}
                        className={`px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-colors ${
                          childState.exists
                            ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                            : 'bg-[#F4510B] hover:bg-orange-600 text-white'
                        }`}
                      >
                        {childState.type === 'Enrolled'
                          ? 'Already Enrolled'
                          : childState.type === 'Pending Admin Approval'
                          ? 'Request Pending'
                          : 'Request Enrollment'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============================================================
          VIEW PROGRAM DETAILS MODAL
         ============================================================ */}
      {viewProgramModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-md p-4">
          <div className="bg-white rounded-2xl border border-[#F5D5B8] max-w-2xl w-full shadow-2xl overflow-hidden">
            <div className="bg-[#172B50] text-white px-6 py-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-orange-300">
                  {viewProgramModal.category} • {viewProgramModal.skillLevel}
                </p>
                <h3 className="text-xl font-black">{viewProgramModal.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setViewProgramModal(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto text-sm">
              <p className="text-slate-700 leading-relaxed">{viewProgramModal.description}</p>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="bg-[#FFF4E8] rounded-xl p-3 border border-[#F5D5B8]">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Age Eligibility</span>
                  <span className="font-bold text-[#172B50]">
                    {viewProgramModal.minAge}–{viewProgramModal.maxAge} yrs
                  </span>
                </div>
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Duration</span>
                  <span className="font-bold text-[#172B50]">{viewProgramModal.duration}</span>
                </div>
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Format</span>
                  <span className="font-bold text-[#172B50]">{viewProgramModal.programType}</span>
                </div>
              </div>

              {viewProgramModal.highlights?.length > 0 && (
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                    Program Highlights
                  </h4>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {viewProgramModal.highlights.map((h, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs text-[#172B50] font-semibold">
                        <CheckCircle2 className="w-4 h-4 text-[#F4510B] shrink-0 mt-0.5" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {viewProgramModal.objectives?.length > 0 && (
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                    Program Objectives
                  </h4>
                  <ul className="space-y-1.5">
                    {viewProgramModal.objectives.map((o, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs text-slate-700">
                        <Target className="w-3.5 h-3.5 text-[#F4510B] shrink-0 mt-0.5" />
                        <span>{o}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                  Active Training Batches &amp; Seat Availability
                </h4>
                {(() => {
                  const activeBatches = getActiveBatchesForProgram(viewProgramModal);
                  if (activeBatches.length === 0) {
                    return (
                      <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-4">
                        No active batches scheduled yet for this program.
                      </p>
                    );
                  }
                  return (
                    <div className="space-y-2">
                      {activeBatches.map((b) => {
                        const m = getBatchMetrics(b, { confirmedEnrollments, students: data.students || [] });
                        return (
                          <div
                            key={b.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs"
                          >
                            <div>
                              <p className="font-extrabold text-[#172B50]">{b.name}</p>
                              <p className="text-slate-600 mt-0.5">
                                {b.center || b.location} • {b.schedule || b.timing}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                Coach: {b.coach || 'Assigned Coach'} • Age: {b.ageGroup || viewProgramModal.ageGroup}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <span
                                className={`font-extrabold ${
                                  m.availableSeats > 0 ? 'text-emerald-700' : 'text-rose-600'
                                }`}
                              >
                                {m.availableSeats > 0 ? `${m.availableSeats} seats left` : 'Batch Full'}
                              </span>
                              {m.availableSeats > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const targetProg = viewProgramModal;
                                    setViewProgramModal(null);
                                    openEnrollmentFlow(targetProg, b);
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-[#F4510B] text-white font-bold hover:bg-orange-600 cursor-pointer"
                                >
                                  Select Batch
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setViewProgramModal(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#172B50] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetProg = viewProgramModal;
                  setViewProgramModal(null);
                  openEnrollmentFlow(targetProg);
                }}
                className="px-4 py-2 rounded-xl bg-[#F4510B] hover:bg-orange-600 text-white text-xs font-extrabold cursor-pointer"
              >
                Request Enrollment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          6-STEP ENROLLMENT REQUEST WORKFLOW MODAL
         ============================================================ */}
      {enrollModalProgram && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-md p-4">
          <div className="bg-white rounded-2xl border border-[#F5D5B8] max-w-xl w-full shadow-2xl overflow-hidden">
            <div className="bg-[#172B50] text-white px-6 py-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-orange-300">
                  Step {enrollStep} of 6 • Program Enrollment Request
                </p>
                <h3 className="text-lg font-extrabold">{enrollModalProgram.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setEnrollModalProgram(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Step Progress Indicator */}
            <div className="px-6 py-2.5 bg-[#FFF4E8] border-b border-[#F5D5B8] flex items-center gap-1.5">
              {[1, 2, 3, 4, 5, 6].map((st) => (
                <div
                  key={st}
                  className={`h-1.5 flex-1 rounded-full ${
                    st <= enrollStep ? 'bg-[#F4510B]' : 'bg-[#F5D5B8]'
                  }`}
                />
              ))}
            </div>

            <div className="p-6 space-y-4 max-h-[68vh] overflow-y-auto text-sm">
              {enrollError && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{enrollError}</span>
                </div>
              )}

              {/* STEP 1: SELECT CHILD */}
              {enrollStep === 1 && (
                <div className="space-y-3">
                  <h4 className="font-extrabold text-[#172B50]">Step 1: Select Child</h4>
                  <p className="text-xs text-slate-500">
                    Choose which child you are requesting enrollment for. Program eligibility: {enrollModalProgram.minAge}–{enrollModalProgram.maxAge} yrs.
                  </p>
                  {myChildren.length === 0 ? (
                    <p className="text-xs text-rose-600">No children linked to your parent profile.</p>
                  ) : (
                    <div className="space-y-2">
                      {myChildren.map((child) => {
                        const selected = enrollForm.childId === child.id;
                        const ageCheck = doesChildSatisfyAge(child, enrollModalProgram);
                        const existing = findExistingChildProgramState({
                          childId: child.id,
                          programId: enrollModalProgram.id,
                          programName: enrollModalProgram.name,
                          enrollmentRequests,
                          confirmedEnrollments,
                          student: child,
                        });
                        return (
                          <button
                            key={child.id}
                            type="button"
                            onClick={() => setEnrollForm((prev) => ({ ...prev, childId: child.id }))}
                            className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                              selected
                                ? 'bg-[#FFF4E8] border-[#F4510B]'
                                : 'bg-white border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <div>
                              <p className="font-bold text-[#172B50]">{child.name}</p>
                              <p className="text-xs text-slate-500">
                                {child.id} • Age {child.age ?? 'N/A'} • Centre: {child.center || 'Unassigned'}
                              </p>
                            </div>
                            <span
                              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                                existing.exists
                                  ? 'bg-amber-50 text-amber-700'
                                  : ageCheck.eligible
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {existing.exists
                                ? existing.type === 'enrolled'
                                  ? 'Already Enrolled'
                                  : 'Pending Request'
                                : ageCheck.eligible
                                ? 'Age Eligible'
                                : 'Age Mismatch'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* STEP 2: SELECT ACADEMY LOCATION */}
              {enrollStep === 2 && (
                <div className="space-y-3">
                  <h4 className="font-extrabold text-[#172B50]">Step 2: Select Academy Location</h4>
                  <p className="text-xs text-slate-500">
                    Choose an active academy location offering {enrollModalProgram.name}.
                  </p>
                  <div className="space-y-2">
                    {enrollAvailableLocations.length === 0 ? (
                      <p className="text-xs text-rose-600">No active academy locations are open for this program right now.</p>
                    ) : (
                      enrollAvailableLocations.map((locName) => {
                        const selected = normalizeLoc(enrollForm.locationName) === normalizeLoc(locName);
                        const batchCount = getActiveBatchesForProgram(enrollModalProgram, locName).length;
                        return (
                          <button
                            key={locName}
                            type="button"
                            onClick={() =>
                              setEnrollForm((prev) => ({ ...prev, locationName: locName, batchId: '' }))
                            }
                            className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                              selected ? 'bg-[#FFF4E8] border-[#F4510B]' : 'bg-white border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <MapPin className="w-4 h-4 text-[#F4510B]" />
                              <span className="font-bold text-[#172B50]">{locName}</span>
                            </div>
                            <span className="text-xs font-bold text-slate-600">{batchCount} active batch(es)</span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* STEP 3: SELECT TRAINING BATCH */}
              {enrollStep === 3 && (
                <div className="space-y-3">
                  <h4 className="font-extrabold text-[#172B50]">Step 3: Select Training Batch</h4>
                  <p className="text-xs text-slate-500">
                    Active batches at {enrollForm.locationName}. Only batches with available seats can be requested.
                  </p>
                  <div className="space-y-2">
                    {enrollBatchesAtLocation.map((batch) => {
                      const metrics = getBatchMetrics(batch, {
                        confirmedEnrollments,
                        students: data.students || [],
                      });
                      const selected = enrollForm.batchId === batch.id;
                      const isFull = metrics.availableSeats <= 0;
                      return (
                        <button
                          key={batch.id}
                          type="button"
                          disabled={isFull}
                          onClick={() => setEnrollForm((prev) => ({ ...prev, batchId: batch.id }))}
                          className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-center justify-between ${
                            isFull
                              ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                              : selected
                              ? 'bg-[#FFF4E8] border-[#F4510B] cursor-pointer'
                              : 'bg-white border-slate-200 hover:bg-slate-50 cursor-pointer'
                          }`}
                        >
                          <div>
                            <p className="font-bold text-[#172B50]">{batch.name}</p>
                            <p className="text-xs text-slate-600 mt-0.5">{batch.schedule || batch.timing}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              Coach: {batch.coach || 'Assigned Coach'} • Level: {batch.level || enrollModalProgram.skillLevel}
                            </p>
                          </div>
                          <span
                            className={`text-xs font-extrabold ${
                              isFull ? 'text-rose-600' : 'text-emerald-700'
                            }`}
                          >
                            {isFull ? 'Full' : `${metrics.availableSeats} seats left`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STEP 4: PARENT CONTACT & NOTES */}
              {enrollStep === 4 && (
                <div className="space-y-3">
                  <h4 className="font-extrabold text-[#172B50]">Step 4: Confirm Parent Contact &amp; Notes</h4>
                  <div className="bg-[#FFF4E8] rounded-xl p-3.5 border border-[#F5D5B8] text-xs space-y-1.5">
                    <p className="font-bold text-[#172B50]">{parentProfile?.name || 'Parent Account'}</p>
                    <p className="text-slate-600 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#F4510B]" /> {parentProfile?.phone || '—'}
                    </p>
                    <p className="text-slate-600 flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-[#F4510B]" /> {parentProfile?.email || '—'}
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#172B50] mb-1">
                      Additional Notes for Academy Admin (Optional)
                    </label>
                    <textarea
                      rows={3}
                      value={enrollForm.notes}
                      onChange={(e) => setEnrollForm((prev) => ({ ...prev, notes: e.target.value }))}
                      placeholder="Share prior experience, medical notes, or timing preferences..."
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#F4510B]"
                    />
                  </div>
                </div>
              )}

              {/* STEP 5: REVIEW SUMMARY */}
              {enrollStep === 5 && (
                <div className="space-y-3">
                  <h4 className="font-extrabold text-[#172B50]">Step 5: Review &amp; Submit Request</h4>
                  <div className="rounded-xl border border-[#F5D5B8] bg-[#FFF4E8] p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Child</span>
                      <span className="font-bold text-[#172B50]">
                        {enrollSelectedChild?.name} ({enrollSelectedChild?.id})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Program</span>
                      <span className="font-bold text-[#172B50]">{enrollModalProgram.name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Location</span>
                      <span className="font-bold text-[#172B50]">{enrollForm.locationName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Preferred Batch</span>
                      <span className="font-bold text-[#172B50]">{enrollSelectedBatch?.name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Schedule</span>
                      <span className="font-bold text-[#172B50]">
                        {enrollSelectedBatch?.schedule || enrollSelectedBatch?.timing}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    Enrollment becomes confirmed only after Admin reviews batch availability and approves this request.
                  </p>
                </div>
              )}

              {/* STEP 6: CONFIRMATION */}
              {enrollStep === 6 && enrollConfirmation && (
                <div className="py-4 text-center space-y-3">
                  <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
                  <h4 className="text-lg font-black text-[#172B50]">Enrollment Request Submitted</h4>
                  <p className="text-xs text-slate-600">
                    Request ID <strong className="text-[#172B50]">{enrollConfirmation.id}</strong> is now{' '}
                    <strong className="text-amber-700">Pending Admin Approval</strong> for{' '}
                    <strong className="text-[#172B50]">{enrollConfirmation.childName}</strong>.
                  </p>
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
              {enrollStep < 6 ? (
                <>
                  <button
                    type="button"
                    onClick={() => (enrollStep === 1 ? setEnrollModalProgram(null) : setEnrollStep((s) => s - 1))}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#172B50] cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> {enrollStep === 1 ? 'Cancel' : 'Back'}
                  </button>

                  {enrollStep < 5 ? (
                    <button
                      type="button"
                      onClick={handleNextEnrollStep}
                      className="inline-flex items-center gap-1 px-5 py-2 rounded-xl bg-[#F4510B] hover:bg-orange-600 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Continue <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSubmitEnrollmentRequest}
                      className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Submit Enrollment Request
                    </button>
                  )}
                </>
              ) : (
                <div className="w-full flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEnrollModalProgram(null);
                      setPrimaryTab('enrolled');
                    }}
                    className="px-5 py-2 rounded-xl bg-[#172B50] text-white text-xs font-extrabold cursor-pointer"
                  >
                    View My Programs
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ParentProgramsModule;
