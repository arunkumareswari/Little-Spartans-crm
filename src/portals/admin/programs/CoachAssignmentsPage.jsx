import React, { useMemo, useState } from 'react';
import { UserCheck, MapPin, ShieldCheck, Users, CheckCircle2, AlertCircle, Search, Lock } from 'lucide-react';
import { useCoachAssignmentsApi } from '../../../features/scheduling/useCoachAssignmentsApi';

const istStamp = (iso) =>
  new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

export default function CoachAssignmentsPage() {
  const { rows, coaches, workload, windowDays, loading, loadError } = useCoachAssignmentsApi();

  const [locationFilter, setLocationFilter] = useState('All');
  const [programFilter, setProgramFilter] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');

  const locations = useMemo(() => [...new Set(rows.map((b) => b.center))].sort(), [rows]);
  const programs = useMemo(() => [...new Set(rows.map((b) => b.program))].sort(), [rows]);

  const filteredBatches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rows.filter((b) => {
      const matchesLoc = locationFilter === 'All' || b.center === locationFilter;
      const matchesProg = programFilter === 'All' || b.program === programFilter;
      const matchesSearch = !q || b.name.toLowerCase().includes(q) || b.program.toLowerCase().includes(q) || b.assigned.some((c) => c.name.toLowerCase().includes(q));
      return matchesLoc && matchesProg && matchesSearch;
    });
  }, [rows, locationFilter, programFilter, searchTerm]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-[#172B5012] shadow-card">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F4510B]">
          <UserCheck className="w-3.5 h-3.5" /> Coach Assignments
        </div>
        <h2 className="text-xl font-extrabold text-[#172B50] tracking-tight mt-0.5">Who is coaching which sessions</h2>
        <p className="text-xs text-[#172B50] opacity-70 mt-0.5">
          Coverage of the next {windowDays} days, per batch and per coach.
        </p>
        <div className="mt-3 flex items-start gap-2 p-3 rounded-xl bg-[#FFF4E8] border border-[#F4510B25] text-xs text-[#172B50]">
          <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#F4510B]" />
          <span>
            This view is read only. Coaches are assigned to sessions by the Super Coach, who can also see who is free or on leave. A coach who is
            already teaching at the same time cannot be picked twice.
          </span>
        </div>
      </div>

      {loadError && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Could not load the assignments. {loadError.message}</span>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#172B50] opacity-40 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search batch or coach..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#172B501A] bg-[#FFF4E8]/40 text-[#172B50]"
          />
        </div>
        <select
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]"
        >
          <option value="All">All Locations</option>
          {locations.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          value={programFilter}
          onChange={(e) => setProgramFilter(e.target.value)}
          className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50]"
        >
          <option value="All">All Sports Programs</option>
          {programs.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>

      {/* Batch coverage */}
      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-card overflow-hidden">
        <div className="px-5 py-3.5 bg-[#FFF4E8] border-b border-[#172B5012] flex items-center justify-between">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#172B50]">Batch Coverage ({filteredBatches.length})</h3>
          <span className="text-[11px] font-semibold text-[#172B50] opacity-70">Sessions with at least one coach</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-[#172B50] opacity-65">Loading…</div>
        ) : filteredBatches.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#172B50] opacity-65">No training batches match. Create batches under Training Batches first.</div>
        ) : (
          <div className="divide-y divide-[#172B5010]">
            {filteredBatches.map((batch) => {
              const complete = batch.upcoming > 0 && batch.covered === batch.upcoming;
              const none = batch.covered === 0;
              return (
                <div key={batch.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FFF4E8]/30 transition-colors">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-[#FFF4E8] text-[#F4510B]">
                        <MapPin className="w-2.5 h-2.5" /> {batch.center}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-[#172B500D] text-[#172B50]">{batch.program}</span>
                    </div>
                    <h4 className="text-sm font-extrabold text-[#172B50]">{batch.name}</h4>
                    <p className="text-[11px] text-[#172B50] opacity-70">
                      {batch.days} • {batch.startTime} - {batch.endTime} • {batch.enrolled}/{batch.capacity} athletes enrolled
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="bg-[#FFF4E8]/80 px-3.5 py-2 rounded-xl border border-[#172B5012] min-w-[240px]">
                      <p className="text-[10px] font-bold uppercase text-[#172B50] opacity-60">Coaches (next {windowDays} days)</p>
                      {batch.assigned.length === 0 ? (
                        <p className="text-xs font-extrabold text-[#172B50]">Unassigned</p>
                      ) : (
                        <p className="text-xs font-extrabold text-[#172B50]">
                          {batch.assigned.map((c) => `${c.name} (${c.sessions})`).join(', ')}
                        </p>
                      )}
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${
                        complete
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : none
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {batch.covered} of {batch.upcoming} sessions covered
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Coach workload */}
      <div className="space-y-3">
        <h3 className="text-sm font-extrabold text-[#172B50] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#F4510B]" />
          Coach Workload
        </h3>

        {coaches.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-[#172B5026] p-8 text-center">
            <Users className="w-9 h-9 text-[#F4510B] opacity-60 mx-auto mb-2" />
            <p className="text-xs font-bold text-[#172B50]">No active coaches yet</p>
            <p className="text-xs text-[#172B50] opacity-65 mt-1">Add coaches under People Management so a Super Coach can assign them to sessions.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {coaches.map((coach) => {
              const load = workload.get(coach.uuid);
              const busy = Boolean(load && load.sessions > 0);
              return (
                <div key={coach.uuid} className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-card space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-extrabold text-[#172B50]">{coach.name}</h4>
                      <p className="text-[11px] font-semibold text-[#F4510B]">{coach.specialization || 'Academy Coach'}</p>
                      <p className="text-[11px] text-[#172B50] opacity-65 mt-0.5">{coach.id}</p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                        busy ? 'bg-sky-50 text-sky-700 border border-sky-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      {busy ? `${load.sessions} sessions` : 'Available'}
                    </span>
                  </div>

                  <div className="bg-[#FFF4E8]/60 p-3 rounded-xl border border-[#172B500D] space-y-1.5">
                    <p className="text-[10px] font-bold uppercase text-[#172B50] opacity-60">Assigned Batches ({busy ? load.batches.length : 0})</p>
                    {!busy ? (
                      <p className="text-[11px] text-[#172B50] opacity-60">No sessions assigned in the next {windowDays} days.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {load.batches.map((b) => (
                          <span key={b.id} className="px-2 py-0.5 rounded-md bg-white text-[10px] font-bold text-[#172B50] border border-[#172B5012]">
                            {b.name} ({b.center})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {busy && (
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold uppercase text-[#172B50] opacity-60">Next sessions</p>
                      {load.next.map((s) => (
                        <div key={s.sessionId} className="flex items-center justify-between text-[11px] text-[#172B50] bg-slate-50 px-2.5 py-1.5 rounded-lg">
                          <span className="font-semibold truncate">
                            {s.batchName} ({s.center})
                          </span>
                          <span className="text-[10px] font-bold text-[#F4510B] shrink-0 ml-2">{istStamp(s.startAt)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
