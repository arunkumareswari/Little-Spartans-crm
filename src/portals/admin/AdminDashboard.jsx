import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  UserPlus,
  GraduationCap,
  Calendar,
  Clock,
  Check,
  CheckCircle2,
  BarChart2,
  MapPin,
  Sparkles,
  ShieldCheck,
  Activity,
  ArrowRight,
  ChevronUp,
  Handshake,
  Search,
  Bell,
  Upload,
  UserCheck,
  Layers,
  Building2,
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import Modal from '../../components/common/Modal';
import { AnimatedCounter } from '../../components/common/KpiCard';
import { getCommonLocations } from '../../services/locationService';
import { calculateDemoMetrics } from '../../services/demoService';
import { formatClockTime } from '../../services/attendanceService';
import { getTimeBasedGreeting } from '../../utils/greeting';

function formatRelativeTime(isoStr) {
  if (!isoStr) return 'Just now';
  const ts = new Date(isoStr).getTime();
  if (Number.isNaN(ts)) return String(isoStr);
  const diffMins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} min${diffMins === 1 ? '' : 's'} ago`;
  const diffHrs = Math.floor(diffMins / 60);
  if (diffHrs < 24) return `${diffHrs} hr${diffHrs === 1 ? '' : 's'} ago`;
  const diffDays = Math.floor(diffHrs / 24);
  return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
}

export default function AdminDashboard() {
  const {
    data,
    currentUser,
    currentPortal,
    setCurrentView,
    setActiveSubTab,
    addStudent,
    addEnquiry,
    addPayment,
    addToast,
  } = useCrm();

  const [nowTime, setNowTime] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNowTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const greeting = getTimeBasedGreeting(nowTime);
  const formattedDate = nowTime.toLocaleDateString('en-US', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const formattedTime = nowTime.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  const unreadNotifsCount = useMemo(
    () => (data.notifications || []).filter((n) => !n.read && (!n.targetRole || n.targetRole === 'admin')).length,
    [data.notifications]
  );

  const commonLocations = getCommonLocations(data);
  const [modalType, setModalType] = useState(null); // 'student' | 'enquiry' | 'payment'

  // Quick form states
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentAge, setNewStudentAge] = useState('7');
  const [newStudentProgram, setNewStudentProgram] = useState(data.programs?.[0]?.name || '');
  const [newStudentParent, setNewStudentParent] = useState('');
  const [newStudentPhone, setNewStudentPhone] = useState('');

  const [enqChild, setEnqChild] = useState('');
  const [enqParent, setEnqParent] = useState('');
  const [enqPhone, setEnqPhone] = useState('');
  const [enqEmail, setEnqEmail] = useState('');
  const [enqLocation, setEnqLocation] = useState(commonLocations[0]?.name || 'KK NAGAR');
  const [enqProgram, setEnqProgram] = useState(data.programs?.[0]?.name || '');

  const [payStudent, setPayStudent] = useState(data.students?.[0]?.name || '');
  const [payAmount, setPayAmount] = useState('4500');

  const todayYmd = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const todayWeekday = useMemo(
    () => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date().getDay()],
    []
  );

  const sortLatest = (items) => {
    if (!Array.isArray(items)) return [];
    return [...items].sort((a, b) => {
      const tA = new Date(a.createdAt || a.submittedAt || a.date || a.enquiryDate || a.joined || 0).getTime() || 0;
      const tB = new Date(b.createdAt || b.submittedAt || b.date || b.enquiryDate || b.joined || 0).getTime() || 0;
      return tB - tA;
    });
  };

  const allStudents = useMemo(() => sortLatest(data.students || []), [data.students]);
  const allEnquiries = useMemo(() => sortLatest(data.enquiries || []), [data.enquiries]);
  const allDemos = useMemo(() => sortLatest(data.demos || []), [data.demos]);
  const demoMetrics = useMemo(
    () => calculateDemoMetrics(data.enquiries || [], data.demos || [], data.students || []),
    [data.enquiries, data.demos, data.students]
  );

  // 1. Top 4 KPI Counts (Live Data)
  const activeStudentsCount = useMemo(
    () => allStudents.filter((s) => (s.status || 'Active') !== 'Inactive').length,
    [allStudents]
  );

  const enrollmentsCount = useMemo(() => {
    const confirmed = (data.programEnrollments || []).filter((e) => e.status === 'Enrolled').length;
    if (confirmed > 0) return confirmed;
    return allStudents.filter((s) => (s.enrolledClasses || []).length > 0 || Boolean(s.program)).length;
  }, [data.programEnrollments, allStudents]);

  const demosCount = allDemos.length;
  const newEnquiriesCount = allEnquiries.length;

  // 2. Latest 3 Enquiries
  const latestThreeEnquiries = useMemo(() => allEnquiries.slice(0, 3), [allEnquiries]);

  // 3. Attendance Today (By Location — never combined)
  const attendanceByLocation = useMemo(() => {
    const records = data.attendanceRecords || [];
    return commonLocations.map((loc) => {
      const locName = loc.name;
      const locStudents = allStudents.filter(
        (s) => (s.status || 'Active') !== 'Inactive' && s.center?.toLowerCase() === locName.toLowerCase()
      );
      const todayRecs = records.filter(
        (r) =>
          (r.date === todayYmd || r.sessionDate === todayYmd) &&
          r.location?.toLowerCase() === locName.toLowerCase() &&
          r.approvalStatus !== 'Rejected'
      );
      const presentCount = todayRecs.filter((r) => r.status === 'Present').length;
      const total = Math.max(locStudents.length, todayRecs.length);
      const pct = total > 0 ? Math.round((presentCount / total) * 100) : 0;
      return {
        id: loc.id,
        name: locName,
        present: presentCount,
        total,
        pct,
      };
    });
  }, [commonLocations, allStudents, data.attendanceRecords, todayYmd]);

  // 4. Pending Approvals Counts
  const pendingAttendanceCount = useMemo(
    () => (data.attendanceRecords || []).filter((r) => r.approvalStatus === 'Pending Admin Approval').length,
    [data.attendanceRecords]
  );
  const pendingLeaveCount = useMemo(() => {
    const st = (data.studentLeaveRequests || []).filter((l) => l.status === 'Pending').length;
    const ch = (data.coachLeaveRequests || []).filter((l) =>
      ['Pending', 'Pending Admin Review', 'Pending Admin Final Approval'].includes(l.status)
    ).length;
    return st + ch;
  }, [data.studentLeaveRequests, data.coachLeaveRequests]);
  const pendingCompCount = useMemo(
    () => (data.compensationRequests || []).filter((c) => c.status === 'Pending').length,
    [data.compensationRequests]
  );
  const totalPendingApprovals = pendingAttendanceCount + pendingLeaveCount + pendingCompCount;

  // 5. Recent Activities Timeline (Latest 4 live activities)
  const recentActivities = useMemo(() => {
    const logs = (data.settingsAuditLogs || []).map((log, i) => ({
      id: log.id || `LOG-${i}`,
      text: `${log.action}${log.field ? ` – ${log.field}` : ''}`,
      timestamp: log.timestamp || log.date || '',
      dotColor:
        i % 4 === 0
          ? 'bg-emerald-500'
          : i % 4 === 1
          ? 'bg-[#F4510B]'
          : i % 4 === 2
          ? 'bg-[#172B50]'
          : 'bg-purple-500',
    }));
    if (logs.length > 0) return logs.slice(0, 4);

    return (data.notifications || []).slice(0, 4).map((n, i) => ({
      id: n.id || `NOTIF-${i}`,
      text: n.message || n.title || 'System update',
      timestamp: n.createdAt || n.timestamp || '',
      dotColor: i % 2 === 0 ? 'bg-emerald-500' : 'bg-[#F4510B]',
    }));
  }, [data.settingsAuditLogs, data.notifications]);

  // 6. Today's Classes (Live from classSchedules + coachAttendanceRecords for today)
  const todaysClasses = useMemo(() => {
    const schedules = (data.classSchedules || []).filter(
      (sch) =>
        sch.status !== 'Cancelled' &&
        (sch.date === todayYmd || sch.weekday === todayWeekday || sch.dayOfWeek === todayWeekday)
    );
    const todayRecords = (data.coachAttendanceRecords || []).filter(
      (r) => r.date === todayYmd
    );
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();

    const parseStartMinutes = (timeStr) => {
      if (!timeStr) return null;
      const m = String(timeStr).trim().match(/^(\d{1,2}):(\d{2})/);
      if (!m) return null;
      return Number(m[1]) * 60 + Number(m[2]);
    };

    return schedules
      .sort((a, b) => String(a.startTime || '').localeCompare(String(b.startTime || '')))
      .slice(0, 5)
      .map((cls) => {
        const rec = todayRecords.find(
          (r) =>
            (cls.coachId && r.coachId === cls.coachId) ||
            (cls.coachName && r.coachName && r.coachName.toLowerCase() === cls.coachName.toLowerCase()) ||
            (cls.location && (r.locationName === cls.location || r.location === cls.location))
        );
        const recStatus = String(rec?.status || '').toLowerCase();
        let liveStatus = 'Not Started';
        if (recStatus === 'completed') {
          liveStatus = 'Completed';
        } else if (recStatus === 'checked_in' || recStatus === 'checked in') {
          liveStatus = 'In Progress';
        } else {
          const startMin = parseStartMinutes(cls.startTime);
          if (startMin !== null && nowMinutes > startMin) {
            liveStatus = 'Delayed';
          }
        }
        return {
          ...cls,
          liveStatus,
          actualCheckInTime: rec?.checkInTime || null,
          actualCheckOutTime: rec?.checkOutTime || null,
          resolvedCoachName: cls.coachName || rec?.coachName || 'Unassigned',
        };
      });
  }, [data.classSchedules, data.coachAttendanceRecords, todayYmd, todayWeekday]);

  // Quick Modal Handlers
  const handleCreateStudent = (e) => {
    e.preventDefault();
    if (!newStudentName.trim()) return;
    addStudent({
      name: newStudentName.trim(),
      age: Number(newStudentAge) || 7,
      program: newStudentProgram || data.programs?.[0]?.name || 'Athletics',
      center: commonLocations[0]?.name || 'KK NAGAR',
      parentName: newStudentParent.trim() || 'Parent',
      parentPhone: newStudentPhone.trim() || '—',
      status: 'Active',
    });
    setNewStudentName('');
    setNewStudentParent('');
    setNewStudentPhone('');
    setModalType(null);
  };

  const handleCreateEnquiry = (e) => {
    e.preventDefault();
    if (!enqChild.trim() || !enqPhone.trim()) return;
    addEnquiry({
      childName: enqChild.trim(),
      parentName: enqParent.trim() || 'Parent',
      phone: enqPhone.trim(),
      email: enqEmail.trim(),
      location: enqLocation,
      program: enqProgram,
      source: 'Manual Walk-in',
      status: 'New Enquiry',
    });
    setEnqChild('');
    setEnqParent('');
    setEnqPhone('');
    setEnqEmail('');
    setModalType(null);
  };

  const handleQuickPayment = (e) => {
    e.preventDefault();
    if (!payStudent) return;
    addPayment({
      studentName: payStudent,
      amount: Number(payAmount) || 0,
      status: 'Paid',
      method: 'Cash / UPI',
    });
    addToast('Payment recorded successfully.', 'success');
    setModalType(null);
  };

  const kpiCards = [
    {
      title: 'Active Students',
      value: activeStudentsCount,
      pctLabel: `+${demoMetrics.conversionRate || 0}%`,
      icon: Users,
      cardBg: 'bg-[#FFF1E6]',
      iconBg: 'bg-[#FFE2CC]',
      iconColor: 'text-[#F4510B]',
      stroke: '#F4510B',
      fillId: 'kpiGradOrange',
      path: 'M0,26 Q25,18 50,22 T100,12 T150,18 T200,8',
    },
    {
      title: 'Enrollments',
      value: enrollmentsCount,
      pctLabel: '+15.0%',
      icon: GraduationCap,
      cardBg: 'bg-[#F3EAFE]',
      iconBg: 'bg-[#E5D3FD]',
      iconColor: 'text-purple-700',
      stroke: '#9333EA',
      fillId: 'kpiGradPurple',
      path: 'M0,24 Q30,28 60,18 T120,20 T160,10 T200,14',
    },
    {
      title: 'Demos',
      value: demosCount,
      pctLabel: `${demoMetrics.completedDemos || 0} done`,
      icon: Calendar,
      cardBg: 'bg-[#E8F5FF]',
      iconBg: 'bg-[#CFEAFF]',
      iconColor: 'text-sky-700',
      stroke: '#0284C7',
      fillId: 'kpiGradBlue',
      path: 'M0,26 Q35,20 70,24 T130,14 T170,18 T200,10',
    },
    {
      title: 'New Enquiries',
      value: newEnquiriesCount,
      pctLabel: `${allEnquiries.filter((e) => (e.createdAt || e.date || '').startsWith(todayYmd)).length} today`,
      icon: Handshake,
      cardBg: 'bg-[#E8F8F0]',
      iconBg: 'bg-[#CDEFE0]',
      iconColor: 'text-emerald-700',
      stroke: '#10B981',
      fillId: 'kpiGradGreen',
      path: 'M0,24 Q30,14 65,20 T125,10 T165,16 T200,6',
    },
  ];

  return (
    <div className="space-y-4">
      {/* COMPACT GREETING HEADER & TOP-RIGHT DATE, LIVE CLOCK & ACTION ICONS */}
      <div className="bg-white rounded-2xl border border-[#172B5012] shadow-xs relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 -left-10 w-36 h-36 rounded-full bg-[#FFF4E8]/80 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-10 -right-10 w-36 h-36 rounded-full bg-[#FFF4E8]/80 blur-2xl"
        />
        <div className="relative z-10 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-black text-[#172B50] tracking-tight leading-snug">
              {greeting}, Admin! <span aria-hidden="true">👋</span>
            </h1>
            <p className="text-xs font-semibold text-[#172B50]/65">
              Dashboard
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Date Pill */}
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFF9F2] border border-[#172B5014] shadow-2xs text-xs font-bold text-[#172B50]">
              <Calendar className="w-3.5 h-3.5 text-[#F4510B] shrink-0" />
              <span>{formattedDate}</span>
            </div>

            {/* Live Time Pill */}
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50/80 border border-emerald-200/80 shadow-2xs text-xs font-extrabold text-emerald-700 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{formattedTime}</span>
            </div>

            {/* Utility Icons */}
            <div className="flex items-center gap-2">
          <button
            type="button"
            title="Search Enquiries & Students"
            aria-label="Search"
            onClick={() => setCurrentView('enquiries')}
            className="w-9 h-9 rounded-full bg-white border border-[#172B5018] flex items-center justify-center text-[#172B50] hover:bg-[#FFF4E8] hover:border-[#F4510B]/40 shadow-2xs transition-all cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            title="Notifications"
            aria-label="Notifications"
            onClick={() => {
              setCurrentView('communication');
              setActiveSubTab('inbox');
            }}
            className="relative w-9 h-9 rounded-full bg-white border border-[#172B5018] flex items-center justify-center text-[#172B50] hover:bg-[#FFF4E8] hover:border-[#F4510B]/40 shadow-2xs transition-all cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadNotifsCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#F4510B] text-white text-[9px] font-black flex items-center justify-center">
                {unreadNotifsCount > 9 ? '9+' : unreadNotifsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            title="Reports & Export"
            aria-label="Upload or Export"
            onClick={() => {
              setCurrentView('reports_settings');
              setActiveSubTab('analytics');
            }}
            className="w-9 h-9 rounded-full bg-white border border-[#172B5018] flex items-center justify-center text-[#172B50] hover:bg-[#FFF4E8] hover:border-[#F4510B]/40 shadow-2xs transition-all cursor-pointer"
          >
            <Upload className="w-4 h-4" />
          </button>

          <button
            type="button"
            title="Class Schedule"
            aria-label="Calendar"
            onClick={() => {
              setCurrentView('programs');
              setActiveSubTab('schedules');
            }}
            className="relative w-9 h-9 rounded-full bg-white border border-[#172B5018] flex items-center justify-center text-[#172B50] hover:bg-[#FFF4E8] hover:border-[#F4510B]/40 shadow-2xs transition-all cursor-pointer"
          >
            <Calendar className="w-4 h-4" />
            {todaysClasses.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#172B50] text-white text-[9px] font-black flex items-center justify-center">
                {todaysClasses.length}
              </span>
            )}
          </button>
            </div>
          </div>
        </div>
        <div className="h-[2px] w-full bg-gradient-to-r from-[#F4510B]/40 via-purple-400/35 via-sky-400/35 to-emerald-400/40" />
      </div>

      {/* ROW 1: 4 COMPACT KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className={`${card.cardBg} rounded-2xl border border-[#172B5012] shadow-xs overflow-hidden relative pt-4 px-4 pb-0 flex flex-col justify-between`}
            >
              <div className="flex items-center gap-3.5 z-10">
                <div className={`w-11 h-11 rounded-xl ${card.iconBg} flex items-center justify-center shrink-0`}>
                  <Icon className={`w-5 h-5 ${card.iconColor}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#172B50]/75 truncate">{card.title}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-2xl font-black text-[#172B50] leading-none">
                      <AnimatedCounter value={card.value} />
                    </span>
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-extrabold">
                      <ChevronUp className="w-3 h-3" />
                      {card.pctLabel}
                    </span>
                  </div>
                </div>
              </div>

              {/* Mini Sparkline Wave */}
              <div className="mt-2 -mx-4 h-7">
                <svg viewBox="0 0 200 32" preserveAspectRatio="none" className="w-full h-full">
                  <defs>
                    <linearGradient id={card.fillId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={card.stroke} stopOpacity="0.22" />
                      <stop offset="100%" stopColor={card.stroke} stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d={`${card.path} L200,32 L0,32 Z`} fill={`url(#${card.fillId})`} />
                  <path d={card.path} fill="none" stroke={card.stroke} strokeWidth="2" strokeOpacity="0.4" strokeLinecap="round" />
                  <path
                    d={card.path}
                    fill="none"
                    stroke={card.stroke}
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    className="kpi-sparkline-flow"
                    style={{ filter: `drop-shadow(0 0 3px ${card.stroke}66)` }}
                  />
                </svg>
              </div>
            </div>
          );
        })}
      </div>

      {/* ROW 2: 3-COLUMN BALANCED ROW */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1. New Enquiries (Latest) */}
        <div className="bg-white rounded-2xl border border-[#172B5012] shadow-xs p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#F4510B]" />
              <h3 className="text-sm font-black text-[#172B50]">New Enquiries (Latest)</h3>
            </div>
            <button
              type="button"
              onClick={() => setCurrentView('enquiries')}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#F4510B] hover:underline cursor-pointer"
            >
              <span>View All Enquiries</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2">
            {latestThreeEnquiries.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 bg-[#FFF4E8]/50 rounded-xl border border-[#F5D5B8]/60">
                No enquiries recorded yet.
              </div>
            ) : (
              latestThreeEnquiries.map((enq) => (
                <div
                  key={enq.id}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/20"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#172B50] truncate">
                      {enq.childName || enq.studentName || enq.name || 'Prospective Student'}
                    </p>
                    <p className="text-[11px] font-medium text-[#172B50]/65 truncate mt-0.5">
                      {enq.program || 'General'} &bull; {enq.location || enq.center || 'Academy'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setCurrentView('enquiries')}
                      title="Open Enquiries"
                      className="w-7 h-7 rounded-full bg-white border border-slate-200 flex items-center justify-center text-[#172B50] hover:border-[#F4510B] hover:text-[#F4510B] cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentView('demos')}
                      title="Schedule Demo"
                      className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-[#172B50] hover:border-[#F4510B] hover:text-[#F4510B] cursor-pointer"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* 2. Attendance Today (By Location) */}
        <div className="bg-white rounded-2xl border border-[#172B5012] shadow-xs p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#F4510B]" />
              <h3 className="text-sm font-black text-[#172B50]">Attendance Today (By Location)</h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setCurrentView('attendance_compensation');
                setActiveSubTab('student_attendance');
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#F4510B] hover:underline cursor-pointer"
            >
              <span>View Details</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2.5">
            {attendanceByLocation.map((loc) => (
              <div key={loc.id} className="grid grid-cols-12 items-center gap-2 text-xs">
                <div className="col-span-4 flex items-center gap-1.5 min-w-0">
                  <span className="w-6 h-6 rounded-md bg-[#FFF3E8] flex items-center justify-center shrink-0">
                    <MapPin className="w-3.5 h-3.5 text-[#F4510B]" />
                  </span>
                  <span className="font-bold text-[#172B50] truncate">{loc.name}</span>
                </div>
                <div className="col-span-2 text-right">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-extrabold">
                    {loc.pct}%
                  </span>
                </div>
                <div className="col-span-4">
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${Math.min(100, loc.pct)}%` }}
                    />
                  </div>
                </div>
                <div className="col-span-2 text-right font-bold text-[#172B50] text-[11px] whitespace-nowrap">
                  {loc.present} / {loc.total}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 3. Quick Actions */}
        <div className="bg-white rounded-2xl border border-[#172B5012] shadow-xs p-4 flex flex-col justify-between">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="w-4 h-4 text-[#F4510B]" />
            <h3 className="text-sm font-black text-[#172B50]">Quick Actions</h3>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 flex-1">
            <button
              type="button"
              onClick={() => setModalType('enquiry')}
              className="flex flex-col items-center justify-center gap-2 p-3 min-h-[84px] h-full rounded-xl bg-[#FFF3E8] border border-[#FFD5BD] shadow-2xs hover:bg-[#FFE8D6] hover:-translate-y-0.5 hover:shadow-xs text-[#172B50] transition-all cursor-pointer"
            >
              <UserPlus className="w-5 h-5 text-[#F4510B]" />
              <span className="text-[11px] font-extrabold text-center leading-tight">Add Enquiry</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCurrentView('programs');
                setActiveSubTab('schedules');
              }}
              className="flex flex-col items-center justify-center gap-2 p-3 min-h-[84px] h-full rounded-xl bg-[#FFF3E8] border border-[#FFD5BD] shadow-2xs hover:bg-[#FFE8D6] hover:-translate-y-0.5 hover:shadow-xs text-[#172B50] transition-all cursor-pointer"
            >
              <Calendar className="w-5 h-5 text-[#F4510B]" />
              <span className="text-[11px] font-extrabold text-center leading-tight">Create Class</span>
            </button>

            <button
              type="button"
              onClick={() => setModalType('student')}
              className="flex flex-col items-center justify-center gap-2 p-3 min-h-[84px] h-full rounded-xl bg-[#FFF3E8] border border-[#FFD5BD] shadow-2xs hover:bg-[#FFE8D6] hover:-translate-y-0.5 hover:shadow-xs text-[#172B50] transition-all cursor-pointer"
            >
              <GraduationCap className="w-5 h-5 text-[#F4510B]" />
              <span className="text-[11px] font-extrabold text-center leading-tight">Enroll Student</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCurrentView('reports_settings');
                setActiveSubTab('analytics');
              }}
              className="flex flex-col items-center justify-center gap-2 p-3 min-h-[84px] h-full rounded-xl bg-[#FFF3E8] border border-[#FFD5BD] shadow-2xs hover:bg-[#FFE8D6] hover:-translate-y-0.5 hover:shadow-xs text-[#172B50] transition-all cursor-pointer"
            >
              <BarChart2 className="w-5 h-5 text-[#F4510B]" />
              <span className="text-[11px] font-extrabold text-center leading-tight">View Reports</span>
            </button>

            <button
              type="button"
              onClick={() => setCurrentView('demos')}
              className="flex flex-col items-center justify-center gap-2 p-3 min-h-[84px] h-full rounded-xl bg-[#FFF3E8] border border-[#FFD5BD] shadow-2xs hover:bg-[#FFE8D6] hover:-translate-y-0.5 hover:shadow-xs text-[#172B50] transition-all cursor-pointer"
            >
              <UserCheck className="w-5 h-5 text-[#F4510B]" />
              <span className="text-[11px] font-extrabold text-center leading-tight">Demo Assign</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCurrentView('people');
                setActiveSubTab('coaches');
              }}
              className="flex flex-col items-center justify-center gap-2 p-3 min-h-[84px] h-full rounded-xl bg-[#FFF3E8] border border-[#FFD5BD] shadow-2xs hover:bg-[#FFE8D6] hover:-translate-y-0.5 hover:shadow-xs text-[#172B50] transition-all cursor-pointer"
            >
              <Users className="w-5 h-5 text-[#F4510B]" />
              <span className="text-[11px] font-extrabold text-center leading-tight">View Coaches</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCurrentView('programs');
                setActiveSubTab('programs');
              }}
              className="flex flex-col items-center justify-center gap-2 p-3 min-h-[84px] h-full rounded-xl bg-[#FFF3E8] border border-[#FFD5BD] shadow-2xs hover:bg-[#FFE8D6] hover:-translate-y-0.5 hover:shadow-xs text-[#172B50] transition-all cursor-pointer"
            >
              <Layers className="w-5 h-5 text-[#F4510B]" />
              <span className="text-[11px] font-extrabold text-center leading-tight">Manage Programs</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCurrentView('settings');
                setActiveSubTab('academy');
              }}
              className="flex flex-col items-center justify-center gap-2 p-3 min-h-[84px] h-full rounded-xl bg-[#FFF3E8] border border-[#FFD5BD] shadow-2xs hover:bg-[#FFE8D6] hover:-translate-y-0.5 hover:shadow-xs text-[#172B50] transition-all cursor-pointer"
            >
              <Building2 className="w-5 h-5 text-[#F4510B]" />
              <span className="text-[11px] font-extrabold text-center leading-tight">Manage Locations</span>
            </button>
          </div>
        </div>
      </div>

      {/* ROW 3: 3-COLUMN BOTTOM CARDS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1. Pending Approvals */}
        <div className="bg-white rounded-2xl border border-[#172B5012] shadow-xs p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#F4510B]" />
              <h3 className="text-sm font-black text-[#172B50]">Pending Approvals</h3>
            </div>
            <span className="w-6 h-6 rounded-full bg-[#F4510B] text-white text-xs font-black flex items-center justify-center">
              {totalPendingApprovals}
            </span>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => {
                setCurrentView('attendance_compensation');
                setActiveSubTab('student_attendance');
              }}
              className="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FFF4E8] border border-[#F4510B]/20 hover:border-[#F4510B] text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#FFF4E8] flex items-center justify-center">
                  <Users className="w-4 h-4 text-[#F4510B]" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-[#172B50]">Attendance Approvals</p>
                  <p className="text-[11px] text-[#172B50]/65">
                    {pendingAttendanceCount > 0
                      ? `${pendingAttendanceCount} record${pendingAttendanceCount === 1 ? '' : 's'} awaiting approval`
                      : 'All submissions reviewed'}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-[#FFF4E8] text-[#F4510B] text-xs font-black">
                {pendingAttendanceCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCurrentView('attendance_compensation');
                setActiveSubTab('leave_requests');
              }}
              className="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F4EEFF] border border-purple-200/80 hover:border-purple-400 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#FFF4E8] flex items-center justify-center">
                  <Calendar className="w-4 h-4 text-[#F4510B]" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-[#172B50]">Leave Requests</p>
                  <p className="text-[11px] text-[#172B50]/65">
                    {pendingLeaveCount > 0 ? `${pendingLeaveCount} requests pending` : 'No pending requests'}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-[#FFF4E8] text-[#F4510B] text-xs font-black">
                {pendingLeaveCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCurrentView('attendance_compensation');
                setActiveSubTab('compensation_management');
              }}
              className="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#EAF8F0] border border-emerald-200/80 hover:border-emerald-400 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#FFF4E8] flex items-center justify-center">
                  <Clock className="w-4 h-4 text-[#F4510B]" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-[#172B50]">Compensation Requests</p>
                  <p className="text-[11px] text-[#172B50]/65">
                    {pendingCompCount > 0 ? `${pendingCompCount} requests pending` : 'No pending requests'}
                  </p>
                </div>
              </div>
              {pendingCompCount === 0 ? (
                <span className="w-6 h-6 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-[#FFF4E8] text-[#F4510B] text-xs font-black">
                  {pendingCompCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* 2. Recent Activities */}
        <div className="bg-white rounded-2xl border border-[#172B5012] shadow-xs p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#F4510B]" />
              <h3 className="text-sm font-black text-[#172B50]">Recent Activities</h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setCurrentView('reports_settings');
                setActiveSubTab('audit');
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#F4510B] hover:underline cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentActivities.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">No recent activities logged yet.</div>
          ) : (
            <div className="relative pl-5 space-y-2.5 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
              {recentActivities.map((act) => (
                <div key={act.id} className="relative flex items-start justify-between gap-2 text-xs pb-2 border-b border-slate-100 last:border-b-0 last:pb-0">
                  <span
                    className={`w-3 h-3 rounded-full ${act.dotColor} ring-2 ring-white absolute -left-5 top-1`}
                  />
                  <span className="font-semibold text-[#172B50] line-clamp-1">{act.text}</span>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                    {formatRelativeTime(act.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3. Today's Classes */}
        <div className="bg-white rounded-2xl border border-[#172B5012] shadow-xs p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#F4510B]" />
              <h3 className="text-sm font-black text-[#172B50]">Today&apos;s Classes ({todaysClasses.length})</h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setCurrentView('programs');
                setActiveSubTab('schedules');
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#F4510B] hover:underline cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2">
            {todaysClasses.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 bg-[#FFF9F2] rounded-xl border border-[#F4510B]/15">
                No classes scheduled for today ({todayWeekday}).
              </div>
            ) : (
              todaysClasses.map((cls) => {
                const statusBadge =
                  cls.liveStatus === 'Completed'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : cls.liveStatus === 'In Progress'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : cls.liveStatus === 'Delayed'
                    ? 'bg-[#FFF4E8] text-[#F4510B] border-[#F4510B]/30'
                    : 'bg-rose-50 text-rose-700 border-rose-200';
                const dotColor =
                  cls.liveStatus === 'Completed' || cls.liveStatus === 'In Progress'
                    ? 'bg-emerald-500'
                    : cls.liveStatus === 'Delayed'
                    ? 'bg-[#F4510B]'
                    : 'bg-rose-500';
                return (
                  <div
                    key={cls.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2 px-3 rounded-xl bg-white border border-[#F4510B]/15 hover:bg-[#FFF9F2] transition-colors text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-[#172B50] truncate">
                          {cls.program || 'Class'} &ndash; {cls.batch || cls.batchName || cls.name}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#172B50]/70">
                        <span>Coach: <strong className="text-[#172B50]">{cls.resolvedCoachName}</strong></span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-[#F4510B]" />
                          {cls.location || cls.center}
                        </span>
                        <span>•</span>
                        <span>Scheduled: {formatClockTime(cls.startTime) || cls.startTime || '—'}</span>
                        {cls.actualCheckInTime && (
                          <>
                            <span>•</span>
                            <span className="text-emerald-700 font-semibold">Check-in: {cls.actualCheckInTime}</span>
                          </>
                        )}
                        {cls.actualCheckOutTime && (
                          <>
                            <span>•</span>
                            <span className="text-emerald-700 font-semibold">Check-out: {cls.actualCheckOutTime}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-extrabold shrink-0 self-start sm:self-center ${statusBadge}`}>
                      {cls.liveStatus === 'Completed' ? (
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                      )}
                      {cls.liveStatus}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* 1. Quick Add Student Modal */}
      <Modal
        isOpen={modalType === 'student'}
        onClose={() => setModalType(null)}
        title="Quick Enroll New Student"
        subtitle="Register athlete into Little Spartans Academy"
      >
        <form onSubmit={handleCreateStudent} className="space-y-3.5">
          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1">Athlete Full Name *</label>
            <input
              type="text"
              required
              value={newStudentName}
              onChange={(e) => setNewStudentName(e.target.value)}
              placeholder="e.g. Aarav Kumar"
              className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Age (Years)</label>
              <input
                type="number"
                min="3"
                max="18"
                value={newStudentAge}
                onChange={(e) => setNewStudentAge(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Program</label>
              <select
                value={newStudentProgram}
                onChange={(e) => setNewStudentProgram(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              >
                {(data.programs || []).map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Parent / Guardian Name *</label>
              <input
                type="text"
                required
                value={newStudentParent}
                onChange={(e) => setNewStudentParent(e.target.value)}
                placeholder="Parent full name"
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Contact Phone *</label>
              <input
                type="tel"
                required
                value={newStudentPhone}
                onChange={(e) => setNewStudentPhone(e.target.value)}
                placeholder="+91 98888 77777"
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#172B5015] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalType(null)}
              className="px-4 py-2 text-xs font-semibold text-[#172B50] hover:bg-[#FFF4E8] rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 active:scale-95 transition-all"
            >
              Enroll Athlete Now
            </button>
          </div>
        </form>
      </Modal>

      {/* 2. Add Enquiry Modal */}
      <Modal
        isOpen={modalType === 'enquiry'}
        onClose={() => setModalType(null)}
        title="Add New Enquiry"
        subtitle="Capture prospective student information"
      >
        <form onSubmit={handleCreateEnquiry} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Child Name *</label>
              <input
                type="text"
                required
                value={enqChild}
                onChange={(e) => setEnqChild(e.target.value)}
                placeholder="Child's name"
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Parent Name *</label>
              <input
                type="text"
                required
                value={enqParent}
                onChange={(e) => setEnqParent(e.target.value)}
                placeholder="Parent's name"
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Phone Number *</label>
              <input
                type="tel"
                required
                value={enqPhone}
                onChange={(e) => setEnqPhone(e.target.value)}
                placeholder="+91 98..."
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Parent Email ID</label>
              <input
                type="email"
                value={enqEmail}
                onChange={(e) => setEnqEmail(e.target.value)}
                placeholder="parent@example.com"
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Location *</label>
              <select
                value={enqLocation}
                onChange={(e) => setEnqLocation(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              >
                {commonLocations.map((loc) => (
                  <option key={loc.id} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Interested Program</label>
              <select
                value={enqProgram}
                onChange={(e) => setEnqProgram(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              >
                {(data.programs || []).map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-[#172B5015] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalType(null)}
              className="px-4 py-2 text-xs font-semibold text-[#172B50] hover:bg-[#FFF4E8] rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 active:scale-95 transition-all"
            >
              Save Enquiry
            </button>
          </div>
        </form>
      </Modal>

      {/* 3. Quick Payment Modal */}
      <Modal
        isOpen={modalType === 'payment'}
        onClose={() => setModalType(null)}
        title="Record Fee Collection"
        subtitle="Generate instant receipt for tuition fee"
      >
        <form onSubmit={handleQuickPayment} className="space-y-3.5">
          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1">Select Student</label>
            <select
              value={payStudent}
              onChange={(e) => setPayStudent(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
            >
              {(data.students || []).map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name} ({s.program})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1">Fee Amount (₹)</label>
            <input
              type="number"
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
            />
          </div>

          <div className="pt-3 border-t border-[#172B5015] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalType(null)}
              className="px-4 py-2 text-xs font-semibold text-[#172B50] hover:bg-[#FFF4E8] rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 active:scale-95 transition-all"
            >
              Record Payment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
