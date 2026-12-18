import React, { useState } from 'react';
import {
  MapPin,
  Users,
  UserCheck,
  Calendar,
  CalendarDays,
  Activity,
  Plus,
  CheckCircle2,
  Package,
  Clock,
  ArrowRight,
  AlertTriangle,
  BarChart2,
  Building2,
  ShieldCheck,
  Award
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import Modal from '../../components/common/Modal';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';

export default function SuperCoachDashboardView({
  data: dataProp = null,
  kpis,
  scopedLocations,
  scopedStudents,
  scopedCoaches,
  locationFilteredCoaches,
  todayClasses,
  assignedLocations,
  setSelectedLocation,
  setActiveTab,
  setIsCreateScheduleModalOpen,
  handleOpenIssueModal,
  handleOpenReassign
}) {
  const crm = useCrm();
  const { currentUser, addToast } = crm;
  // The portal passes server data; check-in and check-out belong to the coach portal (the Super Coach has no coach_attendance:self).
  const data = dataProp || crm.data;
  const onApi = Boolean(dataProp);
  const fromCoachPortal = () => addToast('Check-in and check-out are done from the Coach portal.', 'warning');
  const checkInCoach = onApi ? fromCoachPortal : crm.checkInCoach;
  const checkOutCoach = onApi ? fromCoachPortal : crm.checkOutCoach;
  const hasSavedStudentAttendanceToday = onApi ? null : crm.hasSavedStudentAttendanceToday;
  const [selectedSession, setSelectedSession] = useState(null);
  const [myClassesTab, setMyClassesTab] = useState('conducting');
  const todayYmd = todayLocalIso();

  const allLocSchedules = (data.classSchedules || []).filter((s) => {
    if (s.status === 'Cancelled') return false;
    if (!s.location && !s.center) return true;
    const loc = String(s.location || s.center).toLowerCase();
    return (assignedLocations || []).some((a) => String(a).toLowerCase() === loc);
  });
  const upcomingSchedulesCount = allLocSchedules.filter(
    (s) => !s.status || s.status === 'Scheduled' || s.status === 'Upcoming'
  ).length;
  const completedSchedulesCount = allLocSchedules.filter(
    (s) => s.status === 'Completed'
  ).length;
  const weekDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const fullWeekDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const weeklyCounts = fullWeekDays.map((dayName, idx) => {
    const count = allLocSchedules.filter((s) => {
      const wd = String(s.weekday || s.dayOfWeek || '').toLowerCase();
      if (wd === dayName.toLowerCase()) return true;
      if (s.date) {
        const d = new Date(`${s.date}T00:00:00`);
        const jsDay = d.getDay(); // 0=Sun..6=Sat
        const mappedIdx = jsDay === 0 ? 6 : jsDay - 1;
        return mappedIdx === idx;
      }
      return false;
    }).length;
    return { label: weekDays[idx], count };
  });
  const maxWeeklyCount = Math.max(1, ...weeklyCounts.map((w) => w.count));
  const evalList = (data.evaluations || []).filter((e) => {
    if (!e.location && !e.center) return true;
    const loc = String(e.location || e.center).toLowerCase();
    return (assignedLocations || []).some((a) => String(a).toLowerCase() === loc);
  });
  const pendingEvalsCount = evalList.filter((e) =>
    ['Pending', 'Pending Review', 'Submitted', 'In Review'].includes(e.status)
  ).length;
  const completedEvalsCount = evalList.filter((e) =>
    ['Completed', 'Approved', 'Reviewed'].includes(e.status)
  ).length;
  const scoredEvals = evalList
    .map((e) => Number(e.score ?? e.overallScore ?? e.rating))
    .filter((n) => !Number.isNaN(n) && n > 0);
  const avgEvalScore =
    scoredEvals.length > 0
      ? (scoredEvals.reduce((sum, n) => sum + n, 0) / scoredEvals.length).toFixed(1)
      : null;

  return (
    <div className="space-y-4 sm:space-y-4.5 animate-slide-up">
      
      {/* ============================================================ */}
      {/* 1. TOP SUMMARY CARDS (4 COMPACT HORIZONTAL CARDS)            */}
      {/* ============================================================ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
        
        {/* 1. Authorized Locations */}
        <div 
          onClick={() => setActiveTab('locations')}
          className="bg-[#FFF4E8] rounded-2xl p-3.5 border border-[#F4510B30] shadow-xs flex items-center justify-between hover:border-[#F4510B60] hover:shadow-sm transition-all cursor-pointer group"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#F4510B]/15 text-[#F4510B] border border-[#F4510B30] flex items-center justify-center shrink-0 shadow-2xs">
              <MapPin className="w-4.5 h-4.5 text-[#F4510B]" />
            </div>
            <div>
              <span className="text-[11px] font-bold text-[#172B50]/85 block leading-tight">
                Authorized Locations
              </span>
              <span className="text-xl sm:text-2xl font-black text-[#172B50] leading-none mt-1 block">
                {kpis.assignedLocationsCount}
              </span>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[10.5px] font-black bg-[#DCFCE7] text-[#15803D] border border-[#86EFAC]">
            Active
          </span>
        </div>

        {/* 2. Faculty & Coaches */}
        <div 
          onClick={() => setActiveTab('coaches')}
          className="bg-[#F3EEFF] rounded-2xl p-3.5 border border-[#7C3AED30] shadow-xs flex items-center justify-between hover:border-[#7C3AED60] hover:shadow-sm transition-all cursor-pointer group"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#7C3AED]/15 text-[#7C3AED] border border-[#7C3AED30] flex items-center justify-center shrink-0 shadow-2xs">
              <Users className="w-4.5 h-4.5 text-[#7C3AED]" />
            </div>
            <div>
              <span className="text-[11px] font-bold text-[#172B50]/85 block leading-tight">
                Faculty & Coaches
              </span>
              <span className="text-xl sm:text-2xl font-black text-[#172B50] leading-none mt-1 block">
                {locationFilteredCoaches.length}
              </span>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[10.5px] font-black bg-[#EDE9FE] text-[#6D28D9] border border-[#C4B5FD]">
            {locationFilteredCoaches.length === 0 ? 'Unassigned' : 'Assigned'}
          </span>
        </div>

        {/* 3. Class Schedule */}
        <div 
          onClick={() => setActiveTab('schedules')}
          className="bg-[#ECFDF3] rounded-2xl p-3.5 border border-[#16A34A30] shadow-xs flex items-center justify-between hover:border-[#16A34A60] hover:shadow-sm transition-all cursor-pointer group"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#16A34A]/15 text-[#16A34A] border border-[#16A34A30] flex items-center justify-center shrink-0 shadow-2xs">
              <Calendar className="w-4.5 h-4.5 text-[#16A34A]" />
            </div>
            <div>
              <span className="text-[11px] font-bold text-[#172B50]/85 block leading-tight">
                Class Schedule
              </span>
              <span className="text-xl sm:text-2xl font-black text-[#172B50] leading-none mt-1 block">
                {todayClasses.length}
              </span>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[10.5px] font-black bg-[#DCFCE7] text-[#15803D] border border-[#86EFAC]">
            Today
          </span>
        </div>

        {/* 4. Operations Command */}
        <div 
          onClick={() => setActiveTab('reports')}
          className="bg-[#FFF4E8] rounded-2xl p-3.5 border border-[#F4510B30] shadow-xs flex items-center justify-between hover:border-[#F4510B60] hover:shadow-sm transition-all cursor-pointer group"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#F4510B]/15 text-[#F4510B] border border-[#F4510B30] flex items-center justify-center shrink-0 shadow-2xs">
              <Activity className="w-4.5 h-4.5 text-[#2563EB]" />
            </div>
            <div>
              <span className="text-xs font-black text-[#172B50] block leading-tight">
                Operations Command
              </span>
              <span className="text-[11px] font-semibold text-[#172B50]/75 block leading-tight mt-0.5">
                Super Coach execution
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================ */}
      {/* 2. FOUR MAIN DASHBOARD CARDS IN ONE HORIZONTAL ROW           */}
      {/* ============================================================ */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 items-stretch">
        
        {/* Card A: My Classes (Conducting vs Supervised) */}
        <div className="bg-[#FFF4E8] rounded-[22px] p-4 border border-[#F4510B30] shadow-xs flex flex-col justify-between h-[300px]">
          <div>
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#F4510B18]">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#F4510B]/15 text-[#F4510B] border border-[#F4510B25] flex items-center justify-center shrink-0 shadow-2xs">
                  <CalendarDays className="w-3.5 h-3.5 text-[#F4510B]" />
                </div>
                <h3 className="text-sm font-black text-[#172B50] tracking-tight">
                  My Classes
                </h3>
              </div>
              <div className="inline-flex rounded-lg bg-white border border-[#172B5012] p-0.5 text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => setMyClassesTab('conducting')}
                  className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                    myClassesTab === 'conducting' ? 'bg-[#F4510B] text-white' : 'text-[#172B50]/70 hover:text-[#172B50]'
                  }`}
                >
                  Conducting
                </button>
                <button
                  type="button"
                  onClick={() => setMyClassesTab('supervised')}
                  className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                    myClassesTab === 'supervised' ? 'bg-[#172B50] text-white' : 'text-[#172B50]/70 hover:text-[#172B50]'
                  }`}
                >
                  Supervised
                </button>
              </div>
            </div>

            {(() => {
              const opId = currentUser?.id || 'SC-001';
              const opName = String(currentUser?.name || 'Super Coach').toLowerCase();
              const isOwn = (c) =>
                (c.coachId && c.coachId === opId) ||
                (c.coachName && c.coachName.toLowerCase() === opName);
              const list = myClassesTab === 'conducting'
                ? allLocSchedules.filter(isOwn)
                : allLocSchedules.filter((c) => !isOwn(c));

              if (list.length === 0) {
                return (
                  <div className="py-8 text-center flex flex-col items-center justify-center">
                    <div className="w-10 h-10 rounded-full bg-white text-[#F4510B] flex items-center justify-center mb-1.5 shadow-2xs">
                      <CalendarDays className="w-5 h-5 text-[#F4510B]" />
                    </div>
                    <p className="text-xs font-black text-[#172B50]">
                      {myClassesTab === 'conducting' ? 'No conducting classes' : 'No supervised classes'}
                    </p>
                  </div>
                );
              }

              return (
                <div className="py-2 space-y-1.5 max-h-[185px] overflow-y-auto scrollbar-thin pr-0.5">
                  {list.slice(0, 6).map((cls) => (
                    <div
                      key={cls.id}
                      onClick={() => setSelectedSession(cls)}
                      className="bg-white/90 rounded-xl px-2.5 py-1.5 border border-[#172B500A] flex items-center justify-between gap-2 shadow-2xs hover:border-[#F4510B30] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-[11.5px] font-black text-[#172B50] leading-tight truncate">
                          {cls.program || 'Class'} – {cls.batch || cls.className}
                        </p>
                        <p className="text-[10px] font-medium text-[#172B50]/60 mt-0.5 truncate leading-tight">
                          {cls.location} • {cls.startTime || cls.timingDisplay}
                          {myClassesTab === 'supervised' && cls.coachName ? ` • ${cls.coachName}` : ''}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[9.5px] font-extrabold bg-[#FFF4E8] text-[#F4510B] shrink-0">
                        {cls.status || 'Scheduled'}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          <div className="pt-2.5 border-t border-[#172B500C] flex items-center justify-between text-[11px] font-bold shrink-0">
            <span className="text-[#172B50]/60 uppercase tracking-wider text-[10px]">
              My Class Schedule
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('schedules')}
              className="text-[#F4510B] hover:text-[#d44105] flex items-center gap-1 cursor-pointer"
            >
              <span>View All Classes</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Card B: Faculty & Coaches */}
        <div className="bg-[#F4FAFF] rounded-[22px] p-4 border border-[#0284C718] shadow-2xs flex flex-col justify-between h-[300px]">
          <div>
            <div className="flex items-center gap-2 pb-2.5 border-b border-[#16A34A18]">
              <div className="w-7 h-7 rounded-lg bg-white text-[#0284C7] flex items-center justify-center shrink-0 shadow-2xs">
                <UserCheck className="w-3.5 h-3.5 text-[#0284C7]" />
              </div>
              <div>
                <h3 className="text-sm font-black text-[#172B50] tracking-tight leading-tight">
                  Faculty & Coaches
                </h3>
                <p className="text-[10px] font-medium text-[#172B50]/60 leading-tight">
                  Supervised faculty team
                </p>
              </div>
            </div>

            {locationFilteredCoaches.length === 0 ? (
              <div className="py-8 text-center flex flex-col items-center justify-center">
                <div className="w-10 h-10 rounded-full bg-white text-[#0284C7] flex items-center justify-center mb-1.5 shadow-2xs">
                  <Users className="w-5 h-5 text-[#0284C7]" />
                </div>
                <p className="text-xs font-black text-[#172B50]">No coaches assigned</p>
              </div>
            ) : (
              <div className="py-2 space-y-1.5 max-h-[195px] overflow-y-auto scrollbar-thin pr-0.5">
                {locationFilteredCoaches.map((c) => (
                  <div
                    key={c.id}
                    className="bg-white/90 rounded-xl px-2.5 py-1.5 border border-[#172B500A] flex items-center justify-between gap-2 shadow-2xs hover:border-[#0284C725] transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-[11.5px] font-black text-[#172B50] leading-tight truncate">
                        {c.name}
                      </p>
                      <p className="text-[10px] font-medium text-[#172B50]/60 mt-0.5 truncate leading-tight">
                        {c.center || 'No class yet'} • {c.specialization || 'Coach'} ({c.rating ?? '–'}★)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenIssueModal(c)}
                      className="w-6 h-6 rounded-lg bg-white border border-[#172B5015] flex items-center justify-center text-rose-600 hover:bg-rose-50 transition-all cursor-pointer shrink-0"
                      title="Report Faculty Issue"
                    >
                      <AlertTriangle className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-2.5 border-t border-[#172B500C] flex items-center justify-between text-[11px] font-bold shrink-0">
            <span className="text-[#172B50]/60 uppercase tracking-wider text-[10px]">
              Staff Oversight
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('coaches')}
              className="text-[#0284C7] hover:text-[#0369a1] flex items-center gap-1 cursor-pointer"
            >
              <span>Manage Faculty ({locationFilteredCoaches.length})</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Card C: Class Schedule */}
        <div className="bg-[#ECFDF3] rounded-[22px] p-4 border border-[#16A34A30] shadow-xs flex flex-col justify-between h-[300px]">
          <div>
            <div className="flex items-center gap-2 pb-2.5 border-b border-[#16A34A18]">
              <div className="w-7 h-7 rounded-lg bg-[#16A34A]/15 text-[#16A34A] border border-[#16A34A25] flex items-center justify-center shrink-0 shadow-2xs">
                <Calendar className="w-3.5 h-3.5 text-[#16A34A]" />
              </div>
              <h3 className="text-sm font-black text-[#172B50] tracking-tight">
                Class Schedule
              </h3>
            </div>

            <div className="py-2.5 space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2 rounded-xl bg-sky-50/80 border border-sky-200/80 text-center">
                  <span className="text-[10px] font-bold text-[#172B50]/70 block">Total</span>
                  <strong className="text-lg font-black text-[#172B50] leading-tight">{allLocSchedules.length}</strong>
                </div>
                <div className="p-2 rounded-xl bg-emerald-50/80 border border-emerald-200/80 text-center">
                  <span className="text-[10px] font-bold text-emerald-800 block">Upcoming</span>
                  <strong className="text-lg font-black text-emerald-900 leading-tight">{upcomingSchedulesCount}</strong>
                </div>
                <div className="p-2 rounded-xl bg-[#FFF5ED] border border-[#F4510B20] text-center">
                  <span className="text-[10px] font-bold text-[#F4510B] block">Completed</span>
                  <strong className="text-lg font-black text-[#172B50] leading-tight">{completedSchedulesCount}</strong>
                </div>
              </div>

              {/* Weekly Class Distribution */}
              <div className="pt-1">
                <div className="flex items-end justify-between gap-1.5 h-24 px-1">
                  {weeklyCounts.map((w) => {
                    const heightPct = w.count > 0 ? Math.max(18, Math.round((w.count / maxWeeklyCount) * 100)) : 12;
                    return (
                      <div key={w.label} className="flex-1 flex flex-col items-center justify-end h-full gap-1">
                        <span className="text-[9px] font-bold text-[#172B50]/65">{w.count}</span>
                        <div
                          className={`w-full rounded-t-lg transition-all ${
                            w.count > 0 ? 'bg-[#F4510B]' : 'bg-[#FFF4E8]'
                          }`}
                          style={{ height: `${heightPct}%` }}
                          title={`${w.label}: ${w.count} classes`}
                        />
                        <span className="text-[9.5px] font-bold text-[#172B50]/70">{w.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="pt-2.5 border-t border-[#172B500C] flex items-center justify-between text-[11px] font-bold shrink-0">
            <span className="text-[#172B50]/60 uppercase tracking-wider text-[10px]">
              Class Schedule
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('schedules')}
              className="text-[#16A34A] hover:text-[#15803d] flex items-center gap-1 cursor-pointer"
            >
              <span>View All ({allLocSchedules.length})</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Card D: Operations Command */}
        <div className="bg-white rounded-[22px] p-4 border border-[#172B5012] shadow-2xs flex flex-col justify-between h-[300px]">
          <div>
            <div className="flex items-center gap-2 pb-2.5 border-b border-[#16A34A18]">
              <div className="w-7 h-7 rounded-lg bg-[#FFF5ED] text-[#F4510B] flex items-center justify-center shrink-0 shadow-2xs">
                <Activity className="w-3.5 h-3.5 text-[#F4510B]" />
              </div>
              <div>
                <h3 className="text-sm font-black text-[#172B50] tracking-tight leading-tight">
                  Operations Command
                </h3>
                <p className="text-[10px] font-medium text-[#172B50]/60 leading-tight">
                  Super Coach execution
                </p>
              </div>
            </div>

            <div className="py-2">
              <div className="grid grid-cols-2 gap-2">
                {/* Tile 1: Create Class */}
                <button
                  type="button"
                  onClick={() => setIsCreateScheduleModalOpen(true)}
                  className="bg-[#0B3B60] text-white rounded-xl p-2.5 flex flex-col items-center justify-center text-center shadow-2xs hover:bg-[#082d4a] active:scale-95 transition-all cursor-pointer min-h-[84px] group"
                >
                  <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                    <Plus className="w-3.5 h-3.5 text-white" />
                  </div>
                  <span className="text-[11px] font-black text-white leading-tight">
                    Create Class
                  </span>
                </button>

                {/* Tile 2: Attendance */}
                <button
                  type="button"
                  onClick={() => setActiveTab('attendance')}
                  className="bg-white text-[#172B50] rounded-xl p-2.5 border border-[#172B5015] flex flex-col items-center justify-center text-center shadow-2xs hover:border-[#172B5035] hover:bg-[#FFF4E8]/40 active:scale-95 transition-all cursor-pointer min-h-[84px] group"
                >
                  <div className="w-6 h-6 rounded-full bg-[#FFF4E8] flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#172B50]" />
                  </div>
                  <span className="text-[11px] font-black text-[#172B50] leading-tight">
                    Attendance
                  </span>
                </button>

                {/* Tile 3: Equipment */}
                <button
                  type="button"
                  onClick={() => setActiveTab('equipment')}
                  className="bg-white text-[#172B50] rounded-xl p-2.5 border border-[#172B5015] flex flex-col items-center justify-center text-center shadow-2xs hover:border-[#172B5035] hover:bg-[#F0FDF4] active:scale-95 transition-all cursor-pointer min-h-[84px] group"
                >
                  <div className="w-6 h-6 rounded-full bg-[#F0FDF4] flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                    <Package className="w-3.5 h-3.5 text-emerald-600" />
                  </div>
                  <span className="text-[11px] font-black text-[#172B50] leading-tight">
                    Equipment
                  </span>
                </button>

                {/* Tile 4: Location Hub */}
                <button
                  type="button"
                  onClick={() => setActiveTab('locations')}
                  className="bg-white text-[#172B50] rounded-xl p-2.5 border border-[#172B5015] flex flex-col items-center justify-center text-center shadow-2xs hover:border-[#172B5035] hover:bg-[#F0F7FF] active:scale-95 transition-all cursor-pointer min-h-[84px] group"
                >
                  <div className="w-6 h-6 rounded-full bg-[#F0F7FF] flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                    <MapPin className="w-3.5 h-3.5 text-[#0284C7]" />
                  </div>
                  <span className="text-[11px] font-black text-[#172B50] leading-tight">
                    Location Hub
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="pt-2.5 border-t border-[#172B500C] flex items-center justify-between text-[11px] font-bold shrink-0">
            <span className="text-[#172B50]/60 uppercase tracking-wider text-[10px]">
              Quick Access
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              className="text-[#172B50] hover:text-[#F4510B] flex items-center gap-1 cursor-pointer"
            >
              <span>Reports & Analytics</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

      </div>

      {/* ============================================================ */}
      {/* 3. BOTTOM DASHBOARD SECTION (3 COMPACT CARDS IN ONE ROW)     */}
      {/* ============================================================ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 sm:gap-4 items-stretch">
        
        {/* Bottom Card A: Today's Classes */}
        <div className="bg-white rounded-[22px] p-4 sm:p-4.5 border border-[#172B5012] shadow-2xs flex flex-col justify-between h-[230px]">
          <div>
            <div className="flex items-center gap-2 pb-2.5 border-b border-[#16A34A18]">
              <div className="w-7 h-7 rounded-lg bg-[#FFF5ED] text-[#F4510B] flex items-center justify-center shrink-0 shadow-2xs">
                <CalendarDays className="w-3.5 h-3.5 text-[#F4510B]" />
              </div>
              <h3 className="text-sm font-black text-[#172B50] tracking-tight">
                Today's Classes
              </h3>
            </div>

            {todayClasses.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-3">
                <div className="w-9 h-9 rounded-xl bg-[#FFF5ED] text-[#F4510B] flex items-center justify-center mb-1 shadow-2xs">
                  <CalendarDays className="w-4.5 h-4.5" />
                </div>
                <p className="text-xs font-black text-[#172B50]">No classes scheduled for today</p>
                <p className="text-[10.5px] text-[#172B50]/60 mt-0.5 max-w-[220px]">
                  Active classes across your centers will appear here
                </p>
              </div>
            ) : (
              <div className="py-1 max-h-[135px] overflow-y-auto space-y-1.5 scrollbar-thin pr-0.5">
                {todayClasses.slice(0, 3).map((cls) => (
                  <div
                    key={cls.id}
                    onClick={() => setSelectedSession(cls)}
                    className="p-2 rounded-xl bg-slate-50 border border-slate-100 hover:border-[#F4510B]/30 hover:bg-[#FFF9F2] flex items-center justify-between text-xs cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-[#172B50] block truncate">
                        {cls.startTime} • {cls.className || cls.batch}
                      </span>
                      <span className="text-[10px] text-[#172B50]/60 truncate block">
                        {cls.location} • {cls.venue || 'Main Court'} • Coach: {cls.coachName}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenReassign(cls);
                      }}
                      className="px-2 py-0.5 rounded-lg text-[9.5px] font-bold bg-[#FFF4E8] text-[#F4510B] hover:bg-[#F4510B] hover:text-white transition-colors shrink-0"
                    >
                      Reassign
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#172B500C] flex items-center justify-between text-[11px] font-bold shrink-0">
            <span className="text-[#172B50]/60 uppercase tracking-wider text-[10px]">
              Daily Timetable
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('schedules')}
              className="text-[#F4510B] hover:text-[#d44307] flex items-center gap-1 cursor-pointer"
            >
              <span>Explore all classes</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Bottom Card B: Evaluation Review */}
        <div
          onClick={() => setActiveTab('evaluations')}
          className="bg-white rounded-[22px] p-4 sm:p-4.5 border border-[#172B5012] shadow-2xs flex flex-col justify-between h-[230px] cursor-pointer hover:border-[#F4510B]/30 transition-colors"
        >
          <div>
            <div className="flex items-center justify-between pb-2.5 border-b border-[#172B500C]">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#F4510B]/15 text-[#F4510B] border border-[#F4510B25] flex items-center justify-center shrink-0 shadow-2xs">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#F4510B]" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-[#172B50] tracking-tight leading-tight">
                    Evaluation Review
                  </h3>
                  <p className="text-[10px] font-medium text-[#172B50]/60 leading-tight">
                    Coach performance and evaluation overview
                  </p>
                </div>
              </div>
            </div>

            <div className="py-3">
              <div className={`grid ${avgEvalScore !== null ? 'grid-cols-3' : 'grid-cols-2'} gap-2.5`}>
                <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/80 text-center">
                  <div className="flex items-center justify-center gap-1 text-amber-700 mb-0.5">
                    <Clock className="w-3 h-3" />
                    <span className="text-[10px] font-bold text-[#172B50]">Pending</span>
                  </div>
                  <strong className="text-lg sm:text-xl font-black text-[#172B50] block leading-tight">
                    {pendingEvalsCount}
                  </strong>
                  <span className="text-[9px] font-bold text-[#172B50]/55 uppercase tracking-tight block mt-0.5">
                    Evaluations
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200/80 text-center">
                  <div className="flex items-center justify-center gap-1 text-emerald-700 mb-0.5">
                    <CheckCircle2 className="w-3 h-3" />
                    <span className="text-[10px] font-bold text-[#172B50]">Completed</span>
                  </div>
                  <strong className="text-lg sm:text-xl font-black text-[#172B50] block leading-tight">
                    {completedEvalsCount}
                  </strong>
                  <span className="text-[9px] font-bold text-[#172B50]/55 uppercase tracking-tight block mt-0.5">
                    Evaluations
                  </span>
                </div>

                {avgEvalScore !== null && (
                  <div className="p-2.5 rounded-xl bg-[#FFF5ED] border border-[#F4510B20] text-center">
                    <div className="flex items-center justify-center gap-1 text-[#F4510B] mb-0.5">
                      <Award className="w-3 h-3" />
                      <span className="text-[10px] font-bold text-[#172B50]">Avg Score</span>
                    </div>
                    <strong className="text-lg sm:text-xl font-black text-[#172B50] block leading-tight">
                      {avgEvalScore}
                    </strong>
                    <span className="text-[9px] font-bold text-[#172B50]/55 uppercase tracking-tight block mt-0.5">
                      Rating
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#172B500C] flex items-center justify-between text-[11px] font-bold shrink-0">
            <span className="text-[#172B50]/60 uppercase tracking-wider text-[10px]">
              EVALUATION OVERVIEW
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveTab('evaluations');
              }}
              className="text-[#F4510B] hover:text-[#d44307] flex items-center gap-1 cursor-pointer"
            >
              <span>View All Evaluations</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Bottom Card C: Academy Operations */}
        <div className="bg-white rounded-[22px] p-4 sm:p-4.5 border border-[#172B5012] shadow-2xs flex flex-col justify-between h-[230px]">
          <div>
            <div className="flex items-center gap-2 pb-2.5 border-b border-[#16A34A18]">
              <div className="w-7 h-7 rounded-lg bg-[#FFF5ED] text-[#F4510B] flex items-center justify-center shrink-0 shadow-2xs">
                <Building2 className="w-3.5 h-3.5 text-[#F4510B]" />
              </div>
              <div>
                <h3 className="text-sm font-black text-[#172B50] tracking-tight leading-tight">
                  Academy Operations
                </h3>
                <p className="text-[10px] font-medium text-[#172B50]/60 leading-tight">
                  Centers, faculty & equipment
                </p>
              </div>
            </div>

            <div className="py-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                {/* Tile 1: Coaches & Staff */}
                <button
                  type="button"
                  onClick={() => setActiveTab('coaches')}
                  className="bg-[#0B3B60] text-white rounded-xl p-2.5 flex flex-col items-center justify-center text-center shadow-2xs hover:bg-[#082d4a] active:scale-95 transition-all cursor-pointer min-h-[78px] group"
                >
                  <div className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                    <UserCheck className="w-3.5 h-3.5 text-white" />
                  </div>
                  <span className="text-[11.5px] font-black text-white leading-tight">
                    Coaches & Staff
                  </span>
                  <span className="text-[10px] font-medium text-white/70 mt-0.5">
                    {locationFilteredCoaches.length} Faculty
                  </span>
                </button>

                {/* Tile 2: Training Centers */}
                <button
                  type="button"
                  onClick={() => setActiveTab('locations')}
                  className="bg-white text-[#172B50] rounded-xl p-2.5 border border-[#172B5015] flex flex-col items-center justify-center text-center shadow-2xs hover:border-[#F4510B35] hover:bg-[#FFF4E8]/40 active:scale-95 transition-all cursor-pointer min-h-[78px] group"
                >
                  <div className="w-5 h-5 rounded-full bg-[#FFF5ED] flex items-center justify-center mb-1 group-hover:scale-110 transition-transform">
                    <MapPin className="w-3.5 h-3.5 text-[#F4510B]" />
                  </div>
                  <span className="text-[11.5px] font-black text-[#172B50] leading-tight">
                    Training Centers
                  </span>
                  <span className="text-[10px] font-medium text-[#172B50]/60 mt-0.5">
                    {assignedLocations.length} Centers
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-[#172B500C] flex items-center justify-between text-[11px] font-bold shrink-0">
            <span className="text-[#172B50]/60 uppercase tracking-wider text-[10px]">
              Academy Network
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('locations')}
              className="text-[#172B50] hover:text-[#F4510B] flex items-center gap-1 cursor-pointer"
            >
              <span>View All Locations ({assignedLocations.length})</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

      </div>

      {/* Class Session Details Modal (Check-in / Check-out inside session workflow only) */}
      {selectedSession && (() => {
        const opId = currentUser?.id || 'SC-001';
        const opName = currentUser?.name || 'Super Coach';
        const isAssignedOperator =
          (selectedSession.coachId && selectedSession.coachId === opId) ||
          (selectedSession.coachName && selectedSession.coachName.toLowerCase() === opName.toLowerCase());
        const sessionRec = (data.coachAttendanceRecords || []).find(
          (r) =>
            r.date === todayYmd &&
            ((r.classSessionId && r.classSessionId === selectedSession.id) ||
              (r.coachId === (selectedSession.coachId || opId) &&
                (r.locationName === selectedSession.location || r.location === selectedSession.location)))
        );
        const recStatus = String(sessionRec?.status || '').toLowerCase();
        const isCheckedIn = recStatus === 'checked_in' || recStatus === 'checked in';
        const isCompleted = recStatus === 'completed';
        const attendanceSaved = hasSavedStudentAttendanceToday
          ? hasSavedStudentAttendanceToday(selectedSession.coachId || opId, todayYmd)
          : false;

        return (
          <Modal
            isOpen={Boolean(selectedSession)}
            onClose={() => setSelectedSession(null)}
            title={`${selectedSession.program || 'Class'} – ${selectedSession.batch || selectedSession.className}`}
            subtitle={`${selectedSession.location} • ${selectedSession.venue || 'Main Court'}`}
            maxWidth="max-w-lg"
          >
            <div className="space-y-4 text-xs text-[#172B50]">
              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-2xl bg-[#FFF9F2] border border-[#F4510B]/15">
                <div>
                  <span className="text-[10.5px] font-bold text-[#172B50]/60 block">Assigned Coach</span>
                  <strong className="text-sm font-black text-[#172B50]">{selectedSession.coachName || 'Unassigned'}</strong>
                </div>
                <div>
                  <span className="text-[10.5px] font-bold text-[#172B50]/60 block">Scheduled Time</span>
                  <strong className="text-sm font-black text-[#172B50]">{selectedSession.timingDisplay || `${selectedSession.startTime} – ${selectedSession.endTime || ''}`}</strong>
                </div>
                <div>
                  <span className="text-[10.5px] font-bold text-[#172B50]/60 block">Session Status</span>
                  <span className={`inline-block mt-0.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold ${
                    isCompleted ? 'bg-emerald-50 text-emerald-700' : isCheckedIn ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-[#172B50]'
                  }`}>
                    {isCompleted ? 'Completed' : isCheckedIn ? 'In Progress' : (selectedSession.status || 'Scheduled')}
                  </span>
                </div>
                <div>
                  <span className="text-[10.5px] font-bold text-[#172B50]/60 block">Check-in / Check-out</span>
                  <strong className="text-xs font-bold text-[#172B50]">
                    {sessionRec?.checkInTime ? `In: ${sessionRec.checkInTime}` : 'Not checked in'}
                    {sessionRec?.checkOutTime ? ` • Out: ${sessionRec.checkOutTime}` : ''}
                  </strong>
                </div>
              </div>

              {isAssignedOperator ? (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#172B5012]">
                  {!isCheckedIn && !isCompleted && (
                    <button
                      type="button"
                      onClick={() => {
                        checkInCoach({
                          coachId: opId,
                          coachName: opName,
                          location: selectedSession.location,
                          classSessionId: selectedSession.id,
                          date: todayYmd,
                        });
                      }}
                      className="px-4 py-2 rounded-xl bg-[#F4510B] text-white font-extrabold hover:bg-[#d94406] cursor-pointer"
                    >
                      Check-in Now
                    </button>
                  )}
                  {isCheckedIn && !isCompleted && (
                    <button
                      type="button"
                      disabled={!attendanceSaved}
                      onClick={() => {
                        if (!attendanceSaved) {
                          addToast('Please complete and save student attendance before checking out.', 'warning');
                          return;
                        }
                        checkOutCoach({
                          coachId: opId,
                          coachName: opName,
                          location: selectedSession.location,
                          classSessionId: selectedSession.id,
                          date: todayYmd,
                        });
                      }}
                      className={`px-4 py-2 rounded-xl font-extrabold ${
                        attendanceSaved
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer'
                          : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      Check-out
                    </button>
                  )}
                  {!attendanceSaved && isCheckedIn && !isCompleted && (
                    <p className="w-full text-[11px] font-semibold text-amber-700">
                      Please complete and save student attendance before checking out.
                    </p>
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-semibold text-[#172B50]/75">
                  Monitoring Only — This session is assigned to <strong>{selectedSession.coachName || 'another coach'}</strong>.
                </div>
              )}
            </div>
          </Modal>
        );
      })()}

    </div>
  );
}
