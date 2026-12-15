import React, { useMemo, useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar as CalendarIcon,
  CalendarDays,
  Clock,
  Plus,
  MapPin,
  Edit3,
  CheckCircle2,
  XCircle,
  AlertCircle,
  AlertTriangle,
  UserCheck,
  User,
  Users,
  ChevronLeft,
  ChevronRight,
  List,
  Columns,
  Upload,
  FileText,
  X,
  Paperclip,
  Download,
  Check,
  MoreVertical,
  Eye,
  Layers,
  ArrowLeftRight,
  RotateCw,
  Copy,
  CalendarCheck,
  Sparkles,
  Building,
} from 'lucide-react';
import { useSchedulePageApi } from '../../../features/programs/useSchedulePageApi';
import Modal from '../../../components/common/Modal';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON_FIRST_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function toYmd(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatSessionDate(ymd) {
  if (!ymd) return '';
  const d = new Date(`${ymd}T00:00:00`);
  if (isNaN(d.getTime())) return ymd;
  const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
  const dayNum = d.getDate();
  const monthName = d.toLocaleDateString('en-US', { month: 'short' });
  const year = d.getFullYear();
  return `${dayName}, ${dayNum} ${monthName} ${year}`;
}

function formatFullDayWeekday(ymd) {
  if (!ymd) return '';
  const d = new Date(`${ymd}T00:00:00`);
  if (isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
}

function getMondayOfWeek(ymd) {
  const d = new Date(`${ymd}T00:00:00`);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export default function ClassSchedulesPage() {
  const todayYmd = toYmd(new Date());

  // View Modes strictly: 'daily' | 'weekly' | 'calendar' | 'history' (Default: 'daily', 'all_schedules' completely removed)
  const [viewMode, setViewMode] = useState('daily');
  const [focusDate, setFocusDate] = useState(todayYmd);

  // Emergency Coach Replacement Drawer: the class whose drawer is open (its coach availability comes from the API).
  const [replacementDrawerSchedule, setReplacementDrawerSchedule] = useState(null);

  const {
    loadError,
    isSuperCoach,
    replacementAvailability,
    data,
    createClassSchedule,
    createRecurringClassSchedules,
    updateClassSchedule,
    cancelClassSchedule,
    completeClassSchedule,
    checkScheduleConflictLive,
    saveScheduleDayNote,
    duplicateDaySchedules,
    assignEmergencyCoachReplacement,
    assignFirstCoach,
    revokeEmergencyCoachReplacement,
    addToast,
  } = useSchedulePageApi(focusDate, replacementDrawerSchedule?.id || null);
  const activeLocations = data.locations.filter((l) => l.status === 'Active');

  // Reschedule Mode state for unified reschedule flow
  const [isRescheduleMode, setIsRescheduleMode] = useState(false);

  // Filters
  const [locationFilter, setLocationFilter] = useState('All');
  const [programFilter, setProgramFilter] = useState('All');
  const [coachFilter, setCoachFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  // Day Notes state for focusDate
  const [dayNoteText, setDayNoteText] = useState('');
  const [isNoteSaved, setIsNoteSaved] = useState(true);

  // Duplicate Day Modal State
  const [isDuplicateDayModalOpen, setIsDuplicateDayModalOpen] = useState(false);
  const [duplicateTargetDate, setDuplicateTargetDate] = useState('');

  // Copy From Another Day Modal State
  const [isCopyFromDayModalOpen, setIsCopyFromDayModalOpen] = useState(false);
  const [copySourceDate, setCopySourceDate] = useState('');

  // Three-dot action dropdown state
  const [activeDropdownScheduleId, setActiveDropdownScheduleId] = useState(null);
  const [dropdownCoords, setDropdownCoords] = useState({ top: 0, left: 0 });
  const dropdownRef = useRef(null);

  const openScheduleDropdown = (e, scheduleId) => {
    e.stopPropagation();
    if (activeDropdownScheduleId === scheduleId) {
      setActiveDropdownScheduleId(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 216;
    const menuHeight = 230;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

    const left = Math.max(8, Math.min(rect.right - menuWidth, vw - menuWidth - 8));
    const spaceBelow = vh - rect.bottom;
    const top = spaceBelow < menuHeight && rect.top > menuHeight
      ? Math.max(8, rect.top - menuHeight - 6)
      : Math.min(vh - menuHeight - 8, rect.bottom + 6);

    setDropdownCoords({ top, left });
    setActiveDropdownScheduleId(scheduleId);
  };

  // Synchronize Day Notes when focusDate or stored notes change
  useEffect(() => {
    const saved = (data.scheduleDayNotes && data.scheduleDayNotes[focusDate]) || '';
    setDayNoteText(saved);
    setIsNoteSaved(true);
  }, [focusDate, data.scheduleDayNotes]);

  // Close dropdown on click outside or escape
  useEffect(() => {
    function handleClickOutside(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setActiveDropdownScheduleId(null);
      }
    }
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setActiveDropdownScheduleId(null);
      }
    }
    if (activeDropdownScheduleId) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeDropdownScheduleId]);

  // Emergency Coach Replacement Drawer State (the open drawer is declared above, next to the API hook)
  const [replacementCoachId, setReplacementCoachId] = useState('');
  const [replacementReason, setReplacementReason] = useState('');
  const [replacementError, setReplacementError] = useState('');

  // View Class Modal State
  const [viewingClassSchedule, setViewingClassSchedule] = useState(null);

  // Revoke Replacement Modal State
  const [revokingSchedule, setRevokingSchedule] = useState(null);
  const [revokeReason, setRevokeReason] = useState('');

  // File Upload Ref
  const fileInputRef = useRef(null);

  // All Locations dynamically from Academy Centers and Locations
  const allFilterLocations = useMemo(() => {
    return data.locations.map((l) => l.name);
  }, [data.locations]);

  // Available Programs
  const availableProgramsList = useMemo(() => {
    return data.programs.map((p) => p.name);
  }, [data.programs]);

  // Create / Edit Modal State
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [scheduleForm, setScheduleForm] = useState({
    className: '',
    location: '',
    program: '',
    batch: '',
    batchId: '',
    startTime: '17:00',
    endTime: '18:00',
    timingDisplay: '5:00 PM – 6:00 PM',
    venue: '',
    weekdays: ['Sunday'],
    date: todayYmd,
    weekday: WEEKDAYS[new Date(`${todayYmd}T00:00:00`).getDay()] || 'Sunday',
    recurringWeeks: '1',
    coachId: '',
    coach2Id: '',
    programType: 'After School Program',
    capacity: '15',
    notes: '',
    attachment: null,
  });

  // Cancel Modal
  const [cancellingSchedule, setCancellingSchedule] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelGrantCredit, setCancelGrantCredit] = useState(false);
  // Moving a class (or a Super Coach swapping its coach) is a sensitive change: the server needs a reason.
  const [changeReason, setChangeReason] = useState('');

  // Available Venues for the selected Location
  const availableVenuesForLocation = useMemo(() => {
    const locLower = (scheduleForm.location || '').toLowerCase().trim();
    const locObj = (data.locations || []).find(
      (l) => (l.name || '').toLowerCase().trim() === locLower
    );
    if (locObj?.courts && Array.isArray(locObj.courts) && locObj.courts.length > 0) {
      return locObj.courts;
    }
    return [];
  }, [scheduleForm.location, data.locations]);

  // Dependent Batches for the selected Location
  const currentBatchesForLocation = useMemo(() => {
    const locLower = (scheduleForm.location || '').toLowerCase().trim();
    const fromClasses = (data.classes || [])
      .filter((c) => (c.center || c.location || '').toLowerCase().trim() === locLower)
      .map((c) => c.name);
    return fromClasses;
  }, [scheduleForm.location, data.classes]);

  // Available Coaches for the selected Location
  const availableCoachesForLocation = useMemo(() => {
    const locLower = (scheduleForm.location || '').toLowerCase().trim();
    const all = data.coaches || [];
    const matched = all.filter((c) => (c.center || '').toLowerCase().trim() === locLower);
    const others = all.filter((c) => (c.center || '').toLowerCase().trim() !== locLower);
    return [...matched, ...others];
  }, [scheduleForm.location, data.coaches]);

  // Eligible Replacement Coaches for the selected session: the server's view (approved leave, clashes, current coach).
  const replacementCoachOptions = useMemo(() => {
    if (!replacementDrawerSchedule) return [];
    const originalCoachId = replacementDrawerSchedule.coachId;
    return replacementAvailability.items.map((item) => {
      const coach = { id: item.coachId, name: item.name };
      let available = true;
      let reason = 'Available';
      if (item.coachId === originalCoachId || item.role) {
        available = false;
        reason = 'Original Primary Coach';
      } else if (item.onLeave) {
        available = false;
        reason = 'On Leave (Approved)';
      } else if (!item.free) {
        available = false;
        reason = 'Schedule Conflict (Busy)';
      }
      return { coach, available, reason };
    });
  }, [replacementDrawerSchedule, replacementAvailability.items]);

  // Only the Super Coach may assign coaches: the Admin sees the server's refusal in the drawer's error style.
  useEffect(() => {
    if (replacementDrawerSchedule && replacementAvailability.error) setReplacementError(replacementAvailability.error.message);
  }, [replacementDrawerSchedule, replacementAvailability.error]);

  const selectedReplacementCoachOption = useMemo(() => {
    if (!replacementCoachId) return null;
    return replacementCoachOptions.find((opt) => opt.coach.id === replacementCoachId) || null;
  }, [replacementCoachId, replacementCoachOptions]);

  const enrolledStudentsForViewingSchedule = useMemo(() => {
    if (!viewingClassSchedule) return [];
    return data.students.filter((st) => st.batchId === viewingClassSchedule.batchId);
  }, [viewingClassSchedule, data.students]);

  // A class with no coach yet gets its first one (no reason needed); otherwise this is a replacement.
  const isFirstAssignment = Boolean(replacementDrawerSchedule) && !replacementDrawerSchedule.assignmentId;
  const [assignWholeBatch, setAssignWholeBatch] = useState(false);
  useEffect(() => setAssignWholeBatch(false), [replacementDrawerSchedule]);

  const handleConfirmReplacement = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!replacementDrawerSchedule) return;
    if (!replacementCoachId) {
      setReplacementError(isFirstAssignment ? 'Please select a coach.' : 'Please select a replacement coach.');
      return;
    }
    if (!isFirstAssignment && !replacementReason.trim()) {
      setReplacementError('Reason for replacement is mandatory.');
      return;
    }

    const selectedOption = replacementCoachOptions.find(
      (opt) => opt.coach.id === replacementCoachId
    );
    if (!selectedOption || !selectedOption.available) {
      setReplacementError(
        selectedOption?.reason || 'Selected coach is unavailable for this session.'
      );
      return;
    }

    const res = isFirstAssignment
      ? await assignFirstCoach(replacementDrawerSchedule.id, replacementCoachId, { wholeBatch: assignWholeBatch })
      : await assignEmergencyCoachReplacement(replacementDrawerSchedule.id, {
          replacementCoachId,
          replacementCoachName: selectedOption.coach.name,
          replacementCoachAvatar: selectedOption.coach.avatar || null,
          reason: replacementReason.trim(),
        });

    if (res.success) {
      setReplacementDrawerSchedule(null);
      setReplacementCoachId('');
      setReplacementReason('');
      setReplacementError('');
    } else {
      setReplacementError(res.error || 'Failed to assign replacement.');
    }
  };

  const handleConfirmRevoke = () => {
    if (!revokingSchedule) return;
    revokeEmergencyCoachReplacement(revokingSchedule, revokeReason);
    setRevokingSchedule(null);
    setRevokeReason('');
  };

  // Filtered schedules across all criteria
  const filteredSchedules = useMemo(() => {
    return (data.classSchedules || [])
      .filter((sch) => {
        const matchesLoc = locationFilter === 'All' || sch.location === locationFilter;
        const matchesProg = programFilter === 'All' || sch.program === programFilter;
        const matchesCoach =
          coachFilter === 'All' ||
          sch.coachId === coachFilter ||
          (sch.additionalCoaches || []).some((ac) => ac.coachId === coachFilter);
        const matchesStatus =
          statusFilter === 'All'
            ? true
            : statusFilter === 'Replacement'
            ? sch.replacement && sch.replacement.status === 'Active'
            : sch.status === statusFilter;
        return matchesLoc && matchesProg && matchesCoach && matchesStatus;
      })
      .sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
  }, [data.classSchedules, locationFilter, programFilter, coachFilter, statusFilter]);

  // Live conflict evaluation in form
  const formConflict = useMemo(() => {
    if (!isScheduleModalOpen) return { hasConflict: false };
    const coachObj = (data.coaches || []).find((c) => c.id === scheduleForm.coachId);
    const coach2Obj = (data.coaches || []).find((c) => c.id === scheduleForm.coach2Id);
    const additionalCoaches = coach2Obj
      ? [{ coachId: coach2Obj.id, coachName: coach2Obj.name }]
      : [];
    return checkScheduleConflictLive(
      {
        location: scheduleForm.location,
        coachId: scheduleForm.coachId,
        coachName: coachObj?.name || '',
        additionalCoaches,
        date: scheduleForm.date,
        startTime: scheduleForm.startTime,
        endTime: scheduleForm.endTime,
        venue: scheduleForm.venue,
        batch: scheduleForm.batch,
        program: scheduleForm.program,
      },
      editingSchedule?.id || null
    );
  }, [isScheduleModalOpen, scheduleForm, data.coaches, checkScheduleConflictLive, editingSchedule]);

  const openCreateModal = (presetDate = focusDate) => {
    setIsRescheduleMode(false);
    const weekday = WEEKDAYS[new Date(`${presetDate}T00:00:00`).getDay()];
    const first = data.classes[0];
    const defaultLoc = first?.center || allFilterLocations[0] || '';
    const defaultProg = first?.program || availableProgramsList[0] || '';
    const defaultBatch = first?.name || '';
    const locCoaches = (data.coaches || []).filter(
      (c) => (c.center || '').toLowerCase().trim() === defaultLoc.toLowerCase().trim()
    );
    const defaultCoachId = locCoaches[0]?.id || '';

    setEditingSchedule(null);
    setScheduleForm({
      className: `${defaultProg} - ${defaultBatch}`,
      location: defaultLoc,
      program: defaultProg,
      batch: defaultBatch,
      batchId: '',
      startTime: '17:00',
      endTime: '18:00',
      timingDisplay: '5:00 PM – 6:00 PM',
      venue: '',
      weekdays: [weekday || 'Sunday'],
      date: presetDate,
      weekday: weekday || 'Sunday',
      recurringWeeks: '1',
      coachId: defaultCoachId,
      coach2Id: '',
      capacity: '15',
      notes: '',
      attachment: null,
    });
    setChangeReason('');
    setIsScheduleModalOpen(true);
  };

  const openEditModal = (sch) => {
    setIsRescheduleMode(false);
    setEditingSchedule(sch);
    setScheduleForm({
      className: sch.className || sch.batch || '',
      location: sch.location || allFilterLocations[0] || '',
      program: sch.program || availableProgramsList[0] || '',
      batch: sch.batch || '',
      batchId: sch.batchId || '',
      startTime: sch.startTime || '17:00',
      endTime: sch.endTime || '18:00',
      timingDisplay: sch.timingDisplay || `${sch.startTime} – ${sch.endTime}`,
      venue: sch.venue || '',
      weekdays: [sch.weekday || 'Sunday'],
      date: sch.date || focusDate,
      weekday: sch.weekday || 'Sunday',
      recurringWeeks: '1',
      coachId: sch.coachId || '',
      coach2Id: sch.additionalCoaches?.[0]?.coachId || '',
      capacity: String(sch.capacity || 15),
      notes: sch.notes || '',
      attachment: sch.attachment || null,
    });
    setChangeReason('');
    setIsScheduleModalOpen(true);
  };

  const openRescheduleModal = (sch) => {
    setIsRescheduleMode(true);
    setEditingSchedule(sch);
    setScheduleForm({
      className: sch.className || sch.batch || '',
      location: sch.location || allFilterLocations[0] || '',
      program: sch.program || availableProgramsList[0] || '',
      batch: sch.batch || '',
      batchId: sch.batchId || '',
      startTime: sch.startTime || '17:00',
      endTime: sch.endTime || '18:00',
      timingDisplay: sch.timingDisplay || `${sch.startTime} – ${sch.endTime}`,
      venue: sch.venue || '',
      weekdays: [sch.weekday || 'Sunday'],
      date: sch.date || focusDate,
      weekday: sch.weekday || 'Sunday',
      recurringWeeks: '1',
      coachId: sch.coachId || '',
      coach2Id: sch.additionalCoaches?.[0]?.coachId || '',
      capacity: String(sch.capacity || 15),
      notes: sch.notes ? `[Rescheduled] ${sch.notes}` : 'Rescheduled session time/venue.',
      attachment: sch.attachment || null,
    });
    setChangeReason('');
    setIsScheduleModalOpen(true);
  };

  const handleLocationChange = (newLoc) => {
    const locLower = (newLoc || '').toLowerCase().trim();
    const locCoaches = (data.coaches || []).filter(
      (c) => (c.center || '').toLowerCase().trim() === locLower
    );
    const fromClasses = (data.classes || [])
      .filter((c) => (c.center || c.location || '').toLowerCase().trim() === locLower)
      .map((c) => c.name);
    const newBatch = fromClasses[0] || '';
    setScheduleForm((prev) => ({
      ...prev,
      location: newLoc,
      batch: newBatch,
      coachId: locCoaches[0]?.id || prev.coachId,
      className: `${prev.program} - ${newBatch}`,
    }));
  };

  const handleBatchChange = (newBatch) => {
    setScheduleForm((prev) => ({
      ...prev,
      batch: newBatch,
      className: `${prev.program} - ${newBatch}`,
    }));
  };

  const handleDateChange = (newDate) => {
    if (!newDate) return;
    const d = new Date(`${newDate}T00:00:00`);
    const dayName = WEEKDAYS[d.getDay()] || 'Sunday';
    setScheduleForm((prev) => ({
      ...prev,
      date: newDate,
      weekday: dayName,
      weekdays: [dayName],
    }));
  };

  const handleWeekdayClick = (dayName) => {
    setScheduleForm((prev) => {
      const exists = prev.weekdays.includes(dayName);
      const nextWeekdays = exists
        ? prev.weekdays.filter((d) => d !== dayName)
        : [...prev.weekdays, dayName];
      return {
        ...prev,
        weekdays: nextWeekdays.length > 0 ? nextWeekdays : [dayName],
      };
    });
  };

  const needsChangeReason = Boolean(
    editingSchedule &&
      (scheduleForm.date !== editingSchedule.date ||
        scheduleForm.startTime !== editingSchedule.startTime ||
        scheduleForm.endTime !== editingSchedule.endTime ||
        (isSuperCoach && editingSchedule.assignmentId && scheduleForm.coachId !== editingSchedule.coachId))
  );

  const handleSaveSchedule = async (e) => {
    e.preventDefault();

    if (formConflict.hasConflict) {
      addToast(formConflict.message, 'error');
      return;
    }

    const coachObj = (data.coaches || []).find((c) => c.id === scheduleForm.coachId);
    const coach2Obj = (data.coaches || []).find((c) => c.id === scheduleForm.coach2Id);
    const additionalCoaches = coach2Obj
      ? [{ coachId: coach2Obj.id, coachName: coach2Obj.name, coachAvatar: coach2Obj.avatar || null }]
      : [];

    const formatTime12h = (time24) => {
      if (!time24) return '';
      const [h, m] = time24.split(':').map(Number);
      const ampm = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 || 12;
      return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
    };

    const timingDisplay = `${formatTime12h(scheduleForm.startTime)} – ${formatTime12h(scheduleForm.endTime)}`;

    const payload = {
      className: scheduleForm.className || `${scheduleForm.program} (${scheduleForm.batch})`,
      location: scheduleForm.location,
      program: scheduleForm.program,
      batch: scheduleForm.batch,
      batchId: scheduleForm.batchId || '',
      date: scheduleForm.date,
      weekday: scheduleForm.weekday,
      startTime: scheduleForm.startTime,
      endTime: scheduleForm.endTime,
      timingDisplay,
      venue: scheduleForm.venue || '',
      capacity: parseInt(scheduleForm.capacity, 10) || 15,
      coachId: scheduleForm.coachId,
      coachName: coachObj?.name || 'Unassigned Coach',
      coachAvatar: coachObj?.avatar || null,
      additionalCoaches,
      notes: scheduleForm.notes,
      attachment: scheduleForm.attachment,
      recurringDays: scheduleForm.weekdays,
      weeks: parseInt(scheduleForm.recurringWeeks, 10) || 1,
    };

    if (editingSchedule) {
      const res = await updateClassSchedule(editingSchedule.id, { ...payload, reason: changeReason });
      if (res.success) {
        setIsScheduleModalOpen(false);
        setEditingSchedule(null);
      }
    } else if (payload.weeks > 1 || (payload.recurringDays && payload.recurringDays.length > 1)) {
      const res = await createRecurringClassSchedules(payload);
      if (res.success) {
        setIsScheduleModalOpen(false);
      }
    } else {
      const res = await createClassSchedule(payload);
      if (res.success) {
        setIsScheduleModalOpen(false);
      }
    }
  };

  // Week Dates for Weekly View (Monday - Sunday)
  const weekDates = useMemo(() => {
    const monday = getMondayOfWeek(focusDate);
    return Array.from({ length: 7 }, (_, i) => {
      const cur = new Date(monday);
      cur.setDate(monday.getDate() + i);
      const ymd = toYmd(cur);
      const dayName = MON_FIRST_DAYS[i];
      const dayNum = cur.getDate();
      const monthName = cur.toLocaleDateString('en-US', { month: 'short' });
      return {
        ymd,
        dayName,
        dayNum,
        monthName,
        label: `${dayNum} ${monthName}`,
        dateObj: cur,
      };
    });
  }, [focusDate]);

  // Calendar Month Cells for Calendar View
  const calendarDays = useMemo(() => {
    const d = new Date(`${focusDate}T00:00:00`);
    const year = d.getFullYear();
    const month = d.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);

    const firstWeekdayMon0 = (firstDay.getDay() + 6) % 7;
    const totalDays = lastDay.getDate();

    const cells = [];
    for (let i = 0; i < firstWeekdayMon0; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= totalDays; day++) {
      const cur = new Date(year, month, day);
      cells.push({
        dayNum: day,
        ymd: toYmd(cur),
        dateObj: cur,
      });
    }

    return {
      monthLabel: d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      cells,
    };
  }, [focusDate]);

  const shiftFocusDate = (deltaDays) => {
    const d = new Date(`${focusDate}T00:00:00`);
    d.setDate(d.getDate() + deltaDays);
    setFocusDate(toYmd(d));
  };

  const shiftMonth = (deltaMonths) => {
    const d = new Date(`${focusDate}T00:00:00`);
    d.setMonth(d.getMonth() + deltaMonths);
    setFocusDate(toYmd(d));
  };

  const renderStatusBadge = (status) => {
    switch (status) {
      case 'Completed':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'Cancelled':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'Updated':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      default:
        return 'bg-sky-50 text-sky-700 border-sky-200';
    }
  };

  // Sessions for the active focusDate
  const dailySchedules = useMemo(() => {
    return filteredSchedules
      .filter((s) => s.date === focusDate)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [filteredSchedules, focusDate]);

  // Today's Summary Counts for Daily View
  const todaySummary = useMemo(() => {
    const total = dailySchedules.length;
    const scheduled = dailySchedules.filter((s) => s.status === 'Scheduled' || s.status === 'Updated').length;
    const completed = dailySchedules.filter((s) => s.status === 'Completed').length;
    return { total, scheduled, completed };
  }, [dailySchedules]);

  // Save Notes for focusDate
  const handleSaveNote = () => {
    if (saveScheduleDayNote) {
      saveScheduleDayNote(focusDate, dayNoteText);
    }
    setIsNoteSaved(true);
  };

  // Duplicate Day handler
  const handleConfirmDuplicateDay = async () => {
    if (!duplicateTargetDate) {
      addToast('Please select a target date.', 'error');
      return;
    }
    if (duplicateDaySchedules) {
      const res = await duplicateDaySchedules(focusDate, duplicateTargetDate);
      if (res.success) {
        setIsDuplicateDayModalOpen(false);
        setDuplicateTargetDate('');
      }
    }
  };

  // Copy From Another Day handler
  const handleConfirmCopyFromDay = async () => {
    if (!copySourceDate) {
      addToast('Please select a source date.', 'error');
      return;
    }
    if (duplicateDaySchedules) {
      const res = await duplicateDaySchedules(copySourceDate, focusDate);
      if (res.success) {
        setIsCopyFromDayModalOpen(false);
        setCopySourceDate('');
      }
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {loadError && (
        <div className="px-4 py-3 rounded-xl border text-xs font-bold bg-rose-50 border-rose-200 text-rose-800">
          Could not load the class schedule: {loadError.message}
        </div>
      )}

      {/* 1. Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-[#172B5012] shadow-card">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F4510B]">
            <Clock className="w-3.5 h-3.5" /> Module 3 • Timetable, Venues &amp; Conflict Guard
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-[#172B50] tracking-tight mt-0.5">
            {viewMode === 'daily'
              ? 'Class Schedule – Daily View'
              : viewMode === 'weekly'
              ? 'Class Schedule – Weekly Timetable'
              : viewMode === 'calendar'
              ? 'Class Schedule – Monthly Calendar'
              : 'Emergency Coach Replacement Audit History'}
          </h2>
          <p className="text-xs text-[#172B50] opacity-70 mt-0.5">
            {viewMode === 'daily'
              ? 'View and manage all class sessions for a single day.'
              : viewMode === 'weekly'
              ? 'Schedule location-specific sessions by batch, weekday, date, time & court. Every change automatically syncs to Coach Portal.'
              : viewMode === 'calendar'
              ? 'Comprehensive monthly overview of scheduled academy sessions and venue occupancies.'
              : 'Historical audit trail of emergency coach substitutions, assignments, and attendance logs.'}
          </p>
        </div>

        {!isSuperCoach && (
        <button
          type="button"
          onClick={() => openCreateModal(focusDate)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F4510B] text-white text-xs font-black shadow-sm hover:bg-[#d84306] transition-all cursor-pointer self-start lg:self-auto"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          Schedule Class Session
        </button>
        )}
      </div>

      {/* 2. Navigation Switcher & Date Controls */}
      <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Navigation View Switcher (All Schedules completely removed; only 4 options) */}
          <div className="flex items-center gap-1 bg-[#FFF4E8] p-1 rounded-xl border border-[#172B5014] overflow-x-auto">
            {[
              { id: 'daily', label: 'Daily View', icon: List },
              { id: 'weekly', label: 'Weekly View', icon: Columns },
              { id: 'calendar', label: 'Calendar View', icon: CalendarDays },
              { id: 'history', label: 'Replacement History', icon: ArrowLeftRight },
            ].map((mode) => {
              const Icon = mode.icon;
              const isActive = viewMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setViewMode(mode.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#172B50] text-white shadow-xs'
                      : 'text-[#172B50] opacity-75 hover:opacity-100 hover:text-[#F4510B]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {mode.label}
                </button>
              );
            })}
          </div>

          {/* Date Navigation & Picker */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (viewMode === 'calendar') shiftMonth(-1);
                else if (viewMode === 'weekly') shiftFocusDate(-7);
                else shiftFocusDate(-1);
              }}
              title="Previous"
              className="p-2 rounded-xl border border-[#172B5018] bg-[#FFF4E8] text-[#172B50] hover:border-[#F4510B] hover:text-[#F4510B] cursor-pointer transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="date"
              value={focusDate}
              onChange={(e) => setFocusDate(e.target.value || todayYmd)}
              className="px-3 py-1.5 text-xs font-bold rounded-xl border border-[#172B501A] bg-white text-[#172B50] focus:outline-none focus:border-[#F4510B]"
            />
            <button
              type="button"
              onClick={() => {
                if (viewMode === 'calendar') shiftMonth(1);
                else if (viewMode === 'weekly') shiftFocusDate(7);
                else shiftFocusDate(1);
              }}
              title="Next"
              className="p-2 rounded-xl border border-[#172B5018] bg-[#FFF4E8] text-[#172B50] hover:border-[#F4510B] hover:text-[#F4510B] cursor-pointer transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setFocusDate(todayYmd)}
              className="px-3 py-1.5 rounded-xl text-xs font-extrabold text-[#F4510B] bg-[#FFF4E8] border border-[#F4510B25] hover:bg-[#F4510B] hover:text-white transition-all cursor-pointer shadow-2xs"
            >
              Today
            </button>
          </div>
        </div>

        {/* Filters Bar: Locations, Programs, Coaches, Statuses */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[#172B5010]">
          <select
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8]/50 text-[#172B50] focus:outline-none focus:border-[#F4510B]"
          >
            <option value="All">All Locations</option>
            {allFilterLocations.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>

          <select
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8]/50 text-[#172B50] focus:outline-none focus:border-[#F4510B]"
          >
            <option value="All">All Programs</option>
            {availableProgramsList.map((prog) => (
              <option key={prog} value={prog}>
                {prog}
              </option>
            ))}
          </select>

          <select
            value={coachFilter}
            onChange={(e) => setCoachFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8]/50 text-[#172B50] focus:outline-none focus:border-[#F4510B]"
          >
            <option value="All">All Coaches</option>
            {(data.coaches || []).map((coach) => (
              <option key={coach.id} value={coach.id}>
                {coach.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8]/50 text-[#172B50] focus:outline-none focus:border-[#F4510B]"
          >
            <option value="All">All Statuses</option>
            <option value="Scheduled">Scheduled</option>
            <option value="Completed">Completed</option>
            <option value="Cancelled">Cancelled</option>
            <option value="Replacement">Replacement Assigned</option>
          </select>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 3. DAILY VIEW (DEFAULT LANDING VIEW – FOLLOWS REFERENCE 2)                 */}
      {/* ========================================================================= */}
      {viewMode === 'daily' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Daily Session Timeline */}
          <div className="lg:col-span-8 space-y-4">
            <div className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-card space-y-5">
              {/* Timeline Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#172B5012]">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#FFF4E8] text-[#F4510B] flex items-center justify-center font-black shrink-0">
                    <CalendarIcon className="w-5 h-5 text-[#F4510B]" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-[#172B50]">
                      {formatFullDayWeekday(focusDate)}
                    </h3>
                    <p className="text-[11px] font-semibold text-[#172B50]/65">
                      Chronological Class Sessions Timeline
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <span className="px-3 py-1 rounded-full text-xs font-black bg-[#FFF4E8] text-[#F4510B] border border-[#F4510B25]">
                    {dailySchedules.length} Session{dailySchedules.length === 1 ? '' : 's'}
                  </span>
                  <button
                    type="button"
                    onClick={() => openCreateModal(focusDate)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4510B] text-white text-xs font-bold hover:bg-[#d84306] shadow-2xs transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Session</span>
                  </button>
                </div>
              </div>

              {/* Sessions Timeline or Empty State */}
              {dailySchedules.length === 0 ? (
                <div className="py-14 px-4 rounded-2xl border-2 border-dashed border-[#172B5018] bg-[#FAFBFD] text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#FFF4E8] text-[#F4510B] flex items-center justify-center mx-auto shadow-2xs">
                    <Clock className="w-6 h-6 text-[#F4510B]" />
                  </div>
                  <h4 className="text-sm font-black text-[#172B50]">
                    No Class Sessions Scheduled for this Day
                  </h4>
                  <p className="text-xs text-[#172B50]/60 max-w-sm mx-auto">
                    No active sessions match on {formatSessionDate(focusDate)}. You can schedule a new session or copy from another day using Quick Actions.
                  </p>
                  {!isSuperCoach && (
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => openCreateModal(focusDate)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F4510B] text-white text-xs font-black hover:bg-[#d84306] shadow-xs cursor-pointer active:scale-95 transition-all"
                    >
                      <Plus className="w-4 h-4" />
                      Schedule Class Session
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCopyFromDayModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-[#172B50] border border-[#172B5020] hover:bg-[#FFF4E8] hover:text-[#F4510B] text-xs font-bold shadow-2xs cursor-pointer transition-all"
                    >
                      <Download className="w-4 h-4 text-[#F4510B]" />
                      Copy from Another Day
                    </button>
                  </div>
                  )}
                </div>
              ) : (
                <div className="relative pl-6 sm:pl-8 space-y-4 before:absolute before:left-3 before:top-3 before:bottom-3 before:w-0.5 before:bg-[#172B50]/15">
                  {dailySchedules.map((sch, sIdx) => {
                    const isReplacementActive = sch.replacement && sch.replacement.status === 'Active';
                    const isMenuOpen = activeDropdownScheduleId === sch.id;
                    const matchedCheckIn = (data.coachAttendanceRecords || []).find(
                      (r) =>
                        (r.date === sch.date || r.attendanceDate === sch.date) &&
                        (r.coachId === sch.coachId || !sch.coachId) &&
                        r.checkInTime &&
                        !r.checkOutTime
                    );
                    const liveStatus =
                      sch.status === 'Completed' || sch.status === 'Cancelled'
                        ? sch.status
                        : matchedCheckIn
                        ? 'In Progress'
                        : sch.status || 'Not Started';

                    return (
                      <div key={sch.id} className="relative group">
                        {/* Timeline Node Icon */}
                        <div
                          className={`absolute -left-6 sm:-left-8 top-3.5 w-6 h-6 rounded-full border-2 flex items-center justify-center shadow-2xs ${
                            isReplacementActive
                              ? 'bg-rose-50 border-rose-500 text-rose-600'
                              : sch.status === 'Completed'
                              ? 'bg-emerald-50 border-emerald-500 text-emerald-600'
                              : 'bg-white border-[#F4510B] text-[#F4510B]'
                          }`}
                        >
                          <span className="text-[10px] font-black">{sIdx + 1}</span>
                        </div>

                        {/* Session Card */}
                        <div
                          className={`p-4 rounded-2xl border transition-all ${
                            isReplacementActive
                              ? 'bg-[#FFF7ED] border-[#F97316]/50 shadow-2xs'
                              : 'bg-[#FFF9F5]/50 border-[#F4510B20] hover:border-[#F4510B50] shadow-2xs'
                          } space-y-3`}
                        >
                          {/* Row 1: Badges, Timing & Action Menu */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10.5px] font-black bg-[#172B50] text-white">
                                  <Clock className="w-3 h-3 text-amber-300" />
                                  {sch.timingDisplay || `${sch.startTime} – ${sch.endTime}`}
                                </span>
                                <span className="px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-[#FFF4E8] text-[#F4510B] border border-[#F4510B30]">
                                  {sch.program}
                                </span>
                                {isReplacementActive && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-extrabold bg-rose-100 text-rose-700 border border-rose-300">
                                    <AlertTriangle className="w-3 h-3" />
                                    Replacement Assigned
                                  </span>
                                )}
                              </div>
                              <h4 className="text-sm font-black text-[#172B50]">
                                {sch.className || sch.batch}
                              </h4>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                                  liveStatus === 'In Progress'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : renderStatusBadge(liveStatus)
                                }`}
                              >
                                {liveStatus}
                              </span>
                              {liveStatus === 'In Progress' && matchedCheckIn?.checkInTime && (
                                <span className="text-[10px] font-semibold text-emerald-700 hidden sm:inline">
                                  {matchedCheckIn.checkInTime} • {matchedCheckIn.location || sch.location}
                                </span>
                              )}

                              {/* Three-dot dropdown menu */}
                              <div className="relative">
                                <button
                                  type="button"
                                  onClick={(e) => openScheduleDropdown(e, sch.id)}
                                  title="Session actions"
                                  className={`p-1.5 rounded-xl border transition-colors cursor-pointer ${
                                    isMenuOpen
                                      ? 'bg-[#172B50] text-white border-[#172B50]'
                                      : 'bg-white text-[#172B50] border-[#172B5018] hover:border-[#F4510B]'
                                  }`}
                                >
                                  <MoreVertical className="w-3.5 h-3.5" />
                                </button>

                                {isMenuOpen && createPortal(
                                  <div
                                    ref={dropdownRef}
                                    style={{
                                      position: 'fixed',
                                      top: dropdownCoords.top,
                                      left: dropdownCoords.left,
                                      minWidth: '210px',
                                      zIndex: 9999,
                                    }}
                                    className="bg-white rounded-2xl shadow-xl border border-[#172B501A] py-1.5 animate-in fade-in zoom-in-95 duration-150"
                                  >
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveDropdownScheduleId(null);
                                        setViewingClassSchedule(sch);
                                      }}
                                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] transition-colors text-left cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5 text-[#172B50]/70" />
                                      <span>View Class</span>
                                    </button>

                                    {sch.status !== 'Cancelled' && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveDropdownScheduleId(null);
                                          setReplacementDrawerSchedule(sch);
                                          setReplacementCoachId('');
                                          setReplacementReason('');
                                          setReplacementError('');
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] transition-colors text-left cursor-pointer"
                                      >
                                        <ArrowLeftRight className="w-3.5 h-3.5 text-[#F4510B]" />
                                        <span>{sch.assignmentId ? 'Assign Replacement Coach' : 'Assign Coach'}</span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveDropdownScheduleId(null);
                                        openEditModal(sch);
                                      }}
                                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] transition-colors text-left cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5 text-[#172B50]/70" />
                                      <span>Edit Schedule</span>
                                    </button>

                                    {sch.status !== 'Cancelled' && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveDropdownScheduleId(null);
                                          openRescheduleModal(sch);
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] transition-colors text-left cursor-pointer"
                                      >
                                        <RotateCw className="w-3.5 h-3.5 text-[#F4510B]" />
                                        <span>Reschedule Session</span>
                                      </button>
                                    )}

                                    {sch.status !== 'Cancelled' && sch.status !== 'Completed' && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveDropdownScheduleId(null);
                                          setCancellingSchedule(sch);
                                          setCancelReason('');
                                          setCancelGrantCredit(false);
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 transition-colors text-left cursor-pointer border-t border-[#172B500C] mt-1 pt-2"
                                      >
                                        <XCircle className="w-3.5 h-3.5 text-rose-600" />
                                        <span>Cancel Class</span>
                                      </button>
                                    )}
                                  </div>,
                                  document.body
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Row 2: Location, Venue & Coach */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#172B50]">
                            <span className="flex items-center gap-1.5 font-bold">
                              <MapPin className="w-3.5 h-3.5 text-[#F4510B] shrink-0" />
                              <span>{sch.location}</span>
                              {sch.venue && <span className="text-[11px] font-normal text-slate-500">({sch.venue})</span>}
                            </span>

                            {isReplacementActive ? (
                              <div className="space-y-0.5">
                                <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 line-through">
                                  <User className="w-3 h-3" />
                                  Original: {sch.coachName}
                                </span>
                                <span className="flex items-center gap-1 font-black text-emerald-800">
                                  <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  Cover: {sch.replacement.replacementCoachName}
                                </span>
                              </div>
                            ) : (
                              <span className="flex items-center gap-1.5 font-bold">
                                <User className="w-3.5 h-3.5 text-[#172B50]/70 shrink-0" />
                                <span>Coach: {sch.coachName || 'Unassigned'}</span>
                                {sch.additionalCoaches?.length > 0 && (
                                  <span className="text-[11px] text-slate-500 font-normal">
                                    + {sch.additionalCoaches.map((c) => c.coachName).join(', ')}
                                  </span>
                                )}
                              </span>
                            )}
                          </div>

                          {/* Special Session Notes if present */}
                          {sch.notes && (
                            <div className="text-[11px] text-[#172B50]/80 bg-white/80 p-2 rounded-xl border border-[#172B5010] italic">
                              "{sch.notes}"
                            </div>
                          )}

                          {/* Card Footer Actions */}
                          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#172B5010]">
                            <button
                              type="button"
                              onClick={() => setViewingClassSchedule(sch)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white text-[#172B50] border border-[#172B501A] hover:border-[#F4510B] cursor-pointer"
                            >
                              <Eye className="w-3 h-3" /> View Class
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(sch)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white text-[#172B50] border border-[#172B501A] hover:border-[#F4510B] cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" /> Edit
                            </button>
                            {sch.status !== 'Completed' && sch.status !== 'Cancelled' && (
                              <button
                                type="button"
                                onClick={() => completeClassSchedule(sch.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" /> Complete
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Today's Summary + Quick Actions + Notes */}
          <div className="lg:col-span-4 space-y-4">
            {/* 1. Today's Summary Card */}
            <div className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-card space-y-3.5">
              <div className="flex items-center justify-between pb-2 border-b border-[#172B5010]">
                <div>
                  <h4 className="text-sm font-black text-[#172B50]">Today's Summary</h4>
                  <p className="text-[11px] text-[#172B50]/65 font-medium">{formatSessionDate(focusDate)}</p>
                </div>
                <span className="w-2.5 h-2.5 rounded-full bg-[#F4510B]" />
              </div>

              {/* 3 Metrics: Total, Scheduled, Completed */}
              <div className="grid grid-cols-3 gap-2">
                <div className="p-3 rounded-xl bg-[#FFF4E8] border border-[#F4510B22] text-center">
                  <span className="text-[10px] font-black text-[#172B50]/70 uppercase tracking-wider block">Total</span>
                  <span className="text-2xl font-black text-[#172B50] block mt-0.5">{todaySummary.total}</span>
                  <span className="text-[9.5px] font-semibold text-[#172B50]/60">Sessions</span>
                </div>

                <div className="p-3 rounded-xl bg-[#F0F7FF] border border-[#0284C720] text-center">
                  <span className="text-[10px] font-black text-[#0284C7] uppercase tracking-wider block">Scheduled</span>
                  <span className="text-2xl font-black text-[#0284C7] block mt-0.5">{todaySummary.scheduled}</span>
                  <span className="text-[9.5px] font-semibold text-[#0284C7]/75">Pending</span>
                </div>

                <div className="p-3 rounded-xl bg-[#F0FDF4] border border-[#16A34A20] text-center">
                  <span className="text-[10px] font-black text-[#16A34A] uppercase tracking-wider block">Completed</span>
                  <span className="text-2xl font-black text-[#16A34A] block mt-0.5">{todaySummary.completed}</span>
                  <span className="text-[9.5px] font-semibold text-[#16A34A]/75">Done</span>
                </div>
              </div>
            </div>

            {/* 2. Quick Actions Card (creating and copying classes is the Admin's; the Super Coach assigns coaches) */}
            {!isSuperCoach && (
            <div className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-card space-y-3">
              <div className="pb-2 border-b border-[#172B5010]">
                <h4 className="text-sm font-black text-[#172B50]">Quick Actions</h4>
                <p className="text-[11px] text-[#172B50]/65 font-medium">Class schedule management tools</p>
              </div>

              <div className="space-y-2">
                {/* Schedule Class Session */}
                <button
                  type="button"
                  onClick={() => openCreateModal(focusDate)}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-[#F4510B] hover:bg-[#d84306] text-white text-xs font-black shadow-xs transition-all cursor-pointer group active:scale-95"
                >
                  <span className="flex items-center gap-2">
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    Schedule Class Session
                  </span>
                  <ChevronRight className="w-4 h-4 opacity-75 group-hover:translate-x-0.5 transition-transform" />
                </button>

                {/* Duplicate Day */}
                <button
                  type="button"
                  onClick={() => setIsDuplicateDayModalOpen(true)}
                  disabled={dailySchedules.length === 0}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-[#FFF4E8] hover:bg-[#ffe8d1] border border-[#F4510B30] text-[#172B50] text-xs font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed group"
                >
                  <span className="flex items-center gap-2">
                    <Copy className="w-4 h-4 text-[#F4510B]" />
                    Duplicate Day
                  </span>
                  <span className="text-[10px] font-semibold text-[#172B50]/60">Copy to Date</span>
                </button>

                {/* Copy from Another Day */}
                <button
                  type="button"
                  onClick={() => setIsCopyFromDayModalOpen(true)}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-[#FFF4E8] hover:bg-[#ffe8d1] border border-[#F4510B30] text-[#172B50] text-xs font-bold transition-all cursor-pointer group"
                >
                  <span className="flex items-center gap-2">
                    <Download className="w-4 h-4 text-[#F4510B]" />
                    Copy from Another Day
                  </span>
                  <span className="text-[10px] font-semibold text-[#172B50]/60">Import into Today</span>
                </button>
              </div>
            </div>
            )}

            {/* 3. Daily Notes Card (Persistent) */}
            <div className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-card space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-[#172B5010]">
                <div>
                  <h4 className="text-sm font-black text-[#172B50]">Daily Notes</h4>
                  <p className="text-[11px] text-[#172B50]/65 font-medium">
                    Persistent notes for {formatSessionDate(focusDate)}
                  </p>
                </div>
                <FileText className="w-4 h-4 text-[#F4510B]" />
              </div>

              <div className="space-y-2.5">
                <textarea
                  rows={4}
                  value={dayNoteText}
                  onChange={(e) => {
                    setDayNoteText(e.target.value);
                    setIsNoteSaved(false);
                  }}
                  placeholder="Enter day notes, coach briefing instructions, weather advisories, venue notes..."
                  className="w-full p-3 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-[#FFF9F5]/40 focus:bg-white focus:outline-none focus:border-[#F4510B] transition-all resize-none font-medium"
                />
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] text-[#172B50]/60 font-semibold">
                    {isNoteSaved ? '✓ Saved persistently' : 'Unsaved changes'}
                  </span>
                  <button
                    type="button"
                    onClick={handleSaveNote}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#172B50] hover:bg-[#172B50]/90 text-white text-xs font-black shadow-2xs transition-all cursor-pointer active:scale-95"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Save Notes
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. WEEKLY VIEW (SEVEN-DAY TIMETABLE – FOLLOWS REFERENCE 1)                */}
      {/* ========================================================================= */}
      {viewMode === 'weekly' && (
        <div className="overflow-x-auto pb-4 no-scrollbar">
          <div className="grid grid-cols-7 gap-3 min-w-[1180px]">
            {weekDates.map((col) => {
              const colItems = filteredSchedules.filter((s) => s.date === col.ymd);
              const isToday = col.ymd === todayYmd;
              const isColActive = col.ymd === focusDate;

              return (
                <div
                  key={col.ymd}
                  className={`bg-white rounded-2xl border p-3 shadow-card flex flex-col min-h-[520px] max-h-[760px] transition-all ${
                    isColActive
                      ? 'border-2 border-[#F4510B] ring-2 ring-[#F4510B]/15'
                      : 'border-[#172B5014] hover:border-[#172B5025]'
                  }`}
                >
                  {/* Column Header */}
                  <div className="sticky top-0 bg-white z-10 flex items-center justify-between pb-2.5 mb-2.5 border-b border-[#172B5010]">
                    <div>
                      <p className={`text-xs font-black tracking-tight ${isColActive ? 'text-[#F4510B]' : 'text-[#172B50]'}`}>
                        {col.dayName}
                      </p>
                      <p className="text-[10.5px] font-semibold text-[#172B50]/60 mt-0.5">{col.label}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      {colItems.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-black bg-[#FFF4E8] text-[#F4510B]">
                          {colItems.length}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => openCreateModal(col.ymd)}
                        title={`Add session on ${col.label}`}
                        className="p-1.5 rounded-xl bg-[#FFF4E8] text-[#F4510B] hover:bg-[#F4510B] hover:text-white transition-all cursor-pointer shadow-2xs active:scale-95"
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                    </div>
                  </div>

                  {/* Sessions or Empty State */}
                  {colItems.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-xs font-medium text-[#172B50]/40 text-center px-2 py-12 select-none space-y-2">
                      <p>No sessions</p>
                      <button
                        type="button"
                        onClick={() => openCreateModal(col.ymd)}
                        className="text-[11px] font-bold text-[#F4510B] hover:underline cursor-pointer"
                      >
                        + Add Session
                      </button>
                    </div>
                  ) : (
                    <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 no-scrollbar">
                      {colItems.map((sch) => {
                        const isReplacementActive = sch.replacement && sch.replacement.status === 'Active';
                        const isMenuOpen = activeDropdownScheduleId === sch.id;

                        return (
                          <div
                            key={sch.id}
                            onClick={() => setViewingClassSchedule(sch)}
                            className={`relative p-3 rounded-xl border text-[11px] transition-all cursor-pointer ${
                              isReplacementActive
                                ? 'bg-[#FFF7ED] border-[#F97316]/50 shadow-2xs'
                                : 'bg-[#FFF9F5] border-[#F4510B22] hover:border-[#F4510B50] shadow-2xs'
                            } space-y-2`}
                          >
                            {/* Row 1: Time, Status & Three-dot Menu */}
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1.5 text-xs font-black text-[#172B50] tracking-tight whitespace-nowrap">
                                <span>{sch.timingDisplay || `${sch.startTime} – ${sch.endTime}`}</span>
                              </div>

                              <div className="relative" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  onClick={(e) => openScheduleDropdown(e, sch.id)}
                                  title="Session actions"
                                  className={`p-1 rounded-lg border transition-all cursor-pointer ${
                                    isMenuOpen
                                      ? 'bg-[#172B50] text-white border-[#172B50]'
                                      : 'bg-white text-[#172B50] border-[#172B5018] hover:border-[#F4510B] hover:text-[#F4510B]'
                                  }`}
                                >
                                  <MoreVertical className="w-3 h-3" />
                                </button>

                                {/* Action Dropdown Menu Popover */}
                                {isMenuOpen && createPortal(
                                  <div
                                    ref={dropdownRef}
                                    style={{
                                      position: 'fixed',
                                      top: dropdownCoords.top,
                                      left: dropdownCoords.left,
                                      minWidth: '210px',
                                      zIndex: 9999,
                                    }}
                                    className="bg-white rounded-2xl shadow-xl border border-[#172B501A] py-1.5 animate-in fade-in zoom-in-95 duration-150"
                                  >
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveDropdownScheduleId(null);
                                        setViewingClassSchedule(sch);
                                      }}
                                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] transition-colors text-left cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5 text-[#172B50]/70" />
                                      <span>View Class</span>
                                    </button>

                                    {sch.status !== 'Cancelled' && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveDropdownScheduleId(null);
                                          setReplacementDrawerSchedule(sch);
                                          setReplacementCoachId('');
                                          setReplacementReason('');
                                          setReplacementError('');
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] transition-colors text-left cursor-pointer"
                                      >
                                        <ArrowLeftRight className="w-3.5 h-3.5 text-[#F4510B]" />
                                        <span>{sch.assignmentId ? 'Assign Replacement Coach' : 'Assign Coach'}</span>
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveDropdownScheduleId(null);
                                        openEditModal(sch);
                                      }}
                                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] transition-colors text-left cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5 text-[#172B50]/70" />
                                      <span>Edit Schedule</span>
                                    </button>

                                    {sch.status !== 'Cancelled' && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveDropdownScheduleId(null);
                                          openRescheduleModal(sch);
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] transition-colors text-left cursor-pointer"
                                      >
                                        <RotateCw className="w-3.5 h-3.5 text-[#F4510B]" />
                                        <span>Reschedule Session</span>
                                      </button>
                                    )}

                                    {sch.status !== 'Cancelled' && sch.status !== 'Completed' && (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveDropdownScheduleId(null);
                                          setCancellingSchedule(sch);
                                          setCancelReason('');
                                          setCancelGrantCredit(false);
                                        }}
                                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 transition-colors text-left cursor-pointer border-t border-[#172B500C] mt-1 pt-2"
                                      >
                                        <XCircle className="w-3.5 h-3.5 text-rose-600" />
                                        <span>Cancel Class</span>
                                      </button>
                                    )}
                                  </div>,
                                  document.body
                                )}
                              </div>
                            </div>

                            {/* Row 2: Location & Batch */}
                            <div>
                              <div className="text-xs font-black text-[#172B50] tracking-tight">
                                {sch.location}
                              </div>
                              <div className="text-[10.5px] font-semibold text-[#172B50]/75 truncate">
                                {sch.className || sch.batch}
                              </div>
                            </div>

                            {/* Replacement Active Alert Badge */}
                            {isReplacementActive && (
                              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-[#FEE2E2] text-[#DC2626] border border-[#FCA5A5]/60 shadow-2xs">
                                <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                <span>Replacement Assigned</span>
                              </div>
                            )}

                            {/* Coaches row */}
                            <div className="space-y-0.5 pt-1 border-t border-[#172B500C] text-[10.5px]">
                              {isReplacementActive ? (
                                <>
                                  <div className="flex items-center gap-1 text-slate-400 font-semibold line-through text-[10px]">
                                    <User className="w-2.5 h-2.5 shrink-0" />
                                    <span className="truncate">{sch.coachName} (Original)</span>
                                  </div>
                                  <div className="flex items-center gap-1 text-emerald-800 font-extrabold text-[10px]">
                                    <UserCheck className="w-2.5 h-2.5 shrink-0 text-emerald-600" />
                                    <span className="truncate">{sch.replacement.replacementCoachName} (Cover)</span>
                                  </div>
                                </>
                              ) : (
                                <div className="flex items-center gap-1 text-[#172B50] font-bold text-[10.5px]">
                                  <User className="w-2.5 h-2.5 shrink-0 text-[#172B50]/70" />
                                  <span className="truncate">{sch.coachName || 'Unassigned'}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {/* Add Session button at bottom when space available */}
                      <button
                        type="button"
                        onClick={() => openCreateModal(col.ymd)}
                        className="w-full py-1.5 rounded-xl border border-dashed border-[#F4510B35] text-[11px] font-bold text-[#F4510B] hover:bg-[#FFF4E8] transition-all cursor-pointer"
                      >
                        + Add Session
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. CALENDAR VIEW (MONTHLY GRID)                                           */}
      {/* ========================================================================= */}
      {viewMode === 'calendar' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-card space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#172B5010]">
            <div>
              <h3 className="text-base font-black text-[#172B50] flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-[#F4510B]" />
                {calendarDays.monthLabel}
              </h3>
              <p className="text-[11px] font-semibold text-[#172B50]/65">
                Click any date to view and manage its scheduled sessions
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="p-1.5 rounded-lg border border-[#172B5018] bg-[#FFF4E8] text-[#172B50] hover:text-[#F4510B] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="p-1.5 rounded-lg border border-[#172B5018] bg-[#FFF4E8] text-[#172B50] hover:text-[#F4510B] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Weekday Labels (Mon - Sun) */}
          <div className="grid grid-cols-7 gap-2 text-center text-xs font-black text-[#172B50] opacity-80">
            {MON_FIRST_DAYS.map((d) => (
              <div key={d} className="py-1">
                {d.slice(0, 3)}
              </div>
            ))}
          </div>

          {/* Month Date Cells */}
          <div className="grid grid-cols-7 gap-2">
            {calendarDays.cells.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty-${idx}`} className="min-h-[95px] rounded-xl bg-slate-50/50" />;
              }
              const dayItems = filteredSchedules.filter((s) => s.date === cell.ymd);
              const isSelected = cell.ymd === focusDate;
              const isToday = cell.ymd === todayYmd;

              return (
                <div
                  key={cell.ymd}
                  onClick={() => setFocusDate(cell.ymd)}
                  className={`min-h-[95px] p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                    isSelected
                      ? 'border-2 border-[#F4510B] bg-[#FFF4E8] shadow-xs'
                      : isToday
                      ? 'border-[#172B50] bg-white ring-1 ring-[#172B50]/20'
                      : 'border-[#172B5012] bg-white hover:border-[#F4510B55]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs font-black ${
                        isSelected ? 'text-[#F4510B]' : isToday ? 'text-[#172B50]' : 'text-[#172B50]/80'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {dayItems.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-[#F4510B] text-white">
                        {dayItems.length}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 mt-1">
                    {dayItems.slice(0, 2).map((sch) => (
                      <div
                        key={sch.id}
                        className="truncate px-1.5 py-0.5 rounded text-[9px] font-bold bg-[#172B50] text-white"
                        title={`${sch.startTime} ${sch.batch} (${sch.location})`}
                      >
                        {sch.startTime} {sch.batch}
                      </div>
                    ))}
                    {dayItems.length > 2 && (
                      <div className="text-[9px] font-black text-[#F4510B]">
                        +{dayItems.length - 2} more
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selected Date Session Details Panel inside Calendar View */}
          <div className="mt-4 p-4 rounded-2xl bg-[#FFF9F5] border border-[#F4510B25] space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-black text-[#172B50]">
                  Sessions on {formatFullDayWeekday(focusDate)} ({dailySchedules.length})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => openCreateModal(focusDate)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#F4510B] text-white text-xs font-bold hover:bg-[#d84306] cursor-pointer shadow-2xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Session</span>
              </button>
            </div>

            {dailySchedules.length === 0 ? (
              <p className="text-xs text-[#172B50]/60 italic">No class sessions on this date.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {dailySchedules.map((sch) => (
                  <div
                    key={sch.id}
                    onClick={() => setViewingClassSchedule(sch)}
                    className="p-3 rounded-xl bg-white border border-[#172B5014] hover:border-[#F4510B] cursor-pointer space-y-1 transition-all shadow-2xs"
                  >
                    <div className="flex items-center justify-between text-[11px] font-black text-[#F4510B]">
                      <span>{sch.timingDisplay || `${sch.startTime} – ${sch.endTime}`}</span>
                      <span className={`px-1.5 py-0.2 rounded text-[9px] font-extrabold border ${renderStatusBadge(sch.status)}`}>
                        {sch.status}
                      </span>
                    </div>
                    <div className="text-xs font-black text-[#172B50] truncate">{sch.className || sch.batch}</div>
                    <div className="text-[10.5px] text-[#172B50]/70 truncate">{sch.location} • {sch.coachName}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. REPLACEMENT HISTORY AUDIT VIEW                                         */}
      {/* ========================================================================= */}
      {viewMode === 'history' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-black text-[#172B50] flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-[#F4510B]" />
                Emergency Coach Replacement Audit Trail
              </h3>
              <p className="text-[11px] text-[#172B50]/65 font-medium mt-0.5">
                Complete historical record of emergency coach substitutions, assignments, and attendance status.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-xl text-xs font-black bg-[#FFF4E8] text-[#F4510B] border border-[#F4510B30]">
              {(data.coachReplacements || []).length} Replacements Logged
            </span>
          </div>

          {(data.coachReplacements || []).length === 0 ? (
            <div className="p-12 rounded-2xl border border-dashed border-[#172B5020] text-center space-y-2">
              <ArrowLeftRight className="w-8 h-8 text-[#172B50]/30 mx-auto" />
              <p className="text-xs font-bold text-[#172B50] opacity-70">
                No emergency coach replacements have been recorded yet.
              </p>
              <p className="text-[11px] text-[#172B50]/50">
                Use the three-dot (⋮) menu on any scheduled class in Weekly or Daily view to assign a replacement coach.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#172B50]">
                <thead>
                  <tr className="border-b border-[#172B5014] text-[11px] font-black uppercase text-[#172B50]/60 bg-slate-50/70">
                    <th className="p-3">Session Date &amp; Time</th>
                    <th className="p-3">Location &amp; Batch</th>
                    <th className="p-3">Original Coach</th>
                    <th className="p-3">Replacement Coach</th>
                    <th className="p-3">Reason</th>
                    <th className="p-3">Assigned By</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Attendance</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#172B500C]">
                  {(data.coachReplacements || []).map((rep) => {
                    return (
                      <tr key={rep.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="p-3 font-semibold whitespace-nowrap">
                          <div className="font-bold text-[#172B50]">{formatSessionDate(rep.date)}</div>
                          <div className="text-[10px] text-[#172B50]/60">{rep.startTime} - {rep.endTime}</div>
                        </td>
                        <td className="p-3">
                          <span className="font-extrabold text-[#172B50] block">{rep.location}</span>
                          <span className="text-[10px] text-[#F4510B] font-bold">{rep.batch}</span>
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                            <span className="font-bold text-slate-600 line-through">{rep.originalCoachName}</span>
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                            <span className="font-extrabold text-emerald-800">{rep.replacementCoachName}</span>
                          </div>
                        </td>
                        <td className="p-3 max-w-[200px]">
                          <p className="text-xs text-[#172B50]/80 italic truncate" title={rep.reason}>
                            "{rep.reason}"
                          </p>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span className="font-bold text-[#172B50] block">{rep.assignedBy}</span>
                          <span className="text-[10px] text-[#172B50]/55">
                            {rep.assignedAt ? new Date(rep.assignedAt).toLocaleDateString('en-IN', { hour: '2-digit', minute: '2-digit' }) : ''}
                          </span>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                              rep.status === 'Active'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : rep.status === 'Completed'
                                ? 'bg-sky-50 text-sky-700 border-sky-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {rep.status}
                          </span>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                              rep.attendanceStatus === 'Marked'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {rep.attendanceStatus || 'Pending'}
                          </span>
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          {isSuperCoach && rep.status === 'Active' && (
                            <button
                              type="button"
                              onClick={() => {
                                setRevokingSchedule(
                                  {
                                    id: rep.scheduleId,
                                    assignmentId: rep.assignmentId,
                                    originalCoachId: rep.originalCoachId,
                                    batch: rep.batch,
                                    location: rep.location,
                                    coachName: rep.originalCoachName,
                                    replacement: {
                                      replacementCoachName: rep.replacementCoachName,
                                    },
                                  }
                                );
                                setRevokeReason('');
                              }}
                              className="px-2.5 py-1 text-[11px] font-bold text-rose-600 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg transition-colors cursor-pointer"
                            >
                              Revoke Cover
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 7. MODALS: CREATE / EDIT / RESCHEDULE / CANCEL / VIEW / REPLACEMENT       */}
      {/* ========================================================================= */}

      {/* Schedule Create / Edit / Reschedule Modal */}
      <Modal
        isOpen={isScheduleModalOpen}
        onClose={() => setIsScheduleModalOpen(false)}
        title={
          isRescheduleMode
            ? `Reschedule Session: ${editingSchedule?.id || ''}`
            : editingSchedule
            ? `Edit Class Schedule: ${editingSchedule.id}`
            : 'Create Class Schedule'
        }
        subtitle={
          isRescheduleMode
            ? `Update session date, timing, or venue for ${editingSchedule?.className || editingSchedule?.batch || ''}`
            : 'Schedule a class session across authorized academy centers'
        }
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveSchedule} className="space-y-4">
          {formConflict.hasConflict && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formConflict.message}</span>
            </div>
          )}

          {/* 0. Program Type Selector */}
          <div>
            <label className="block text-xs font-bold text-[#172B50] mb-1.5">
              Program Type *
            </label>
            <div className="grid grid-cols-2 gap-2">
              {['After School Program', 'School Program'].map((type) => {
                const active = (scheduleForm.programType || 'After School Program') === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      if (type === 'School Program') {
                        setScheduleForm({
                          ...scheduleForm,
                          programType: 'School Program',
                          program: '',
                          batch: '',
                          capacity: '',
                        });
                      } else {
                        setScheduleForm({
                          ...scheduleForm,
                          programType: 'After School Program',
                          program: availableProgramsList[0] || 'Foundational Movement',
                          batch: currentBatchesForLocation[0] || 'Batch Alpha',
                          capacity: '15',
                        });
                      }
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      active
                        ? 'bg-[#F4510B] text-white border-[#F4510B] shadow-xs'
                        : 'bg-white text-[#172B50] border-[#172B5022] hover:bg-[#FFF4E8]'
                    }`}
                  >
                    {type}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1. Location */}
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">
                {scheduleForm.programType === 'School Program' ? 'School Location *' : 'Academy Location *'}
              </label>
              <select
                required
                value={scheduleForm.location}
                onChange={(e) => handleLocationChange(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white font-semibold focus:outline-none focus:border-[#F4510B]"
              >
                <option value="">Select Location</option>
                {allFilterLocations
                  .filter((loc) => {
                    const targetType = scheduleForm.programType || 'After School Program';
                    const details = (data.academy?.centersDetails || data.locations || []).find(
                      (c) => (c.name || c) === loc || c.code === loc
                    );
                    const types = details?.programTypes || details?.program_types || ['After School Program'];
                    return types.includes(targetType);
                  })
                  .map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* 3. Program & Batch (After School Program only) */}
          {scheduleForm.programType !== 'School Program' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">
                Sports Program *
              </label>
              <select
                required
                value={scheduleForm.program}
                onChange={(e) => {
                  const p = e.target.value;
                  setScheduleForm({
                    ...scheduleForm,
                    program: p,
                    className: scheduleForm.className ? scheduleForm.className : `${p} (${scheduleForm.batch || 'Batch Alpha'})`,
                  });
                }}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white font-semibold focus:outline-none focus:border-[#F4510B]"
              >
                {availableProgramsList.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">
                Batch / Cohort *
              </label>
              <select
                value={scheduleForm.batch}
                onChange={(e) => handleBatchChange(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white font-semibold focus:outline-none focus:border-[#F4510B]"
              >
                {currentBatchesForLocation.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>
          )}

          {/* 4. Date, Start Time & End Time */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">
                Class Date *
              </label>
              <input
                type="date"
                required
                value={scheduleForm.date}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white font-semibold focus:outline-none focus:border-[#F4510B]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">
                Start Time *
              </label>
              <input
                type="time"
                required
                value={scheduleForm.startTime}
                onChange={(e) => setScheduleForm({ ...scheduleForm, startTime: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white font-semibold focus:outline-none focus:border-[#F4510B]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">
                End Time *
              </label>
              <input
                type="time"
                required
                value={scheduleForm.endTime}
                onChange={(e) => setScheduleForm({ ...scheduleForm, endTime: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white font-semibold focus:outline-none focus:border-[#F4510B]"
              />
            </div>
          </div>

          {/* 5. Location (Venue) & Capacity */}
          <div className={`grid grid-cols-1 ${scheduleForm.programType !== 'School Program' ? 'sm:grid-cols-2' : ''} gap-3`}>
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">
                Location
              </label>
              <select
                value={scheduleForm.venue}
                onChange={(e) => setScheduleForm({ ...scheduleForm, venue: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white font-semibold focus:outline-none focus:border-[#F4510B]"
              >
                {availableVenuesForLocation.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            {scheduleForm.programType !== 'School Program' && (
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">
                Athlete Capacity
              </label>
              <input
                type="number"
                min="1"
                max="50"
                value={scheduleForm.capacity}
                onChange={(e) => setScheduleForm({ ...scheduleForm, capacity: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white font-semibold focus:outline-none focus:border-[#F4510B]"
              />
            </div>
            )}
          </div>

          {/* 5b. Coach 1 & Coach 2 (Optional) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#172B50] mb-1">
                <span>Coach 1</span>
                <span className="px-1.5 py-0.5 rounded-md bg-[#172B500D] text-[10px] font-semibold text-[#172B50]/70">
                  Optional
                </span>
              </label>
              <select
                value={scheduleForm.coachId}
                onChange={(e) => setScheduleForm({ ...scheduleForm, coachId: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white font-semibold focus:outline-none focus:border-[#F4510B]"
              >
                <option value="">Select Coach</option>
                {(data.coaches || [])
                  .filter((c) => !c.isArchived && c.status !== 'Archived')
                  .map((c) => (
                    <option
                      key={c.id}
                      value={c.id}
                      disabled={scheduleForm.coach2Id && scheduleForm.coach2Id === c.id}
                    >
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#172B50] mb-1">
                <span>Coach 2</span>
                <span className="px-1.5 py-0.5 rounded-md bg-[#172B500D] text-[10px] font-semibold text-[#172B50]/70">
                  Optional
                </span>
              </label>
              <select
                value={scheduleForm.coach2Id}
                onChange={(e) => setScheduleForm({ ...scheduleForm, coach2Id: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white font-semibold focus:outline-none focus:border-[#F4510B]"
              >
                <option value="">Select Coach</option>
                {(data.coaches || [])
                  .filter((c) => !c.isArchived && c.status !== 'Archived')
                  .map((c) => (
                    <option
                      key={c.id}
                      value={c.id}
                      disabled={scheduleForm.coachId && scheduleForm.coachId === c.id}
                    >
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* 6. Weekdays repeat (Optional) */}
          <div className="p-3 rounded-xl bg-[#FFF4E8]/60 border border-[#F4510B20] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-xs font-bold text-[#172B50]">
                Recurring Days (Optional)
              </span>
              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="font-bold text-[#172B50]">Repeat:</span>
                <select
                  value={scheduleForm.recurringWeeks}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, recurringWeeks: e.target.value })}
                  className="px-2 py-0.5 rounded-lg bg-white border border-[#172B5020] text-xs font-bold text-[#172B50]"
                >
                  <option value="1">1 Week (Single Session)</option>
                  <option value="2">2 Weeks</option>
                  <option value="4">4 Weeks</option>
                  <option value="8">8 Weeks</option>
                  <option value="12">12 Weeks</option>
                </select>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MON_FIRST_DAYS.map((dayName) => {
                const isSelected = scheduleForm.weekdays.includes(dayName);
                return (
                  <button
                    key={dayName}
                    type="button"
                    onClick={() => handleWeekdayClick(dayName)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#F4510B] text-white border border-[#F4510B] shadow-2xs'
                        : 'bg-white text-[#172B50] border border-[#172B5020] hover:bg-[#FFF4E8]'
                    }`}
                  >
                    {dayName}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 7. Special Notes */}
          <div>
            <label className="block text-xs font-bold text-[#172B50] mb-1">
              Session Notes &amp; Guidelines
            </label>
            <input
              type="text"
              value={scheduleForm.notes}
              onChange={(e) => setScheduleForm({ ...scheduleForm, notes: e.target.value })}
              placeholder="e.g. Focus on warm-up drills, agility cones..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white font-medium focus:outline-none focus:border-[#F4510B]"
            />
          </div>

          {/* Reason: moving a class (or swapping its coach) is recorded with a reason */}
          {needsChangeReason && (
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">
                Reason for this change *
              </label>
              <input
                type="text"
                value={changeReason}
                maxLength={500}
                onChange={(e) => setChangeReason(e.target.value)}
                placeholder="Reason (saved in the audit log)"
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white font-medium focus:outline-none focus:border-[#F4510B]"
              />
            </div>
          )}

          {/* Submit Actions */}
          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button
              type="button"
              onClick={() => setIsScheduleModalOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={formConflict.hasConflict || !scheduleForm.location || !scheduleForm.batch}
              className="px-5 py-2 rounded-xl text-xs font-black bg-[#F4510B] text-white hover:bg-[#d84306] disabled:opacity-50 cursor-pointer shadow-xs active:scale-95 transition-all"
            >
              {isRescheduleMode ? 'Confirm Reschedule' : editingSchedule ? 'Save Changes' : 'Publish Schedule'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Cancel Schedule Modal */}
      <Modal
        isOpen={Boolean(cancellingSchedule)}
        onClose={() => setCancellingSchedule(null)}
        title="Cancel Class Session"
        subtitle={cancellingSchedule ? `${cancellingSchedule.batch} • ${cancellingSchedule.date}` : ''}
      >
        <div className="space-y-4">
          <textarea
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Reason for cancellation (notifies Coach Portal automatically)..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]"
          />
          <label className="flex items-center gap-2 text-xs font-bold text-[#172B50] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={cancelGrantCredit}
              onChange={(e) => setCancelGrantCredit(e.target.checked)}
              className="w-3.5 h-3.5 accent-[#F4510B] cursor-pointer"
            />
            <span>Give enrolled kids a comp credit for this class</span>
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCancellingSchedule(null)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
            >
              Keep Session
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!cancellingSchedule) return;
                const res = await cancelClassSchedule(cancellingSchedule.id, cancelReason, cancelGrantCredit);
                // On a refusal the server's message is shown (toast) and the dialog stays open.
                if (res?.success) setCancellingSchedule(null);
              }}
              className="px-4 py-2 rounded-xl text-xs font-black bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
            >
              Confirm Cancellation
            </button>
          </div>
        </div>
      </Modal>

      {/* Slide-over Drawer: Assign Replacement Coach (Matches Reference 1) */}
      {replacementDrawerSchedule && (
        <div className="fixed inset-0 z-50 flex justify-end animate-in fade-in duration-200">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
            onClick={() => setReplacementDrawerSchedule(null)}
          />

          <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col z-50 overflow-hidden animate-in slide-in-from-right duration-300">
            {/* Header */}
            <div className="p-5 border-b border-[#172B5014] flex items-center justify-between bg-white">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#FFF4E8] text-[#F4510B] flex items-center justify-center shrink-0">
                  <ArrowLeftRight className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-black text-[#172B50]">
                    {isFirstAssignment ? 'Assign Coach' : 'Assign Replacement Coach'}
                  </h3>
                  <p className="text-[11px] text-[#172B50]/65 font-medium">
                    {isFirstAssignment ? 'Choose the coach of this class' : 'Emergency replacement for a scheduled class'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReplacementDrawerSchedule(null)}
                className="w-8 h-8 rounded-xl text-slate-400 hover:text-[#172B50] hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Drawer Body */}
            <form onSubmit={handleConfirmReplacement} className="flex-1 flex flex-col justify-between overflow-hidden">
              <div className="p-5 space-y-4 overflow-y-auto flex-1">
                {/* Class Details Card */}
                <div className="p-3.5 rounded-2xl bg-[#FFF5ED] border border-[#F4510B30] space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-black text-[#F4510B]">
                    <CalendarIcon className="w-3.5 h-3.5" />
                    <span>Class Details</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <span className="text-[10px] text-[#172B50]/60 font-semibold block">Date</span>
                      <span className="font-extrabold text-[#172B50]">
                        {formatSessionDate(replacementDrawerSchedule.date)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#172B50]/60 font-semibold block">Location</span>
                      <span className="font-extrabold text-[#172B50]">
                        {replacementDrawerSchedule.location}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#172B50]/60 font-semibold block">Batch</span>
                      <span className="font-extrabold text-[#172B50]">
                        {replacementDrawerSchedule.batch}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#172B50]/60 font-semibold block">Timing</span>
                      <span className="font-extrabold text-[#172B50]">
                        {replacementDrawerSchedule.timingDisplay || `${replacementDrawerSchedule.startTime} - ${replacementDrawerSchedule.endTime}`}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Original Coach Section */}
                {!isFirstAssignment && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#172B50]">Original Coach</label>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-[#172B5014]">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-[#172B50] text-white flex items-center justify-center font-black text-xs shrink-0">
                        {replacementDrawerSchedule.coachName?.charAt(0) || 'C'}
                      </div>
                      <div>
                        <span className="text-xs font-extrabold text-[#172B50] block">
                          {replacementDrawerSchedule.coachName}
                        </span>
                        <span className="text-[10px] text-[#172B50]/60">Primary Assigned Coach</span>
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-600 border border-rose-200">
                      Unavailable
                    </span>
                  </div>
                </div>
                )}

                {/* Replacement Coach Selection */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-[#172B50]">
                    {isFirstAssignment ? 'Coach *' : 'Replacement Coach *'}
                  </label>
                  <select
                    required
                    value={replacementCoachId}
                    onChange={(e) => {
                      setReplacementCoachId(e.target.value);
                      setReplacementError('');
                    }}
                    className="w-full px-3 py-2.5 text-xs font-bold rounded-xl border border-[#172B5022] text-[#172B50] bg-white focus:outline-none focus:border-[#F4510B]"
                  >
                    <option value="">Select an eligible coach...</option>
                    {replacementCoachOptions.map((opt) => (
                      <option
                        key={opt.coach.id}
                        value={opt.coach.id}
                        disabled={!opt.available}
                      >
                        {opt.coach.name} {!opt.available ? `(${opt.reason})` : '— Available'}
                      </option>
                    ))}
                  </select>

                  {/* Selected Coach Preview Card with Available Badge */}
                  {selectedReplacementCoachOption && (
                    <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-50/60 border border-emerald-200">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center font-black text-xs shrink-0">
                          {selectedReplacementCoachOption.coach.name?.charAt(0) || 'R'}
                        </div>
                        <div>
                          <span className="text-xs font-extrabold text-[#172B50] block">
                            {selectedReplacementCoachOption.coach.name}
                          </span>
                          <span className="text-[10px] text-emerald-800 font-semibold">
                            {selectedReplacementCoachOption.coach.specialization || 'Academy Coach'}
                          </span>
                        </div>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                        Available
                      </span>
                    </div>
                  )}
                </div>

                {/* Reason for Replacement */}
                {isFirstAssignment ? (
                  <label className="flex items-start gap-2 text-xs font-bold text-[#172B50] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={assignWholeBatch}
                      onChange={(e) => setAssignWholeBatch(e.target.checked)}
                      className="mt-0.5 accent-[#F4510B]"
                    />
                    <span>Also assign to this batch&apos;s other classes in the 8 weeks from this date</span>
                  </label>
                ) : (
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#172B50]">
                    Reason for Replacement *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={replacementReason}
                    onChange={(e) => {
                      setReplacementReason(e.target.value);
                      setReplacementError('');
                    }}
                    placeholder="e.g. Coach A - emergency leave"
                    className="w-full px-3 py-2.5 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]"
                  />
                </div>
                )}

                {/* Error Message */}
                {replacementError && (
                  <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{replacementError}</span>
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="p-4 border-t border-[#172B5014] flex items-center justify-end gap-2.5 bg-slate-50/80">
                <button
                  type="button"
                  onClick={() => setReplacementDrawerSchedule(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] bg-white border border-[#172B5020] hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-black bg-[#F4510B] text-white hover:bg-[#d84306] shadow-sm cursor-pointer active:scale-95 transition-all"
                >
                  {isFirstAssignment ? 'Assign Coach' : 'Confirm Replacement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Class Details Modal */}
      <Modal
        isOpen={Boolean(viewingClassSchedule)}
        onClose={() => setViewingClassSchedule(null)}
        title={viewingClassSchedule ? `Class Details: ${viewingClassSchedule.className || viewingClassSchedule.batch}` : 'Class Details'}
        subtitle={
          viewingClassSchedule
            ? `${viewingClassSchedule.location} • ${formatSessionDate(viewingClassSchedule.date)} • ${viewingClassSchedule.timingDisplay || `${viewingClassSchedule.startTime} - ${viewingClassSchedule.endTime}`}`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {viewingClassSchedule && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 rounded-2xl bg-[#FFF4E8]/60 border border-[#172B5012] text-xs">
              <div>
                <span className="text-[10px] text-[#172B50]/60 font-semibold block">Program</span>
                <span className="font-extrabold text-[#F4510B]">{viewingClassSchedule.program}</span>
              </div>
              <div>
                <span className="text-[10px] text-[#172B50]/60 font-semibold block">Location</span>
                <span className="font-extrabold text-[#172B50]">{viewingClassSchedule.location}</span>
              </div>
              <div>
                <span className="text-[10px] text-[#172B50]/60 font-semibold block">Batch</span>
                <span className="font-extrabold text-[#172B50]">{viewingClassSchedule.batch}</span>
              </div>
              <div>
                <span className="text-[10px] text-[#172B50]/60 font-semibold block">Capacity</span>
                <span className="font-extrabold text-[#172B50]">{viewingClassSchedule.capacity || 20} Students</span>
              </div>
            </div>

            {/* Coach Assignment Details */}
            <div className="space-y-2 p-3.5 rounded-2xl bg-white border border-[#172B5014]">
              <h4 className="text-xs font-black text-[#172B50] flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-[#F4510B]" />
                Coach Faculty Assignment
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] text-slate-500 font-semibold block">Primary Coach</span>
                  <span
                    className={`font-extrabold ${
                      viewingClassSchedule.replacement?.status === 'Active'
                        ? 'line-through text-slate-400'
                        : 'text-[#172B50]'
                    }`}
                  >
                    {viewingClassSchedule.coachName}
                  </span>
                  {viewingClassSchedule.replacement?.status === 'Active' && (
                    <span className="text-[10px] font-bold text-rose-600 block mt-0.5">
                      (Unavailable — Emergency Replacement Active)
                    </span>
                  )}
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] text-slate-500 font-semibold block">Assistant / Coach 2</span>
                  <span className="font-extrabold text-[#172B50]">
                    {viewingClassSchedule.additionalCoaches?.length > 0
                      ? viewingClassSchedule.additionalCoaches.map((c) => c.coachName).join(', ')
                      : 'None Assigned'}
                  </span>
                </div>
              </div>

              {viewingClassSchedule.replacement && viewingClassSchedule.replacement.status === 'Active' && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1.5 mt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-emerald-900 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-emerald-700" />
                      Active Emergency Cover
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      Temporary Coach
                    </span>
                  </div>
                  <p className="text-xs text-[#172B50]">
                    <span className="font-bold">Cover Coach:</span>{' '}
                    <span className="font-extrabold text-emerald-900">
                      {viewingClassSchedule.replacement.replacementCoachName}
                    </span>
                  </p>
                  <p className="text-xs text-[#172B50]">
                    <span className="font-bold">Reason:</span> "{viewingClassSchedule.replacement.reason}"
                  </p>
                </div>
              )}
            </div>

            {/* Enrolled Students Roster */}
            <div className="p-3.5 rounded-2xl bg-white border border-[#172B5014] space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black text-[#172B50] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#F4510B]" />
                  Enrolled Students ({enrolledStudentsForViewingSchedule.length})
                </h4>
              </div>

              {enrolledStudentsForViewingSchedule.length === 0 ? (
                <p className="text-xs text-[#172B50]/60 italic py-2">
                  No active students currently enrolled in this specific batch &amp; center.
                </p>
              ) : (
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                  {enrolledStudentsForViewingSchedule.map((st) => (
                    <div key={st.id} className="py-2 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-[#FFF4E8] text-[#F4510B] font-black flex items-center justify-center text-[10px]">
                          {st.name?.charAt(0) || 'S'}
                        </div>
                        <div>
                          <span className="font-bold text-[#172B50] block">{st.name}</span>
                          <span className="text-[10px] text-[#172B50]/60">
                            {st.unifiedJourneyId || st.id} • Parent: {st.parentName || 'N/A'}
                          </span>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700">
                        {st.status || 'Active'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setViewingClassSchedule(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] bg-slate-100 hover:bg-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Revoke Replacement Confirmation Modal */}
      <Modal
        isOpen={Boolean(revokingSchedule)}
        onClose={() => setRevokingSchedule(null)}
        title="Revoke Emergency Replacement"
        subtitle={revokingSchedule ? `${revokingSchedule.batch} • ${revokingSchedule.location}` : ''}
      >
        <div className="space-y-4">
          <p className="text-xs text-[#172B50]">
            Are you sure you want to revoke the emergency cover by{' '}
            <span className="font-bold text-emerald-800">
              {revokingSchedule?.replacement?.replacementCoachName}
            </span>{' '}
            and restore primary coach{' '}
            <span className="font-bold text-[#172B50]">{revokingSchedule?.coachName}</span>?
          </p>
          <textarea
            rows={2}
            value={revokeReason}
            onChange={(e) => setRevokeReason(e.target.value)}
            placeholder="Reason for revoking replacement..."
            className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRevokingSchedule(null)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmRevoke}
              className="px-4 py-2 rounded-xl text-xs font-black bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
            >
              Confirm Revocation
            </button>
          </div>
        </div>
      </Modal>

      {/* Quick Action Modal: Duplicate Day */}
      <Modal
        isOpen={isDuplicateDayModalOpen}
        onClose={() => setIsDuplicateDayModalOpen(false)}
        title="Duplicate Day's Schedule"
        subtitle={`Copy ${dailySchedules.length} session(s) from ${formatSessionDate(focusDate)} to another date.`}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#172B50] mb-1">
              Select Target Date *
            </label>
            <input
              type="date"
              required
              value={duplicateTargetDate}
              onChange={(e) => setDuplicateTargetDate(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white font-semibold focus:outline-none focus:border-[#F4510B]"
            />
          </div>

          <div className="p-3 rounded-xl bg-[#FFF4E8]/60 border border-[#F4510B25] text-xs text-[#172B50] space-y-1">
            <span className="font-black text-[#F4510B] block">Duplicate Info:</span>
            <p className="text-[11px] text-[#172B50]/75">
              All {dailySchedules.length} active sessions from {formatSessionDate(focusDate)} will be duplicated onto the selected target date. Conflicting slots will be automatically protected.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsDuplicateDayModalOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmDuplicateDay}
              disabled={!duplicateTargetDate}
              className="px-5 py-2 rounded-xl text-xs font-black bg-[#F4510B] text-white hover:bg-[#d84306] disabled:opacity-50 cursor-pointer shadow-xs active:scale-95 transition-all"
            >
              Confirm Duplicate
            </button>
          </div>
        </div>
      </Modal>

      {/* Quick Action Modal: Copy from Another Day */}
      <Modal
        isOpen={isCopyFromDayModalOpen}
        onClose={() => setIsCopyFromDayModalOpen(false)}
        title="Copy from Another Day"
        subtitle={`Import scheduled sessions from another date into ${formatSessionDate(focusDate)}.`}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#172B50] mb-1">
              Select Source Date to Copy From *
            </label>
            <input
              type="date"
              required
              value={copySourceDate}
              onChange={(e) => setCopySourceDate(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white font-semibold focus:outline-none focus:border-[#F4510B]"
            />
          </div>

          {copySourceDate && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-[#172B50] space-y-1">
              <span className="font-bold block">
                Found {(data.classSchedules || []).filter((s) => s.date === copySourceDate && s.status !== 'Cancelled').length} session(s) on {formatSessionDate(copySourceDate)}
              </span>
              <p className="text-[11px] text-[#172B50]/70">
                These sessions will be copied into {formatSessionDate(focusDate)}. Conflicting sessions will be safely skipped.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsCopyFromDayModalOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmCopyFromDay}
              disabled={!copySourceDate}
              className="px-5 py-2 rounded-xl text-xs font-black bg-[#F4510B] text-white hover:bg-[#d84306] disabled:opacity-50 cursor-pointer shadow-xs active:scale-95 transition-all"
            >
              Import Sessions
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
