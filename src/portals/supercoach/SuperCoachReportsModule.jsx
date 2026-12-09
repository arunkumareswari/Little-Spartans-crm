import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart2,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  GraduationCap,
  MapPin,
  Package,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import Modal from '../../components/common/Modal';
import { ATTENDANCE_APPROVAL_STATUSES, ATTENDANCE_STATUSES } from '../../services/attendanceService';
import { useAttendanceApi } from '../../features/attendance/useAttendanceApi';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import { addDaysIso, mondayOf } from '../../features/scheduling/sessionAdapter';
import { csvLine } from '../../features/reports/exportOptions';

export default function SuperCoachReportsModule({
  data: dataProp = null,
  assignedLocations = [],
  onNavigateTab,
}) {
  const crm = useCrm();
  const { addToast } = crm;
  // The portal passes server data; marks and the kids seen in them come from the attendance API (view only).
  const onApi = Boolean(dataProp);
  const attendanceApi = useAttendanceApi(onApi, { viewOnly: true });
  const [reportingPeriod, setReportingPeriod] = useState('This Week');
  const [customDate, setCustomDate] = useState(() => todayLocalIso());

  // The chosen period as [from, to] (calendar dates). Classes are loaded for this month; marks for the last six weeks.
  const period = useMemo(() => {
    const today = todayLocalIso();
    if (reportingPeriod === 'Custom Date') return { from: customDate, to: customDate };
    if (reportingPeriod === 'This Month') {
      const [y, m] = today.split('-').map(Number);
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate(); // day 0 of next month
      return { from: `${today.slice(0, 8)}01`, to: `${today.slice(0, 8)}${String(last).padStart(2, '0')}` };
    }
    const monday = mondayOf(today);
    return { from: monday, to: addDaysIso(monday, 6) };
  }, [reportingPeriod, customDate]);
  const inPeriod = (date) => !onApi || (Boolean(date) && date >= period.from && date <= period.to);

  const data = useMemo(() => {
    if (!onApi) return crm.data;
    const a = attendanceApi.data;
    return {
      ...dataProp,
      students: a.students,
      attendanceRecords: a.attendanceRecords,
      equipment: (dataProp.equipment || []).map((eq) => ({ ...eq, totalQuantity: eq.totalQty, availableQuantity: eq.availableQty, damagedQuantity: eq.damagedQty })),
    };
  }, [onApi, crm.data, dataProp, attendanceApi.data]);
  const [insightFilter, setInsightFilter] = useState('Location Overview');
  const [previewReport, setPreviewReport] = useState(null);

  const normLoc = (v) => String(v || '').trim().toLowerCase();
  const isAuthorizedLoc = (loc) => {
    if (!loc) return false;
    return assignedLocations.some((a) => normLoc(a) === normLoc(loc));
  };

  const scopedSchedules = useMemo(
    () => (data.classSchedules || []).filter((s) => s.status !== 'Cancelled' && isAuthorizedLoc(s.location || s.center) && inPeriod(s.date)),
    [data.classSchedules, assignedLocations, period, onApi]
  );

  const scopedStudents = useMemo(
    () => (data.students || []).filter((s) => s.status !== 'Inactive' && isAuthorizedLoc(s.center)),
    [data.students, assignedLocations]
  );

  const scopedCoaches = useMemo(
    () => (data.coaches || []).filter((c) => c.status !== 'Inactive' && (onApi || isAuthorizedLoc(c.center))),
    [data.coaches, assignedLocations]
  );

  const scopedEquipment = useMemo(
    () => (data.equipment || []).filter((e) => isAuthorizedLoc(e.location || e.center)),
    [data.equipment, assignedLocations]
  );

  const scopedAttendance = useMemo(
    () => (data.attendanceRecords || []).filter((r) => isAuthorizedLoc(r.location || r.center) && inPeriod(r.date)),
    [data.attendanceRecords, assignedLocations, period, onApi]
  );

  const scopedEvaluations = useMemo(
    () => (data.evaluations || []).filter((e) => !e.location || isAuthorizedLoc(e.location || e.center)),
    [data.evaluations, assignedLocations]
  );

  // Register compliance: classes that have started in the period with at least one mark.
  const registerCompliance = (schedules) => {
    const now = new Date();
    const nowHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const today = todayLocalIso();
    const due = schedules.filter((s) => s.date < today || (s.date === today && s.startTime <= nowHm));
    if (due.length === 0) return null;
    const marked = new Set(scopedAttendance.map((r) => r.sessionId));
    return Math.round((due.filter((s) => marked.has(s.id)).length / due.length) * 100);
  };

  // Compliance Rate from approved attendance (sample); on the API, register compliance
  const complianceRate = useMemo(() => {
    if (onApi) return registerCompliance(scopedSchedules);
    const approved = scopedAttendance.filter((r) => r.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED);
    if (approved.length === 0) return 100;
    const present = approved.filter((r) => r.status === ATTENDANCE_STATUSES.PRESENT).length;
    return Math.round((present / approved.length) * 100);
  }, [scopedAttendance, scopedSchedules, onApi]);

  // Weekly Summary counts
  const upcomingCount = scopedSchedules.filter((s) => !s.status || s.status === 'Scheduled' || s.status === 'Upcoming').length;
  const completedCount = scopedSchedules.filter((s) => s.status === 'Completed').length;

  // Grouped Bar Chart Data
  const chartRows = useMemo(() => {
    return assignedLocations.map((loc) => {
      const classesCount = scopedSchedules.filter((s) => normLoc(s.location || s.center) === normLoc(loc)).length;
      const locAtt = scopedAttendance.filter(
        (r) => normLoc(r.location || r.center) === normLoc(loc) && r.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED
      );
      const present = locAtt.filter((r) => r.status === ATTENDANCE_STATUSES.PRESENT).length;
      const attPct = locAtt.length > 0 ? Math.round((present / locAtt.length) * 100) : 0;
      const compPct = onApi
        ? registerCompliance(scopedSchedules.filter((s) => normLoc(s.location || s.center) === normLoc(loc))) ?? 0
        : locAtt.length > 0 ? 100 : classesCount > 0 ? 100 : 0;
      return {
        location: loc,
        classes: classesCount,
        attendancePct: attPct,
        compliancePct: compPct,
      };
    });
  }, [assignedLocations, scopedSchedules, scopedAttendance, onApi]);

  const maxChartVal = Math.max(10, ...chartRows.map((r) => Math.max(r.classes, r.attendancePct, r.compliancePct)));

  const downloadCsv = (filename, headers, rows, reportTitle) => {
    if (!rows || rows.length === 0) {
      addToast(`No records available for ${reportTitle}.`, 'warning');
      return;
    }
    // R2-03: csvLine quotes each cell and stops text from running as a spreadsheet formula.
    const meta = [
      csvLine(['Report Title', reportTitle]),
      csvLine(['Reporting Period', reportingPeriod === 'Custom Date' ? customDate : reportingPeriod]),
      csvLine(['Generated At', new Date().toLocaleString()]),
      csvLine(['Authorized Locations', assignedLocations.join('; ')]),
      '',
    ];
    const csvLines = [
      ...meta,
      csvLine(headers),
      ...rows.map(csvLine),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    addToast(`${reportTitle} downloaded successfully.`, 'success');
  };

  const reportCards = [
    {
      id: 'location_performance',
      title: 'Location Performance Report',
      desc: 'Multi-center participation, attendance compliance & court utilization.',
      icon: MapPin,
      accent: 'from-[#FFF4E8] to-white border-[#F4510B]/20',
      iconBg: 'bg-[#FFF4E8] text-[#F4510B]',
      headers: ['Location', 'Active Classes', 'Enrolled Students', 'Approved Attendance %'],
      rows: chartRows.map((r) => [
        r.location,
        r.classes,
        onApi
          ? (data.locations || []).find((l) => normLoc(l.name) === normLoc(r.location))?.athletes ?? 0
          : scopedStudents.filter((s) => normLoc(s.center) === normLoc(r.location)).length,
        `${r.attendancePct}%`,
      ]),
      filename: `location-performance-${customDate}.csv`,
    },
    {
      id: 'coach_audit',
      title: 'Coach Performance Audit',
      desc: 'Attendance registers, batch progress, and reported operational issues.',
      icon: Users,
      accent: 'from-[#E8F8F0] to-white border-emerald-200',
      iconBg: 'bg-emerald-50 text-emerald-600',
      headers: ['Coach Name', 'Assigned Location', 'Specialization', 'Classes Conducted', 'Status'],
      rows: scopedCoaches.map((c) => [
        c.name,
        (c.centerNames && c.centerNames.length ? c.centerNames.join(', ') : c.center) || '—',
        c.specialization || (onApi ? '—' : 'Academy Coach'),
        onApi
          ? scopedSchedules.filter((s) => (s.coachIds || []).includes(c.uuid) && (data.coachAttendanceRecords || []).some((r) => r.sessionId === s.id && r.coachId === c.uuid)).length
          : scopedSchedules.filter((s) => s.coachId === c.id || normLoc(s.coachName) === normLoc(c.name)).length,
        c.status || 'Active',
      ]),
      filename: `coach-performance-audit-${customDate}.csv`,
    },
    {
      id: 'equipment_audit',
      title: 'Equipment Inventory & Damage',
      desc: 'Complete stock audit, verified coach reports, and maintenance backlog.',
      icon: Package,
      accent: 'from-[#E8F4FF] to-white border-sky-200',
      iconBg: 'bg-sky-50 text-sky-600',
      headers: ['Equipment Name', 'Location', 'Total Qty', 'Available Qty', 'Damaged Qty', 'Condition'],
      rows: scopedEquipment.map((eq) => [
        eq.name,
        eq.location || eq.center || '—',
        eq.totalQuantity ?? eq.quantity ?? 0,
        eq.availableQuantity ?? eq.available ?? 0,
        eq.damagedQuantity ?? eq.damaged ?? 0,
        eq.condition || eq.status || 'Good',
      ]),
      filename: `equipment-inventory-audit-${customDate}.csv`,
    },
    {
      id: 'student_progress',
      title: 'Student Progress Ledger',
      desc: 'Program evaluations, age-group assessments, and skill badges.',
      icon: GraduationCap,
      accent: 'from-[#F3EAFE] to-white border-purple-200',
      iconBg: 'bg-purple-50 text-purple-600',
      headers: ['Student ID', 'Student Name', 'Location', 'Program', 'Batch', 'Status'],
      rows: scopedStudents.map((s) => [
        s.id,
        s.name,
        s.center || '—',
        s.program || '—',
        s.batch || s.batchName || '—',
        s.status || 'Active',
      ]),
      filename: `student-progress-ledger-${customDate}.csv`,
    },
  ];

  return (
    <div className="space-y-5">
      {/* 1. Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-1">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#FFF4E8] border border-[#F4510B]/20 flex items-center justify-center shrink-0">
            <BarChart2 className="w-6 h-6 text-[#F4510B]" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-[#172B50] tracking-tight">
              Super Coach Multi-Location Analytics &amp; Reports
            </h1>
            <p className="text-xs sm:text-sm text-[#172B50]/65 font-medium mt-0.5">
              Generate operational audits for class completion, coach rosters, equipment health, and attendance across authorized centers.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={reportingPeriod}
            onChange={(e) => setReportingPeriod(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white border border-[#172B5018] text-xs font-bold text-[#172B50] outline-none cursor-pointer"
          >
            <option value="This Week">This Week</option>
            <option value="This Month">This Month</option>
            <option value="Custom Date">Custom Date</option>
          </select>
          {reportingPeriod === 'Custom Date' && (
            <input
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-white border border-[#172B5018] text-xs font-bold text-[#172B50] outline-none"
            />
          )}
          <button
            type="button"
            onClick={() => onNavigateTab && onNavigateTab('coaches')}
            title="Search Faculty & Records"
            className="w-9 h-9 rounded-full bg-white border border-[#172B5018] flex items-center justify-center text-[#172B50] hover:bg-[#FFF4E8] cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab && onNavigateTab('attendance')}
            title="Notifications & Attendance"
            className="w-9 h-9 rounded-full bg-white border border-[#172B5018] flex items-center justify-center text-[#172B50] hover:bg-[#FFF4E8] cursor-pointer"
          >
            <Bell className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab && onNavigateTab('schedules')}
            title="Quick Add Schedule"
            className="w-9 h-9 rounded-full bg-[#F4510B] text-white flex items-center justify-center hover:bg-[#d94406] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 2. 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          { label: 'Audit Reports', value: '4 Available', icon: FileText, bg: 'from-[#FFF4E8] to-white border-[#F4510B]/20', iconBg: 'bg-[#FFF4E8] text-[#F4510B]' },
          { label: 'Reporting Centers', value: `${assignedLocations.length} Centers`, icon: MapPin, bg: 'from-[#E8F8F0] to-white border-emerald-200', iconBg: 'bg-emerald-50 text-emerald-600' },
          { label: 'Compliance Rate', value: complianceRate === null ? '—' : `${complianceRate}%`, icon: ShieldCheck, bg: 'from-[#E8F4FF] to-white border-sky-200', iconBg: 'bg-sky-50 text-sky-600' },
          { label: 'Cadence', value: 'Weekly Sync', icon: Clock, bg: 'from-[#F3EAFE] to-white border-purple-200', iconBg: 'bg-purple-50 text-purple-600' },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className={`bg-gradient-to-br ${kpi.bg} rounded-2xl border p-4 shadow-xs flex items-center gap-3`}>
              <div className={`w-10 h-10 rounded-xl ${kpi.iconBg} flex items-center justify-center shrink-0`}>
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[#172B50]/65 truncate">{kpi.label}</p>
                <p className="text-lg sm:text-xl font-black text-[#172B50] leading-tight truncate">{kpi.value}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* 3. 4 Report Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {reportCards.map((rep) => {
          const Icon = rep.icon;
          return (
            <div key={rep.id} className={`bg-gradient-to-br ${rep.accent} rounded-2xl border p-4 shadow-xs flex flex-col justify-between`}>
              <div>
                <div className={`w-10 h-10 rounded-xl ${rep.iconBg} flex items-center justify-center mb-3`}>
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-black text-[#172B50] leading-snug">{rep.title}</h3>
                <p className="text-xs text-[#172B50]/70 mt-1 leading-relaxed">{rep.desc}</p>
              </div>
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadCsv(rep.filename, rep.headers, rep.rows, rep.title)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#172B50] text-white text-xs font-bold hover:bg-[#0f1e3a] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Report</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewReport(rep)}
                  title="Preview Report"
                  className="w-9 h-9 rounded-xl bg-[#F4510B] text-white flex items-center justify-center hover:bg-[#d94406] cursor-pointer shrink-0"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* 4. Quick Insights & This Week Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Quick Insights Grouped Bar Chart */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-black text-[#172B50]">Quick Insights</h3>
            <select
              value={insightFilter}
              onChange={(e) => setInsightFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-[#172B5018] text-xs font-bold text-[#172B50] bg-[#FFF9F2] outline-none"
            >
              <option value="Location Overview">Location Overview</option>
              <option value="Coach Overview">Coach Overview</option>
              <option value="Attendance Overview">Attendance Overview</option>
              <option value="Class Overview">Class Overview</option>
            </select>
          </div>

          <div className="flex items-end justify-around gap-3 h-44 pt-4 px-2 border-b border-[#172B5012]">
            {chartRows.map((row) => (
              <div key={row.location} className="flex-1 flex flex-col items-center h-full justify-end gap-1.5">
                <div className="flex items-end gap-1 h-32">
                  <div
                    className="w-3 sm:w-4 rounded-t-md bg-[#F4510B]"
                    style={{ height: `${Math.max(10, Math.round((row.classes / maxChartVal) * 100))}%` }}
                    title={`Classes: ${row.classes}`}
                  />
                  <div
                    className="w-3 sm:w-4 rounded-t-md bg-emerald-500"
                    style={{ height: `${Math.max(10, Math.round((row.attendancePct / 100) * 100))}%` }}
                    title={`Attendance: ${row.attendancePct}%`}
                  />
                  <div
                    className="w-3 sm:w-4 rounded-t-md bg-purple-500"
                    style={{ height: `${Math.max(10, Math.round((row.compliancePct / 100) * 100))}%` }}
                    title={`Compliance: ${row.compliancePct}%`}
                  />
                </div>
                <span className="text-[10px] font-bold text-[#172B50]/75 text-center truncate max-w-[72px]">
                  {row.location}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-3 text-[11px] font-bold text-[#172B50]/75">
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#F4510B]" /> Classes</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Attendance %</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-purple-500" /> Compliance %</span>
          </div>
        </div>

        {/* This Week Summary */}
        <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs flex flex-col justify-between">
          <div className="flex items-center gap-2 mb-3">
            <Calendar className="w-4 h-4 text-[#F4510B]" />
            <h3 className="text-sm font-black text-[#172B50]">This Week Summary</h3>
          </div>
          <div className="grid grid-cols-2 gap-2.5 flex-1">
            <div className="p-3 rounded-xl bg-[#FFF4E8] border border-[#F4510B]/15">
              <p className="text-xl font-black text-[#172B50]">{scopedSchedules.length}</p>
              <p className="text-[11px] font-bold text-[#172B50]/70 mt-0.5">Total Classes</p>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <p className="text-xl font-black text-emerald-900">{upcomingCount}</p>
              <p className="text-[11px] font-bold text-emerald-700 mt-0.5">Upcoming</p>
            </div>
            <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
              <p className="text-xl font-black text-sky-900">{completedCount}</p>
              <p className="text-[11px] font-bold text-sky-700 mt-0.5">Completed</p>
            </div>
            <div className="p-3 rounded-xl bg-purple-50 border border-purple-200">
              <p className="text-xl font-black text-purple-900">{scopedStudents.length}</p>
              <p className="text-[11px] font-bold text-purple-700 mt-0.5">Total Students</p>
            </div>
          </div>
        </div>
      </div>

      {/* Report Preview Modal */}
      {previewReport && (
        <Modal
          isOpen={Boolean(previewReport)}
          onClose={() => setPreviewReport(null)}
          title={previewReport.title}
          subtitle={`${reportingPeriod} • ${assignedLocations.length} Authorized Locations`}
          maxWidth="max-w-3xl"
        >
          <div className="space-y-3">
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#172B5014] text-[10.5px] uppercase text-[#172B50]/60">
                    {previewReport.headers.map((h) => (
                      <th key={h} className="py-2 pr-3">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#172B500C]">
                  {previewReport.rows.length === 0 ? (
                    <tr>
                      <td colSpan={previewReport.headers.length} className="py-6 text-center text-[#172B50]/60">
                        No records available for the selected period.
                      </td>
                    </tr>
                  ) : (
                    previewReport.rows.map((r, idx) => (
                      <tr key={idx} className="hover:bg-[#FFF9F2]">
                        {r.map((cell, cIdx) => (
                          <td key={cIdx} className="py-2 pr-3 font-semibold text-[#172B50]">{cell}</td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#172B5012]">
              <button
                type="button"
                onClick={() => downloadCsv(previewReport.filename, previewReport.headers, previewReport.rows, previewReport.title)}
                className="px-4 py-2 rounded-xl bg-[#F4510B] text-white text-xs font-bold hover:bg-[#d94406] cursor-pointer inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download CSV</span>
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
