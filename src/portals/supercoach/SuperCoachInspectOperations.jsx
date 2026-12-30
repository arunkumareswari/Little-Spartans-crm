import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Dumbbell,
  Layers,
  MapPin,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  AlertTriangle,
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { isActiveKid } from '../../features/attendance/dayRegister';
import { useAttendanceApi } from '../../features/attendance/useAttendanceApi';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import { useQuery } from '@tanstack/react-query';
import { compensationSummary, listBookings } from '../../services/compensation';
import { bookingStatus, classTime, coachText } from '../../features/attendance/compensationView';
import { formatDay } from '../../features/scheduling/sessionAdapter';
import { ATTENDANCE_APPROVAL_STATUSES, ATTENDANCE_STATUSES } from '../../services/attendanceService';
import { DateInput } from '../../components/common/DateTimeInputs';
import AppSelect from '../../components/common/AppSelect';

const INSPECT_TABS = [
  { id: 'overview', label: 'Overview', icon: Layers },
  { id: 'students', label: 'Kids', icon: Users },
  { id: 'classes', label: 'Classes', icon: Calendar },
  { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
  { id: 'courts', label: 'Courts & Arenas', icon: Building2 },
  { id: 'equipment', label: 'Equipment', icon: Dumbbell },
  { id: 'compensation', label: 'Compensation', icon: RefreshCw },
];

export default function SuperCoachInspectOperations({
  data: dataProp = null,
  locationName,
  locationObj,
  superCoachProfile,
  onBackToHub,
  onNavigatePortalTab,
}) {
  const crm = useCrm();
  // The portal passes server data; marks, batches and the kids seen in them come from the attendance API (view only).
  const onApi = Boolean(dataProp);
  const attendanceApi = useAttendanceApi(onApi, { viewOnly: true });
  const data = useMemo(() => {
    if (!onApi) return crm.data;
    const a = attendanceApi.data;
    return {
      ...dataProp,
      classes: a.classes,
      students: a.students,
      attendanceRecords: a.attendanceRecords,
      compensationRequests: null,
    };
  }, [onApi, crm.data, dataProp, attendanceApi.data]);
  // Compensation classes at this centre: view only here; booking is under Attendance, Compensation & Location.
  const summaryQuery = useQuery({
    queryKey: ['compensations', 'summary', locationObj?.id],
    queryFn: () => compensationSummary(locationObj.id),
    enabled: onApi && Boolean(locationObj?.id),
  });
  const compSummary = summaryQuery.data || null;
  const bookingsQuery = useQuery({
    queryKey: ['compensations', 'bookings', locationObj?.id],
    queryFn: () => listBookings({ centerId: locationObj.id }),
    enabled: onApi && Boolean(locationObj?.id),
  });
  const compBookings = (bookingsQuery.data || []).filter((b) => b.status !== 'CANCELLED');
  const [activeSubTab, setActiveSubTab] = useState('overview');
  const [selectedDate, setSelectedDate] = useState(() => todayLocalIso());
  const [studentSearch, setStudentSearch] = useState('');
  const [programFilter, setProgramFilter] = useState('All');

  const normLoc = (val) => String(val || '').trim().toLowerCase();
  const targetLoc = normLoc(locationName);

  // Scoped data for the selected location ONLY
  const locCoaches = useMemo(
    () => (data.coaches || []).filter((c) => (c.centerNames || [c.center]).some((n) => normLoc(n) === targetLoc) && c.status !== 'Inactive'),
    [data.coaches, targetLoc]
  );

  const locStudents = useMemo(
    () => (data.students || []).filter((s) => normLoc(s.center) === targetLoc && isActiveKid(s)),
    [data.students, targetLoc]
  );

  const locClasses = useMemo(
    () => (data.classes || []).filter((c) => normLoc(c.center || c.location) === targetLoc && c.status !== 'Cancelled'),
    [data.classes, targetLoc]
  );

  const locSchedules = useMemo(
    () => (data.classSchedules || []).filter((s) => normLoc(s.location || s.center) === targetLoc && s.status !== 'Cancelled'),
    [data.classSchedules, targetLoc]
  );

  const selectedWeekday = useMemo(() => {
    const d = new Date(`${selectedDate}T00:00:00`);
    return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()] || '';
  }, [selectedDate]);

  const todaysLocSchedules = useMemo(
    () =>
      locSchedules
        // A dated class matches its date only; undated sample rows match the weekday.
        .filter((s) => (s.date ? s.date === selectedDate : s.weekday === selectedWeekday || s.dayOfWeek === selectedWeekday))
        .sort((a, b) => String(a.startTime || '').localeCompare(String(b.startTime || ''))),
    [locSchedules, selectedDate, selectedWeekday]
  );

  const locCourts = useMemo(() => {
    // Server courts are names only: no capacity or maintenance state is recorded.
    if (onApi) return (locationObj?.courts || []).map((name) => ({ id: name, name, status: 'Listed', capacity: '—', maintenanceStatus: '—' }));
    if (Array.isArray(locationObj?.courts) && locationObj.courts.length > 0) return locationObj.courts;
    if (Array.isArray(locationObj?.arenas) && locationObj.arenas.length > 0) return locationObj.arenas;
    const uniqueVenues = Array.from(
      new Set(locSchedules.map((s) => s.venue).filter(Boolean))
    );
    if (uniqueVenues.length > 0) {
      return uniqueVenues.map((v, idx) => ({
        id: `CRT-${idx + 1}`,
        name: v,
        capacity: 16,
        status: 'Available',
        maintenanceStatus: 'Operational',
      }));
    }
    return [
      { id: 'CRT-1', name: `${locationName} Main Arena`, capacity: 20, status: 'Available', maintenanceStatus: 'Operational' },
    ];
  }, [locationObj, locSchedules, locationName, onApi]);

  const locEquipment = useMemo(
    () => (data.equipment || [])
      .filter((eq) => normLoc(eq.location || eq.center) === targetLoc)
      .map((eq) => (onApi ? { ...eq, totalQuantity: eq.totalQty, availableQuantity: eq.availableQty, damagedQuantity: eq.damagedQty } : eq)),
    [data.equipment, targetLoc, onApi]
  );

  const locAttendanceRecords = useMemo(
    () => (data.attendanceRecords || []).filter((r) => normLoc(r.location || r.center) === targetLoc && r.date === selectedDate),
    [data.attendanceRecords, targetLoc, selectedDate]
  );

  const locCoachAttendance = useMemo(
    () => (data.coachAttendanceRecords || []).filter((r) => normLoc(r.locationName || r.location) === targetLoc && r.date === selectedDate),
    [data.coachAttendanceRecords, targetLoc, selectedDate]
  );

  // Approved-only Turnout %
  const attendanceSummary = useMemo(() => {
    const present = locAttendanceRecords.filter((r) => r.status === ATTENDANCE_STATUSES.PRESENT).length;
    const absent = locAttendanceRecords.filter((r) => r.status === ATTENDANCE_STATUSES.ABSENT).length;
    // On the API: kids enrolled in the batches that had a class here that day.
    const expected = onApi
      ? (data.classes || [])
          .filter((b) => todaysLocSchedules.some((s) => s.batchId === b.id))
          .reduce((n, b) => n + (b.enrolled || 0), 0)
      : locStudents.length;
    const notMarked = Math.max(0, expected - (present + absent));
    const approvedPresent = locAttendanceRecords.filter(
      (r) => r.status === ATTENDANCE_STATUSES.PRESENT && r.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED
    ).length;
    const approvedAbsent = locAttendanceRecords.filter(
      (r) => r.status === ATTENDANCE_STATUSES.ABSENT && r.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED
    ).length;
    const approvedTotal = approvedPresent + approvedAbsent;
    const turnoutPct = approvedTotal > 0 ? Math.round((approvedPresent / approvedTotal) * 100) : 0;
    return { present, absent, notMarked, turnoutPct, approvedTotal };
  }, [locAttendanceRecords, locStudents.length, onApi, data.classes, todaysLocSchedules]);

  const locCompRequests = useMemo(
    () => (data.compensationRequests === null ? null : (data.compensationRequests || []).filter((c) => normLoc(c.location || c.center) === targetLoc)),
    [data.compensationRequests, targetLoc]
  );

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return locStudents.filter((s) => {
      const matchProg = programFilter === 'All' || s.program === programFilter;
      const matchQ =
        !q ||
        (s.name || '').toLowerCase().includes(q) ||
        (s.id || '').toLowerCase().includes(q) ||
        (s.parentName || '').toLowerCase().includes(q);
      return matchProg && matchQ;
    });
  }, [locStudents, studentSearch, programFilter]);

  const programsList = useMemo(
    () => Array.from(new Set(locStudents.map((s) => s.program).filter(Boolean))),
    [locStudents]
  );

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#172B50]/65">
            <button
              type="button"
              onClick={onBackToHub}
              className="inline-flex items-center gap-1 text-[#F4510B] hover:underline cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Operations Hub
            </button>
            <span>→</span>
            <span className="text-[#172B50]">Inspect Operations</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-black text-[#172B50] tracking-tight">
              {locationName} Inspect Operations
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-extrabold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              {locationObj?.status || 'Operational'}
            </span>
          </div>
          {locationObj?.address && (
            <p className="text-xs text-[#172B50]/65 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#F4510B] shrink-0" />
              <span>{locationObj.address}</span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <DateInput
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-[#172B5018] bg-[#FFF9F2] text-xs font-bold text-[#172B50] outline-none focus:border-[#F4510B]"
          />
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#FFF4E8] border border-[#F4510B]/20 text-xs font-bold text-[#172B50]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#F4510B]" />
            <span>{superCoachProfile?.name || 'Super Coach'}</span>
          </div>
        </div>
      </div>

      {/* 7 Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {INSPECT_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#F4510B] text-white shadow-xs'
                  : 'bg-white text-[#172B50] border border-[#172B5014] hover:bg-[#FFF4E8]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-[#F4510B]'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. OVERVIEW TAB */}
      {activeSubTab === 'overview' && (
        <div className="space-y-4">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              { label: 'Coaches', value: locCoaches.length, sub: 'Assigned to location', icon: Users, bg: 'bg-[#FFF4E8]', iconColor: 'text-[#F4510B]' },
              { label: 'Kids', value: onApi ? (data.classes || []).filter((b) => normLoc(b.center) === targetLoc).reduce((n, b) => n + (b.enrolled || 0), 0) : locStudents.length, sub: 'Active enrolled', icon: Users, bg: 'bg-emerald-50', iconColor: 'text-emerald-600' },
              { label: 'Active Classes', value: locClasses.length || locSchedules.length, sub: 'Scheduled & active', icon: Calendar, bg: 'bg-sky-50', iconColor: 'text-sky-600' },
              { label: 'Courts & Arenas', value: locCourts.length, sub: 'Training areas', icon: Building2, bg: 'bg-purple-50', iconColor: 'text-purple-600' },
            ].map((k) => {
              const Icon = k.icon;
              return (
                <div key={k.label} className="bg-white border border-[#172B5014] shadow-xs flex flex-col justify-between rounded-2xl p-4 h-[98px] overflow-hidden relative">
                  <div className="flex items-start justify-between gap-2">
                    <span className="pr-12 text-xs font-bold text-[#172B50]/75">{k.label}</span>
                    <div className={`absolute top-4 right-4 w-11 h-11 rounded-xl ${k.bg} flex items-center justify-center shrink-0`}>
                      <Icon className={`w-4 h-4 ${k.iconColor}`} />
                    </div>
                  </div>
                  <div className="mt-1">
                    <p className="text-2xl font-black text-[#172B50] leading-none">{k.value}</p>
                    <p className="text-[11px] text-[#172B50]/60 font-medium mt-1">{k.sub}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Today's Classes + Today's Attendance + Quick Actions */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Today's Classes */}
            <div className="lg:col-span-2 bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-black text-[#172B50]">Today&apos;s Classes ({todaysLocSchedules.length})</h3>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('classes')}
                  className="text-xs font-bold text-[#F4510B] hover:underline cursor-pointer"
                >
                  View Schedule →
                </button>
              </div>
              {todaysLocSchedules.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#172B50]/60 bg-[#FFF9F2] rounded-xl border border-[#F4510B]/15">
                  No classes scheduled for {locationName} on {selectedDate}.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#172B5012] text-[10.5px] uppercase text-[#172B50]/60">
                        <th className="py-2 pr-3">Time</th>
                        <th className="py-2 pr-3">Program / Batch</th>
                        <th className="py-2 pr-3">Coach</th>
                        <th className="py-2 pr-3">Court</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#172B500C]">
                      {todaysLocSchedules.map((cls) => (
                        <tr key={cls.id} className="hover:bg-[#FFF9F2]">
                          <td className="py-2.5 pr-3 font-bold text-[#172B50] whitespace-nowrap">{cls.timingDisplay || cls.startTime || '—'}</td>
                          <td className="py-2.5 pr-3 font-bold text-[#172B50]">{cls.program} – {cls.batch || cls.className}</td>
                          <td className="py-2.5 pr-3 text-[#172B50]/80">{cls.coachName || 'Unassigned'}</td>
                          <td className="py-2.5 pr-3 text-[#172B50]/80">{cls.venue || (onApi ? '—' : 'Main Court')}</td>
                          <td className="py-2.5">
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10.5px] font-bold">
                              {cls.status || 'Scheduled'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Today's Attendance & Quick Actions */}
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs">
                <h3 className="text-sm font-black text-[#172B50] mb-3">Today&apos;s Attendance</h3>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                    <span className="text-[10.5px] font-bold text-emerald-700">Present</span>
                    <p className="text-lg font-black text-emerald-900">{attendanceSummary.present}</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                    <span className="text-[10.5px] font-bold text-rose-700">Absent</span>
                    <p className="text-lg font-black text-rose-900">{attendanceSummary.absent}</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[10.5px] font-bold text-slate-600">Not Marked</span>
                    <p className="text-lg font-black text-slate-800">{attendanceSummary.notMarked}</p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#FFF4E8] border border-[#F4510B]/20">
                    <span className="text-[10.5px] font-bold text-[#F4510B]">Turnout %</span>
                    <p className="text-lg font-black text-[#172B50]">{attendanceSummary.turnoutPct}%</p>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs">
                <h3 className="text-sm font-black text-[#172B50] mb-3">Quick Actions</h3>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigatePortalTab('attendance')}
                    className="p-2.5 rounded-xl bg-[#FFF3E8] border border-[#FFD5BD] text-[#172B50] hover:bg-[#FFE8D6] text-xs font-extrabold flex flex-col items-center gap-1.5 cursor-pointer"
                  >
                    <ClipboardCheck className="w-4 h-4 text-[#F4510B]" />
                    <span>Mark Attendance</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigatePortalTab('schedules')}
                    className="p-2.5 rounded-xl bg-[#FFF3E8] border border-[#FFD5BD] text-[#172B50] hover:bg-[#FFE8D6] text-xs font-extrabold flex flex-col items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-[#F4510B]" />
                    <span>Add Class</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('compensation')}
                    className="p-2.5 rounded-xl bg-[#FFF3E8] border border-[#FFD5BD] text-[#172B50] hover:bg-[#FFE8D6] text-xs font-extrabold flex flex-col items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4 text-[#F4510B]" />
                    <span>Compensation Classes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigatePortalTab('equipment')}
                    className="p-2.5 rounded-xl bg-[#FFF3E8] border border-[#FFD5BD] text-[#172B50] hover:bg-[#FFE8D6] text-xs font-extrabold flex flex-col items-center gap-1.5 cursor-pointer"
                  >
                    <AlertTriangle className="w-4 h-4 text-[#F4510B]" />
                    <span>Report Issue</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. STUDENTS TAB */}
      {activeSubTab === 'students' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-black text-[#172B50]">{locationName} Kids ({filteredStudents.length})</h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#172B50]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Search kid or ID..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-[#172B5018] text-xs font-semibold text-[#172B50] outline-none focus:border-[#F4510B]"
                />
              </div>
              <AppSelect
                value={programFilter}
                onChange={(e) => setProgramFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-[#172B5018] text-xs font-bold text-[#172B50] bg-white outline-none"
              >
                <option value="All">All Programs</option>
                {programsList.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </AppSelect>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#172B5012] text-[10.5px] uppercase text-[#172B50]/60">
                  <th className="py-2 pr-3">Kid Name</th>
                  <th className="py-2 pr-3">Kid ID</th>
                  <th className="py-2 pr-3">Parent Name</th>
                  <th className="py-2 pr-3">Program</th>
                  <th className="py-2 pr-3">Batch</th>
                  <th className="py-2">Enrollment Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172B500C]">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#172B50]/60">No kids found at {locationName}.</td>
                  </tr>
                ) : (
                  filteredStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-[#FFF9F2]">
                      <td className="py-2.5 pr-3 font-bold text-[#172B50]">{s.name}</td>
                      <td className="py-2.5 pr-3 text-[11px] text-[#F4510B]">{s.id}</td>
                      <td className="py-2.5 pr-3 text-[#172B50]/80">{s.parentName || '—'}</td>
                      <td className="py-2.5 pr-3 text-[#172B50]/80">{s.program || '—'}</td>
                      <td className="py-2.5 pr-3 text-[#172B50]/80">{s.batch || s.batchName || '—'}</td>
                      <td className="py-2.5">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10.5px] font-bold">
                          {s.status || 'Active'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. CLASSES TAB */}
      {activeSubTab === 'classes' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-[#172B50]">{locationName} Classes &amp; Schedules ({locSchedules.length})</h3>
            <button
              type="button"
              onClick={() => onNavigatePortalTab('schedules')}
              className="px-3 py-1.5 rounded-xl bg-[#F4510B] text-white text-xs font-bold cursor-pointer hover:bg-[#d94406]"
            >
              Manage Full Timetable
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#172B5012] text-[10.5px] uppercase text-[#172B50]/60">
                  <th className="py-2 pr-3">Program</th>
                  <th className="py-2 pr-3">Batch</th>
                  <th className="py-2 pr-3">Coach</th>
                  <th className="py-2 pr-3">Court</th>
                  <th className="py-2 pr-3">Schedule</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172B500C]">
                {locSchedules.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#172B50]/60">No schedules found for {locationName}.</td>
                  </tr>
                ) : (
                  locSchedules.map((cls) => (
                    <tr key={cls.id} className="hover:bg-[#FFF9F2]">
                      <td className="py-2.5 pr-3 font-bold text-[#172B50]">{cls.program}</td>
                      <td className="py-2.5 pr-3 text-[#172B50]/85">{cls.batch || cls.className}</td>
                      <td className="py-2.5 pr-3 text-[#172B50]/80">{cls.coachName || 'Unassigned'}</td>
                      <td className="py-2.5 pr-3 text-[#172B50]/80">{cls.venue || (onApi ? '—' : 'Main Court')}</td>
                      <td className="py-2.5 pr-3 font-semibold text-[#172B50]">{cls.weekday || cls.date} • {cls.timingDisplay || cls.startTime}</td>
                      <td className="py-2.5">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10.5px] font-bold">
                          {cls.status || 'Active'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. ATTENDANCE TAB */}
      {activeSubTab === 'attendance' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-[#172B50]">{locationName} Attendance ({selectedDate})</h3>
            <button
              type="button"
              onClick={() => onNavigatePortalTab('attendance')}
              className="text-xs font-bold text-[#F4510B] hover:underline cursor-pointer"
            >
              Open Full Attendance Oversight →
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/15">
              <p className="font-black text-[#172B50] mb-1">Coach Check-ins ({locCoachAttendance.length})</p>
              {locCoachAttendance.length === 0 ? (
                <p className="text-[#172B50]/60">No coach check-ins recorded for {selectedDate}.</p>
              ) : (
                locCoachAttendance.map((c) => (
                  <div key={c.id} className="flex items-center justify-between py-1 border-b border-[#172B500C] last:border-0">
                    <span className="font-bold text-[#172B50]">{c.coachName}</span>
                    <span className="text-emerald-700 font-semibold">{c.checkInTime || c.status}</span>
                  </div>
                ))
              )}
            </div>
            <div className="p-3 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/15">
              <p className="font-black text-[#172B50] mb-1">Kid Attendance ({locAttendanceRecords.length})</p>
              <p className="text-[#172B50]/75">
                Present: <strong>{attendanceSummary.present}</strong> • Absent: <strong>{attendanceSummary.absent}</strong> • Turnout: <strong>{attendanceSummary.turnoutPct}%</strong>
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 5. COURTS & ARENAS TAB */}
      {activeSubTab === 'courts' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {locCourts.map((court) => (
            <div key={court.id || court.name} className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-black text-[#172B50]">{court.name}</h4>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10.5px] font-bold">
                  {court.status || 'Available'}
                </span>
              </div>
              <p className="text-xs text-[#172B50]/70">Capacity: <strong>{court.capacity || 16}</strong>{court.capacity === '—' ? '' : ' athletes'}</p>
              <p className="text-xs text-[#172B50]/70">Maintenance: <strong>{court.maintenanceStatus || 'Operational'}</strong></p>
            </div>
          ))}
        </div>
      )}

      {/* 6. EQUIPMENT TAB */}
      {activeSubTab === 'equipment' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs">
          <h3 className="text-sm font-black text-[#172B50] mb-3">{locationName} Equipment ({locEquipment.length})</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#172B5012] text-[10.5px] uppercase text-[#172B50]/60">
                  <th className="py-2 pr-3">Equipment Name</th>
                  <th className="py-2 pr-3">Total</th>
                  <th className="py-2 pr-3">Available</th>
                  <th className="py-2 pr-3">Damaged</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172B500C]">
                {locEquipment.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#172B50]/60">No equipment records for {locationName}.</td>
                  </tr>
                ) : (
                  locEquipment.map((eq) => (
                    <tr key={eq.id} className="hover:bg-[#FFF9F2]">
                      <td className="py-2.5 pr-3 font-bold text-[#172B50]">{eq.name}</td>
                      <td className="py-2.5 pr-3 font-bold">{eq.totalQuantity ?? eq.quantity ?? 0}</td>
                      <td className="py-2.5 pr-3 text-emerald-700 font-bold">{eq.availableQuantity ?? eq.available ?? 0}</td>
                      <td className="py-2.5 pr-3 text-rose-700 font-bold">{eq.damagedQuantity ?? eq.damaged ?? 0}</td>
                      <td className="py-2.5">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10.5px] font-bold">
                          {eq.condition || eq.status || 'Good'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 7. COMPENSATION TAB */}
      {activeSubTab === 'compensation' && (
        <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {[
            { label: 'Pending Kid Allocations', value: onApi ? (compSummary ? compSummary.pendingAllocations : '—') : locCompRequests.filter((r) => ['Pending Allocation', 'Pending', 'Approved'].includes(r.status)).length },
            { label: 'Scheduled Compensation', value: onApi ? (compSummary ? compSummary.scheduled : '—') : locCompRequests.filter((r) => r.status === 'Scheduled').length },
            { label: 'Completed Compensation', value: onApi ? (compSummary ? compSummary.completed : '—') : locCompRequests.filter((r) => r.status === 'Completed').length },
          ].map((item) => (
            <div key={item.label} className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs">
              <p className="text-xs font-bold text-[#172B50]/75">{item.label}</p>
              <p className="text-2xl font-black text-[#172B50] mt-2">{item.value}</p>
            </div>
          ))}
        </div>
        {onApi && (
          <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs overflow-x-auto">
            <table className="w-full text-left text-xs text-[#172B50]">
              <thead className="bg-[#FFF4E8] text-[10.5px] font-extrabold uppercase tracking-wider"><tr><th className="py-3 px-4">Kid</th><th className="py-3 px-3">Missed class</th><th className="py-3 px-3">Compensation class</th><th className="py-3 px-4">Status</th></tr></thead>
              <tbody className="divide-y divide-[#172B5010]">
                {compBookings.length === 0 ? (
                  <tr><td colSpan={4} className={`py-10 text-center ${bookingsQuery.error ? 'font-bold text-rose-700' : 'opacity-60'}`}>{bookingsQuery.isLoading ? 'Loading...' : bookingsQuery.error ? bookingsQuery.error.message : 'No compensation classes booked here.'}</td></tr>
                ) : compBookings.map((b) => {
                  const status = bookingStatus(b);
                  return (
                    <tr key={b.id}>
                      <td className="py-3 px-4 font-black">{b.child.name}<span className="block text-[11px] font-normal opacity-60">{b.child.code}</span></td>
                      <td className="py-3 px-3">{formatDay(b.missed.sessionDate)}<span className="block text-[11px] opacity-60">{b.missed.batchName}</span></td>
                      <td className="py-3 px-3 font-bold">{classTime(b.session)}<span className="block text-[11px] font-normal opacity-60">{b.session.batch.name} · {coachText(b.session.coaches)}</span></td>
                      <td className="py-3 px-4"><span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border whitespace-nowrap ${status.style}`}>{status.label}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </div>
      )}
    </div>
  );
}
