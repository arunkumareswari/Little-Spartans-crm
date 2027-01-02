import React, { useMemo, useState } from 'react';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';

const pad = (n) => String(n).padStart(2, '0');
const ymdOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  ClipboardCheck,
  FileText,
  Layers,
  MapPin,
  Users,
  Zap,
} from 'lucide-react';

export default function CoachClassesOverview({
  myClasses = [],
  mySchedules = [],
  myStudents = [],
  coachProfile,
  onNavigateView,
  onOpenSessionNotes,
}) {
  const [scheduleViewMode, setScheduleViewMode] = useState('Week'); // 'Week' | 'Month' | 'List'
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDayYmd, setSelectedDayYmd] = useState(() => new Date().toLocaleDateString('en-CA'));

  // Compute Monday..Sunday of the selected week
  const weekDays = useMemo(() => {
    const now = new Date();
    const day = now.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const monday = new Date(now);
    monday.setDate(now.getDate() + diffToMon + weekOffset * 7);

    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const ymd = ymdOf(d);
      const shortDay = d.toLocaleDateString('en-US', { weekday: 'short' });
      const fullDay = d.toLocaleDateString('en-US', { weekday: 'long' });
      const shortDate = d.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
      return { ymd, shortDay, fullDay, shortDate, isToday: ymd === todayLocalIso() };
    });
  }, [weekOffset]);

  const dateRangeLabel = `${weekDays[0]?.shortDate} – ${weekDays[6]?.shortDate}, ${weekDays[6]?.ymd.slice(0, 4)}`;
  // Classes still to come, soonest first.
  const upcoming = useMemo(() => {
    const today = todayLocalIso();
    return mySchedules.filter((s) => s.date >= today && (!s.statusCode || s.statusCode === 'SCHEDULED'));
  }, [mySchedules]);

  // Group courts/arenas from schedules
  const courtAllocations = useMemo(() => {
    const map = {};
    mySchedules.forEach((s) => {
      // The academy has no courts on record, so classes are grouped by centre.
      const court = s.venue || s.location || coachProfile?.center || '—';
      map[court] = (map[court] || 0) + 1;
    });
    const entries = Object.entries(map).map(([name, count]) => ({ name, count }));
    return entries;
  }, [mySchedules, coachProfile]);

  const batchColors = [
    'bg-[#FFF4E8] border-[#F4510B]/25 text-[#172B50]',
    'bg-sky-50 border-sky-200 text-[#172B50]',
    'bg-purple-50 border-purple-200 text-[#172B50]',
    'bg-emerald-50 border-emerald-200 text-[#172B50]',
  ];

  return (
    <div className="space-y-4">
      {/* TOP ROW: My Assigned Batches + Weekly Training Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* 1. My Assigned Batches */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#172B5014] shadow-xs p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#F4510B]" />
                <h3 className="text-sm font-black text-[#172B50]">
                  My Assigned Batches ({myClasses.length})
                </h3>
              </div>
            </div>

            {myClasses.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#172B50]/60 bg-[#FFF9F2] rounded-xl border border-[#F4510B]/15">
                No batches assigned yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {myClasses.map((batch) => {
                  const athleteCount = myStudents.filter(
                    (s) => (s.batchIds || []).includes(batch.id)
                  ).length;
                  return (
                    <div
                      key={batch.id}
                      onClick={() => onNavigateView('students')}
                      className="p-3 rounded-xl bg-white border border-[#172B5012] hover:border-[#F4510B]/35 hover:bg-[#FFF9F2] transition-all flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-[#FFF4E8] text-[#F4510B] text-[10px] font-extrabold">
                            {batch.name}
                          </span>
                          <span className="text-xs font-extrabold text-[#172B50] truncate">
                            {batch.program}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#172B50]/65">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-[#F4510B]" />
                            {batch.center || coachProfile?.center || '—'}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-[#172B50]/50" />
                            {batch.days || batch.schedule || '—'}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3 h-3 text-[#172B50]/50" />
                            {athleteCount} Kids
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-extrabold">
                          {batch.status || 'Active'}
                        </span>
                        <ChevronRight className="w-4 h-4 text-[#172B50]/45" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* 2. Weekly Training Schedule */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#172B5014] shadow-xs p-4 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#F4510B]" />
                <h3 className="text-sm font-black text-[#172B50]">Weekly Training Schedule</h3>
              </div>
              <div className="inline-flex rounded-full bg-slate-100 p-0.5 text-[11px] font-bold">
                {['Week', 'Month', 'List'].map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setScheduleViewMode(mode)}
                    className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                      scheduleViewMode === mode ? 'bg-[#F4510B] text-white' : 'text-[#172B50]/70 hover:text-[#172B50]'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 mb-3 text-xs font-bold text-[#172B50]">
              <button
                type="button"
                aria-label="Previous week"
                onClick={() => setWeekOffset((w) => w - 1)}
                className="w-11 h-11 sm:w-6 sm:h-6 rounded-full border border-[#172B5018] flex items-center justify-center hover:bg-[#FFF4E8] active:bg-[#FFE8D6] cursor-pointer shrink-0 touch-manipulation"
              >
                <ChevronLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
              <span className="flex-1 text-center sm:flex-none sm:text-left">{dateRangeLabel}</span>
              <button
                type="button"
                aria-label="Next week"
                onClick={() => setWeekOffset((w) => w + 1)}
                className="w-11 h-11 sm:w-6 sm:h-6 rounded-full border border-[#172B5018] flex items-center justify-center hover:bg-[#FFF4E8] active:bg-[#FFE8D6] cursor-pointer shrink-0 touch-manipulation"
              >
                <ChevronRight className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            </div>

            {/* Mobile 7-Day Date Strip + Selected Date Sessions (< sm) */}
            <div className="sm:hidden space-y-3">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {weekDays.map((day) => {
                  const activeYmd = weekDays.some((d) => d.ymd === selectedDayYmd)
                    ? selectedDayYmd
                    : weekDays[0]?.ymd;
                  const isSelected = day.ymd === activeYmd;
                  return (
                    <button
                      key={day.ymd}
                      type="button"
                      onClick={() => setSelectedDayYmd(day.ymd)}
                      className={`min-w-[48px] min-h-[44px] px-2 py-1.5 rounded-xl text-center border shrink-0 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#F4510B] text-white border-[#F4510B] shadow-2xs'
                          : day.isToday
                          ? 'bg-[#FFF4E8] text-[#F4510B] border-[#F4510B40]'
                          : 'bg-[#FFF9F2] text-[#172B50] border-[#172B5010]'
                      }`}
                    >
                      <span className="text-[10px] font-extrabold block">{day.shortDay}</span>
                      <span className="text-[10px] opacity-85 block">{day.shortDate}</span>
                    </button>
                  );
                })}
              </div>

              {(() => {
                const activeYmd = weekDays.some((d) => d.ymd === selectedDayYmd)
                  ? selectedDayYmd
                  : weekDays[0]?.ymd;
                const selectedSessions = mySchedules.filter((s) => s.date === activeYmd);
                if (selectedSessions.length === 0) {
                  return (
                    <div className="py-6 px-3 rounded-xl bg-[#FFF9F2] border border-[#172B5010] text-center text-xs font-semibold text-[#172B50]/60">
                      No classes scheduled for this date.
                    </div>
                  );
                }
                return (
                  <div className="space-y-2">
                    {selectedSessions.map((ses, idx) => (
                      <div
                        key={ses.id}
                        onClick={() => onNavigateView('attendance')}
                        className={`p-3 rounded-xl border text-xs cursor-pointer hover:opacity-90 flex items-center justify-between gap-2 ${
                          batchColors[idx % batchColors.length]
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-extrabold truncate">{ses.program || ses.className}</p>
                          <p className="text-[11px] opacity-80 truncate">
                            {ses.batch || ses.className} • {ses.location || 'Academy'}
                          </p>
                        </div>
                        <span className="text-[11px] font-bold shrink-0">
                          {ses.startTime || ses.timingDisplay}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* Desktop 7-Column Grid (sm+) */}
            <div className="hidden sm:grid grid-cols-7 gap-1 sm:gap-1.5 overflow-x-auto">
              {weekDays.map((day) => {
                const daySessions = mySchedules.filter(
                  (s) =>
                    s.date === day.ymd
                );
                return (
                  <div key={day.ymd} className="min-w-0 sm:min-w-[80px] space-y-1.5">
                    <div
                      className={`p-1.5 rounded-xl text-center border ${
                        day.isToday
                          ? 'bg-[#F4510B] text-white border-[#F4510B]'
                          : 'bg-[#FFF9F2] text-[#172B50] border-[#172B5010]'
                      }`}
                    >
                      <span className="text-[10px] font-extrabold block">{day.shortDay}</span>
                      <span className="text-[9.5px] opacity-80 block">{day.shortDate}</span>
                    </div>
                    <div className="space-y-1 min-h-[110px]">
                      {daySessions.map((ses, idx) => (
                        <div
                          key={ses.id}
                          onClick={() => onNavigateView('attendance')}
                          className={`p-1.5 rounded-lg border text-[10px] cursor-pointer hover:opacity-90 ${
                            batchColors[idx % batchColors.length]
                          }`}
                        >
                          <p className="font-extrabold truncate">{ses.batch || ses.className}</p>
                          <p className="text-[9px] opacity-75 truncate">{ses.startTime || ses.timingDisplay}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* BOTTOM ROW: Upcoming Sessions + Court / Location Allocation + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        {/* 3. Upcoming Sessions */}
        <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#F4510B]" />
                <h3 className="text-sm font-black text-[#172B50]">Upcoming Sessions</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigateView('schedules')}
                className="text-[11px] font-bold text-[#F4510B] hover:underline cursor-pointer"
              >
                View Full Schedule →
              </button>
            </div>
            {upcoming.length === 0 ? (
              <p className="text-xs text-[#172B50]/60 py-6 text-center">No upcoming sessions scheduled.</p>
            ) : (
              <div className="space-y-2">
                {upcoming.slice(0, 3).map((ses) => (
                  <div
                    key={ses.id}
                    onClick={() => onNavigateView('attendance')}
                    className="p-2.5 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/15 flex items-center justify-between gap-2 cursor-pointer hover:bg-[#FFF4E8]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#172B50] truncate">
                        {ses.batch || ses.className} • {ses.program}
                      </p>
                      <p className="text-[10.5px] text-[#172B50]/65 truncate">
                        {ses.date} • {ses.startTime} • {ses.location}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#172B50]/45 shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 4. Court / Location Allocation */}
        <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <MapPin className="w-4 h-4 text-[#F4510B]" />
              <h3 className="text-sm font-black text-[#172B50]">Court / Location Allocation</h3>
            </div>
            <div className="space-y-2">
              {courtAllocations.map((c) => (
                <div
                  key={c.name}
                  className="p-2.5 rounded-xl bg-white border border-[#172B5012] flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-bold text-[#172B50] truncate">{c.name}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10.5px] font-extrabold shrink-0">
                    {c.count} {c.count === 1 ? 'Session' : 'Sessions'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 5. Quick Actions */}
        <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Zap className="w-4 h-4 text-[#F4510B]" />
              <h3 className="text-sm font-black text-[#172B50]">Quick Actions</h3>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigateView('attendance')}
                className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 hover:bg-emerald-100/70 flex flex-col items-center justify-center gap-1.5 text-xs font-extrabold text-[#172B50] cursor-pointer"
              >
                <ClipboardCheck className="w-4.5 h-4.5 text-emerald-600" />
                <span>Mark Attendance</span>
              </button>
              <button
                type="button"
                onClick={() => (onOpenSessionNotes ? onOpenSessionNotes() : onNavigateView('evaluations'))}
                className="p-3 rounded-xl bg-purple-50/80 border border-purple-200 hover:bg-purple-100/70 flex flex-col items-center justify-center gap-1.5 text-xs font-extrabold text-[#172B50] cursor-pointer"
              >
                <FileText className="w-4.5 h-4.5 text-purple-600" />
                <span>Complete Session</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
