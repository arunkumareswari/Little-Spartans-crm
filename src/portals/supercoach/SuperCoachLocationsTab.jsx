import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, GraduationCap, Layers, MapPin, Phone, UserCheck, Users } from 'lucide-react';
import { getAssignmentSummary } from '../../services/assignments';
import { listAllBatches } from '../../services/batches';
import { listAllCenters } from '../../services/masterData';
import { toUiCenter } from '../../features/scheduling/masterDataAdapter';
import { addDaysIso } from '../../features/scheduling/sessionAdapter';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';

const WINDOW_DAYS = 28;

export default function SuperCoachLocationsTab({ setActiveTab }) {
  const from = todayLocalIso();
  const to = addDaysIso(from, WINDOW_DAYS);
  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters });
  const batchesQuery = useQuery({ queryKey: ['batches', 'all'], queryFn: listAllBatches });
  const summaryQuery = useQuery({ queryKey: ['assignments', 'summary', from, to], queryFn: () => getAssignmentSummary(from, to) });

  const batches = useMemo(() => batchesQuery.data || [], [batchesQuery.data]);
  const locations = useMemo(() => {
    const summary = summaryQuery.data || { batches: [], coaches: [] };
    return (centersQuery.data || [])
      .filter((c) => c.status === 'ACTIVE')
      .map((c) => {
        const center = toUiCenter(c, batches);
        const mine = batches.filter((b) => b.centerId === c.id && b.status !== 'CLOSED');
        return {
          ...center,
          athletes: mine.reduce((n, b) => n + (b.enrolled || 0), 0),
          coaches: summary.coaches.filter((k) => k.batches.some((b) => b.center === c.name)).length,
          sessions: summary.batches.filter((b) => b.center === c.name).reduce((n, b) => n + b.sessions, 0),
        };
      });
  }, [centersQuery.data, batches, summaryQuery.data]);

  const totals = useMemo(
    () => ({
      centers: locations.length,
      batches: locations.reduce((n, l) => n + l.batchCount, 0),
      coaches: summaryQuery.data ? summaryQuery.data.coaches.length : 0,
      athletes: locations.reduce((n, l) => n + l.athletes, 0),
    }),
    [locations, summaryQuery.data],
  );
  const loadError = centersQuery.error || batchesQuery.error || summaryQuery.error;

  const kpi = (bg, border, iconBg, Icon, label, value) => (
    <div className={`${bg} border ${border} rounded-2xl px-3.5 sm:px-4 py-2.5 flex items-center gap-3 shadow-2xs`}>
      <div className={`w-8 h-8 rounded-xl ${iconBg} flex items-center justify-center shrink-0`}>
        <Icon className="w-4 h-4" />
      </div>
      <div>
        <div className="text-[11px] font-bold text-[#172B50]/70 whitespace-nowrap">{label}</div>
        <div className="text-xl sm:text-2xl font-black text-[#172B50] leading-none tracking-tight mt-0.5">{value}</div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="pb-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172B50] tracking-tight">Multi-Location Operations Hub</h1>
        <p className="text-xs sm:text-sm text-[#172B50] opacity-75 mt-0.5">
          Centre overview: venue, open batches, coaches on duty and athletes across every active academy location
        </p>
      </div>

      {loadError && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Could not load the locations. {loadError.message}</span>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        {kpi('bg-[#FFF4E8]', 'border-[#F4510B25]', 'bg-[#F4510B18] text-[#F4510B]', MapPin, 'Active Centers', totals.centers)}
        {kpi('bg-[#F0FDF4]', 'border-[#16A34A20]', 'bg-[#16A34A18] text-[#16A34A]', Layers, 'Open Batches', totals.batches)}
        {kpi('bg-[#F0F7FF]', 'border-[#0284C720]', 'bg-[#0284C718] text-[#0284C7]', Users, 'Coaches on Duty', totals.coaches)}
        {kpi('bg-[#FFF9F5]', 'border-[#F4510B20]', 'bg-[#F4510B15] text-[#F4510B]', GraduationCap, 'Enrolled Athletes', totals.athletes)}
      </div>

      {centersQuery.isLoading ? (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-10 text-center text-xs text-[#172B50] opacity-65">Loading…</div>
      ) : locations.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-[#172B5026] p-10 text-center text-xs font-bold text-[#172B50]">No active centers yet.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {locations.map((loc) => (
            <div key={loc.id} className="bg-white rounded-3xl p-6 border border-[#172B5014] shadow-card">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-[#F4510B]">
                    <MapPin className="w-4 h-4" />
                    <span className="text-[10px] font-extrabold uppercase tracking-wider">Academy Location</span>
                  </div>
                  <h3 className="text-xl font-black text-[#172B50] mt-1">{loc.name}</h3>
                  <p className="text-xs text-[#172B50] opacity-60 mt-0.5">{loc.address}</p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">Operational</span>
              </div>

              <div className="mt-4 pt-3 border-t border-[#172B5010] space-y-1.5 text-[11px] text-[#172B50]">
                <p><span className="font-bold opacity-60 uppercase tracking-wider text-[10px]">Venue: </span><span className="font-semibold">{loc.venueLabel}{loc.spaceDetails ? ` • ${loc.spaceDetails}` : ''}</span></p>
                {(loc.managerName || loc.managerPhone) && (
                  <p className="flex items-center gap-1">
                    <Phone className="w-3 h-3 text-[#F4510B]" />
                    <span className="font-semibold">{[loc.managerName, loc.managerPhone].filter(Boolean).join(' • ')}</span>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-[#172B5010]">
                {[
                  ['Coaches', loc.coaches],
                  ['Athletes', loc.athletes],
                  ['Open Batches', loc.batchCount],
                  [`Sessions (${WINDOW_DAYS}d)`, loc.sessions],
                ].map(([label, value]) => (
                  <div key={label} className="p-2.5 rounded-xl bg-[#FFF4E8]/60 text-center">
                    <span className="text-[10px] font-bold text-[#172B50] opacity-70 block">{label}</span>
                    <strong className="text-lg font-black text-[#172B50]">{value}</strong>
                  </div>
                ))}
              </div>

              <div className="mt-4 pt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => setActiveTab('schedules')}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-[#172B50] text-white hover:bg-[#F4510B] transition-colors cursor-pointer inline-flex items-center gap-1.5"
                >
                  <UserCheck className="w-3.5 h-3.5" /> View Timetable →
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
