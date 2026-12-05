import React from 'react';
import { BarChart3, TrendingUp, Download, PieChart, Users, Award, ShieldCheck } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { RevenueTrendChart, AttendanceDonutChart, ProgramDistributionChart } from '../../components/common/Charts';
import { useQuery } from '@tanstack/react-query';
import { analyticsSummary } from '../../services/reports';
import { auditSentence } from '../../features/access/auditText';
import { csvLine, downloadFile } from '../../features/reports/exportOptions';

export default function ReportsAnalytics() {
  const { addToast } = useCrm();
  const query = useQuery({ queryKey: ['analytics', 'summary'], queryFn: analyticsSummary });
  const summary = query.data;

  const totalStudents = summary?.children.total || 0;
  const activeStudents = summary?.children.enrolled || 0;
  const retentionRate = totalStudents > 0 ? ((activeStudents / totalStudents) * 100).toFixed(1) : null;
  const enquiries = { length: summary?.leads.total || 0 };
  const students = { length: totalStudents };
  const leadKpis = { converted: summary?.leads.converted || 0 };
  const conversionRate = enquiries.length > 0 ? ((leadKpis.converted / enquiries.length) * 100).toFixed(1) : null;
  const coaches = { length: summary?.coaches || 0 };
  const coachRatio = coaches.length > 0 && students.length > 0
    ? `1 : ${(students.length / coaches.length).toFixed(1)}`
    : (coaches.length > 0 ? '1 : 0' : '--');
  // There is no parent feedback on the server yet.
  const feedback = [];
  const npsScore = null;

  const sourceEntries = (summary?.leads.bySource || []).map(({ source, count }) => ({
    source: auditSentence(source.toLowerCase()),
    count,
    pct: enquiries.length > 0 ? Math.round((count / enquiries.length) * 100) : 0,
  }));

  const handleExport = () => {
    if (!summary) {
      addToast('The figures have not loaded yet.', 'warning');
      return;
    }
    const rows = [
      ['Metric', 'Value'],
      ['Children', totalStudents],
      ['Children with an active enrolment', activeStudents],
      ['Coaches', coaches.length],
      ['Enquiries', enquiries.length],
      ['Enquiries converted', leadKpis.converted],
      ['Attendance present today', summary.attendance.present],
      ['Attendance absent today', summary.attendance.absent],
      ...sourceEntries.map((s) => [`Enquiries from ${s.source}`, s.count]),
      ...summary.programs.map((p) => [`Enrolled in ${p.name}`, p.students]),
    ];
    downloadFile(`spartans_analytics_${new Date().toISOString().slice(0, 10)}.csv`, rows.map(csvLine).join('\n'), 'text/csv;charset=utf-8');
  };

  return (
    <div className="space-y-6">
      {query.error && (
        <div className="px-4 py-3 rounded-xl border text-xs font-bold bg-rose-50 border-rose-200 text-rose-800">
          Could not load: {query.error.message}
        </div>
      )}
      {/* Header */}
      <div className="flex items-center justify-end pb-2">
        <button
          onClick={handleExport}
          className="flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 active:scale-95 transition-all self-start sm:self-auto"
        >
          <Download className="w-4 h-4 text-white" />
          <span>Export Analytics Report</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-[#172B501A] shadow-card">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#172B50] opacity-70 block mb-1">
            Student Retention
          </span>
          <h3 className="text-3xl font-extrabold text-[#172B50]">
            {retentionRate !== null ? `${retentionRate}%` : '--'}
          </h3>
          <p className="text-xs font-bold text-[#F4510B] mt-1">
            {students.length > 0 ? `${activeStudents} of ${students.length} active` : 'No enrolled athletes recorded'}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#172B501A] shadow-card">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#172B50] opacity-70 block mb-1">
            Trial Conversion Rate
          </span>
          <h3 className="text-3xl font-extrabold text-[#172B50]">
            {conversionRate !== null ? `${conversionRate}%` : '--'}
          </h3>
          <p className="text-xs font-bold text-[#F4510B] mt-1">
            {enquiries.length > 0 ? `${leadKpis.converted} converted from ${enquiries.length} leads` : 'No lead conversion records'}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#172B501A] shadow-card">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#172B50] opacity-70 block mb-1">
            Coach-to-Student Ratio
          </span>
          <h3 className="text-3xl font-extrabold text-[#172B50]">{coachRatio}</h3>
          <p className="text-xs font-semibold text-[#172B50] opacity-75 mt-1">
            {coaches.length > 0 ? `${coaches.length} certified coach${coaches.length === 1 ? '' : 'es'}` : 'No coaches registered'}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#172B501A] shadow-card">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#172B50] opacity-70 block mb-1">
            Parent Net Promoter (NPS)
          </span>
          <h3 className="text-3xl font-extrabold text-[#F4510B]">
            {npsScore !== null ? `${npsScore > 0 ? `+${npsScore}` : npsScore}` : '--'}
          </h3>
          <p className="text-xs font-semibold text-[#172B50] opacity-75 mt-1">
            {feedback.length > 0 ? `${feedback.length} parent evaluation${feedback.length === 1 ? '' : 's'}` : 'No feedback ratings recorded'}
          </p>
        </div>
      </div>

      {/* Main Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <RevenueTrendChart payments={[]} students={(summary?.joined || []).map((createdAt) => ({ createdAt }))} />
        </div>
        <div>
          <AttendanceDonutChart
            totalRecords={(summary?.attendance.present || 0) + (summary?.attendance.absent || 0)}
            attendedCount={summary?.attendance.present || 0}
            absentCount={summary?.attendance.absent || 0}
            presentRate={summary && summary.attendance.present + summary.attendance.absent > 0 ? Math.round((summary.attendance.present / (summary.attendance.present + summary.attendance.absent)) * 100) : 0}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ProgramDistributionChart counts={summary?.programs || []} total={summary?.children.enrolled || 0} />

        {/* Lead Source Breakdown */}
        <div className="bg-white rounded-2xl p-5 border border-[#172B501A] shadow-card">
          <div className="pb-3 border-b border-[#172B5012] mb-4">
            <h4 className="text-sm font-extrabold text-[#172B50]">Acquisition Channels & Lead Attribution</h4>
            <p className="text-xs text-[#172B50] opacity-70">
              {enquiries.length > 0 ? `Distribution across ${enquiries.length} enquiry channels` : 'Real-time enquiry source attribution'}
            </p>
          </div>

          {sourceEntries.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-center">
              <PieChart className="w-10 h-10 text-[#172B50]/30 mb-2" />
              <p className="text-sm font-bold text-[#172B50]">No Lead Attribution Data Yet</p>
              <p className="text-xs text-[#172B50]/70 mt-1 max-w-xs">
                Enquiries logged via admissions desk or imported leads will automatically track acquisition channel metrics.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {sourceEntries.map(item => (
                <div key={item.source}>
                  <div className="flex justify-between text-xs font-bold mb-1">
                    <span className="text-[#172B50]">{item.source}</span>
                    <span className="text-[#F4510B]">{item.count} Leads ({item.pct}%)</span>
                  </div>
                  <div className="w-full h-2.5 bg-[#FFF4E8] rounded-full overflow-hidden border border-[#172B5015]">
                    <div
                      style={{ width: `${item.pct}%` }}
                      className="h-full bg-[#172B50] rounded-full transition-all duration-700"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

    </div>
  );
}
