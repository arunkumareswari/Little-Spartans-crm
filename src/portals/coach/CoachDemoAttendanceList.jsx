import React, { useMemo, useState } from 'react';
import { Calendar, MapPin, Search } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';

export default function CoachDemoAttendanceList({ coachProfile }) {
  const { data, addToast } = useCrm();
  const [searchTerm, setSearchTerm] = useState('');
  const [demoStatuses, setDemoStatuses] = useState(() => {
    try {
      const raw = localStorage.getItem('ls_demo_attendance_statuses');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const demos = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return (data.demos || []).filter((d) => {
      if (coachProfile?.center && d.location && d.location.toLowerCase() !== coachProfile.center.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        (d.childName || '').toLowerCase().includes(q) ||
        (d.program || '').toLowerCase().includes(q) ||
        (d.location || '').toLowerCase().includes(q)
      );
    });
  }, [data.demos, coachProfile, searchTerm]);

  const handleMarkDemo = (demo, status) => {
    const next = { ...demoStatuses, [demo.id]: status };
    setDemoStatuses(next);
    try {
      localStorage.setItem('ls_demo_attendance_statuses', JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    addToast(`Demo attendance for ${demo.childName} marked ${status}.`, 'success');
  };

  return (
    <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs overflow-hidden">
      <div className="p-3.5 border-b border-[#172B5012] flex items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#172B50]/45 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search demo students..."
            className="w-full pl-9 pr-3 py-1.5 text-xs font-semibold text-[#172B50] outline-none"
          />
        </div>
        <span className="text-[11px] font-bold text-[#172B50]/60 shrink-0">
          {demos.length} Scheduled Demos
        </span>
      </div>

      {demos.length === 0 ? (
        <div className="p-10 text-center text-xs text-[#172B50]/60">
          No scheduled demo bookings found for your location.
        </div>
      ) : (
        <div className="divide-y divide-[#172B500C]">
          {demos.map((demo) => {
            const current = demoStatuses[demo.id] || (demo.status === 'Demo Attended' ? 'Present' : null);
            return (
              <div
                key={demo.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FFF9F2] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-[#FFF4E8] text-[#F4510B] font-black text-sm flex items-center justify-center shrink-0">
                    {(demo.childName || 'D').charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-[#172B50] truncate">{demo.childName}</p>
                    <p className="text-xs text-[#172B50]/70 truncate">
                      {demo.location} • {demo.program}
                    </p>
                    <p className="text-[11px] text-[#172B50]/55 flex items-center gap-2 mt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-[#F4510B]" />
                        {demo.demoDate || demo.date || '—'} {demo.demoTime || ''}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => handleMarkDemo(demo, 'Absent')}
                    className={`w-9 h-9 rounded-full border text-xs font-black transition-all cursor-pointer ${
                      current === 'Absent'
                        ? 'bg-rose-600 border-rose-600 text-white shadow-xs'
                        : 'bg-white border-[#172B5020] text-[#172B50] hover:border-rose-400 hover:text-rose-600'
                    }`}
                    title="Mark Absent"
                  >
                    A
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMarkDemo(demo, 'Present')}
                    className={`w-9 h-9 rounded-full border text-xs font-black transition-all cursor-pointer ${
                      current === 'Present'
                        ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                        : 'bg-white border-[#172B5020] text-[#172B50] hover:border-emerald-400 hover:text-emerald-600'
                    }`}
                    title="Mark Present"
                  >
                    P
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
