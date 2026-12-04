import React, { useMemo, useState } from 'react';
import {
  Trophy,
  Plus,
  MapPin,
  Edit3,
  Power,
  Clock,
  Users,
  Search,
  CheckCircle2,
  Building2,
  Sparkles,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import Modal from '../../../components/common/Modal';
import { useMasterDataApi } from '../../../features/scheduling/useMasterDataApi';
import {
  FAMILY_OPTIONS,
  VENUE_OPTIONS,
  centerFormFrom,
  emptyCenterForm,
  emptyProgramForm,
  programFormFrom,
} from '../../../features/scheduling/masterDataAdapter';

// Ages in years; the family decides how the program is grouped. Quick-add fills the form, nothing is saved until Create.
const PROGRAM_PRESETS = [
  { name: 'Little Graspers', family: 'GYMNASTICS', minAge: '2', maxAge: '3.5' },
  { name: 'Movers', family: 'MULTI_SPORTS', minAge: '3.5', maxAge: '5' },
  { name: 'Teamers', family: 'MULTI_SPORTS', minAge: '6', maxAge: '8' },
  { name: 'Gamers', family: 'MULTI_SPORTS', minAge: '8', maxAge: '12' },
  { name: 'Professional Gymnastics', family: 'GYMNASTICS', minAge: '6', maxAge: '16' },
  { name: 'Multi-sports Program', family: 'MULTI_SPORTS', minAge: '5', maxAge: '12' },
];

const field = 'w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] focus:outline-none focus:border-[#F4510B]';

export default function SportsProgramsPage({ onNavigateModule }) {
  const { programs, centers, totals, loading, loadError, saveProgram, setProgramActive, saveCenter, setCenterActive } = useMasterDataApi();

  const activeCenters = centers.filter((c) => c.status === 'Active');

  const [locationFilter, setLocationFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [busy, setBusy] = useState(false);

  // Program modal
  const [isProgramModalOpen, setIsProgramModalOpen] = useState(false);
  const [editingProgram, setEditingProgram] = useState(null);
  const [programForm, setProgramForm] = useState(emptyProgramForm());

  // Centre manager modal
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState(null);
  const [locationForm, setLocationForm] = useState(emptyCenterForm());
  const [closing, setClosing] = useState(null);
  const [closeReason, setCloseReason] = useState('');

  const filteredPrograms = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return programs.filter(
      (p) =>
        (statusFilter === 'All' || p.status === statusFilter) &&
        (locationFilter === 'All' || p.centers.includes(locationFilter)) &&
        (!q || p.name.toLowerCase().includes(q) || p.ageGroup.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)),
    );
  }, [programs, locationFilter, statusFilter, searchTerm]);

  const existingNames = new Set(programs.map((p) => p.name.toLowerCase()));
  const activeProgramsCount = programs.filter((p) => p.status === 'Active').length;

  const openAddProgramModal = (preset = null) => {
    setEditingProgram(null);
    setProgramForm({ ...emptyProgramForm(), ...(preset || {}) });
    setIsProgramModalOpen(true);
  };
  const openEditProgramModal = (program) => {
    setEditingProgram(program);
    setProgramForm(programFormFrom(program));
    setIsProgramModalOpen(true);
  };

  const handleSaveProgram = async (e) => {
    e.preventDefault();
    setBusy(true);
    const ok = await saveProgram(programForm, editingProgram);
    setBusy(false);
    if (ok) setIsProgramModalOpen(false);
  };

  const openLocationEditor = (loc = null) => {
    setEditingLocation(loc);
    setLocationForm(loc ? centerFormFrom(loc) : emptyCenterForm());
  };
  const handleSaveLocation = async (e) => {
    e.preventDefault();
    setBusy(true);
    const ok = await saveCenter(locationForm, editingLocation);
    setBusy(false);
    if (ok) openLocationEditor(null);
  };
  const confirmToggle = async () => {
    if (!closing || !closeReason.trim()) return;
    setBusy(true);
    const ok = await setCenterActive(closing, closing.status === 'Inactive', closeReason.trim());
    setBusy(false);
    if (ok) {
      setClosing(null);
      setCloseReason('');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-[#172B5012] shadow-card">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F4510B]">
            <Trophy className="w-3.5 h-3.5" /> Module 1 • Curriculum & Academy Centres
          </div>
          <h2 className="text-xl font-extrabold text-[#172B50] tracking-tight mt-0.5">Sports Programs & Academy Locations</h2>
          <p className="text-xs text-[#172B50] opacity-70 mt-0.5">
            Create sports programs, define age groups, and manage the academy centres where batches run.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              openLocationEditor(null);
              setIsLocationModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FFF4E8] text-[#172B50] border border-[#172B501F] text-xs font-extrabold hover:border-[#F4510B] hover:text-[#F4510B] transition-all cursor-pointer"
          >
            <Building2 className="w-4 h-4 text-[#F4510B]" />
            Manage Locations ({activeCenters.length} Active)
          </button>
          <button
            type="button"
            onClick={() => openAddProgramModal(null)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F4510B] text-white text-xs font-extrabold shadow-sm hover:bg-[#d84306] transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Sports Program
          </button>
        </div>
      </div>

      {loadError && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Could not load programs and locations. {loadError.message}</span>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#172B50] opacity-60">Active Locations</p>
          <p className="text-2xl font-extrabold text-[#172B50] mt-1">{activeCenters.length}</p>
          <p className="text-[11px] text-[#172B50] opacity-65 mt-0.5">{centers.length} total configured</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#172B50] opacity-60">Sports Programs</p>
          <p className="text-2xl font-extrabold text-[#F4510B] mt-1">{activeProgramsCount}</p>
          <p className="text-[11px] text-[#172B50] opacity-65 mt-0.5">{programs.length} total in catalog</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#172B50] opacity-60">Training Batches</p>
          <p className="text-2xl font-extrabold text-[#172B50] mt-1">{totals.batches}</p>
          <p className="text-[11px] text-[#172B50] opacity-65 mt-0.5">Open and linked to programs</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#172B50] opacity-60">Enrolled Athletes</p>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">{totals.kids}</p>
          <p className="text-[11px] text-[#172B50] opacity-65 mt-0.5">Holding a seat in a batch</p>
        </div>
      </div>

      {/* Filters & Quick Templates */}
      <div className="bg-white p-4 rounded-2xl border border-[#172B5012] shadow-card space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#172B50] opacity-40 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search programs by name, age group, or description..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#172B501A] bg-[#FFF4E8]/40 text-[#172B50] focus:outline-none focus:border-[#F4510B]"
            />
          </div>

          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#F4510B]" />
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="px-3 py-2 text-xs font-bold rounded-xl border border-[#172B501A] bg-[#FFF4E8] text-[#172B50] focus:outline-none focus:border-[#F4510B]"
            >
              <option value="All">All Locations</option>
              {activeCenters.map((loc) => (
                <option key={loc.id} value={loc.name}>
                  {loc.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 bg-[#FFF4E8] p-1 rounded-xl border border-[#172B5014]">
            {['All', 'Active', 'Inactive'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  statusFilter === st ? 'bg-[#172B50] text-white' : 'text-[#172B50] opacity-75 hover:opacity-100'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-2 border-t border-[#172B5010] flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#172B50] opacity-70 mr-1">
            <Sparkles className="w-3.5 h-3.5 text-[#F4510B]" /> Quick-add catalog templates:
          </span>
          {PROGRAM_PRESETS.filter((preset) => !existingNames.has(preset.name.toLowerCase())).map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => openAddProgramModal(preset)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FFF4E8] text-[#172B50] border border-[#F4510B30] hover:bg-[#F4510B] hover:text-white transition-colors cursor-pointer"
            >
              + {preset.name}
            </button>
          ))}
          {PROGRAM_PRESETS.every((preset) => existingNames.has(preset.name.toLowerCase())) && (
            <span className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> All catalog templates added
            </span>
          )}
        </div>
      </div>

      {/* Programs Grid */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-10 text-center text-xs text-[#172B50] opacity-65">Loading…</div>
      ) : filteredPrograms.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-[#172B5026] p-10 text-center">
          <Trophy className="w-10 h-10 text-[#F4510B] opacity-60 mx-auto mb-2" />
          <h3 className="text-sm font-extrabold text-[#172B50]">No Sports Programs Match This Filter</h3>
          <p className="text-xs text-[#172B50] opacity-65 mt-1">
            Click &ldquo;Add Sports Program&rdquo; or choose a quick-add template above to configure your academy syllabus.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredPrograms.map((prog) => (
            <div
              key={prog.id}
              className={`bg-white rounded-2xl border p-5 shadow-card flex flex-col justify-between transition-all ${
                prog.status === 'Inactive' ? 'border-[#172B5015] opacity-70' : 'border-[#172B5014] hover:border-[#F4510B66]'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-[#FFF4E8] border border-[#F4510B25] flex items-center justify-center shrink-0">
                      <Trophy className="w-5 h-5 text-[#F4510B]" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#172B50] leading-snug">{prog.name}</h3>
                      <p className="text-[11px] font-semibold text-[#F4510B]">{prog.ageGroup}</p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                      prog.status === 'Active' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    {prog.status}
                  </span>
                </div>

                {prog.description && <p className="text-xs text-[#172B50] opacity-75 line-clamp-2">{prog.description}</p>}

                <div className="grid grid-cols-2 gap-2 text-[11px] bg-[#FFF4E8]/60 p-3 rounded-xl border border-[#172B500D]">
                  <div className="flex items-center gap-1.5 text-[#172B50]">
                    <Clock className="w-3.5 h-3.5 text-[#F4510B]" />
                    <span className="font-semibold">{prog.sessionsTotal} sessions • {prog.termWeeks} wks</span>
                  </div>
                  <div className="text-right font-semibold text-[#172B50]">{prog.familyLabel}</div>
                  <div className="flex items-center gap-1.5 text-[#172B50] col-span-2">
                    <Users className="w-3.5 h-3.5 text-[#172B50] opacity-70" />
                    <span>
                      <strong>{prog.batchCount}</strong> batches • <strong>{prog.kidCount}</strong> kids
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {prog.centers.length === 0 ? (
                    <span className="text-[10px] font-semibold text-[#172B50] opacity-60">Not running at any centre yet</span>
                  ) : (
                    prog.centers.map((loc) => (
                      <span key={loc} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-[#172B500B] text-[#172B50]">
                        <MapPin className="w-2.5 h-2.5 text-[#F4510B]" /> {loc}
                      </span>
                    ))
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-[#172B5010] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditProgramModal(prog)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-[#172B50] bg-[#FFF4E8] hover:bg-[#172B50] hover:text-white transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setProgramActive(prog, prog.status === 'Inactive')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      prog.status === 'Active' ? 'text-amber-700 bg-amber-50 hover:bg-amber-100' : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                    }`}
                  >
                    <Power className="w-3 h-3" /> {prog.status === 'Active' ? 'Deactivate' : 'Activate'}
                  </button>
                </div>

                {onNavigateModule && (
                  <button
                    type="button"
                    onClick={() => onNavigateModule('batches')}
                    className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#F4510B] hover:underline cursor-pointer"
                  >
                    Batches <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Sports Program Modal */}
      <Modal
        isOpen={isProgramModalOpen}
        onClose={() => setIsProgramModalOpen(false)}
        title={editingProgram ? `Edit Program: ${editingProgram.name}` : 'Create Sports Program'}
        subtitle="Name, sport family, age range and the term this program runs for."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveProgram} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-[#172B50] mb-1">Program Name *</label>
              <input
                type="text"
                required
                minLength={2}
                value={programForm.name}
                onChange={(e) => setProgramForm({ ...programForm, name: e.target.value })}
                placeholder="e.g., Little Strikers, Professional Gymnastics"
                className={field}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Sport Family *</label>
              <select value={programForm.family} onChange={(e) => setProgramForm({ ...programForm, family: e.target.value })} className={field}>
                {FAMILY_OPTIONS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#172B50] mb-1">Program Description</label>
            <textarea
              rows={2}
              value={programForm.description}
              onChange={(e) => setProgramForm({ ...programForm, description: e.target.value })}
              placeholder="Core training focus, skill milestones, and coaching structure..."
              className={field}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Min Age (Yrs) *</label>
              <input type="number" required min="0" max="20" step="0.5" value={programForm.minAge} onChange={(e) => setProgramForm({ ...programForm, minAge: e.target.value })} className={field} />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Max Age (Yrs) *</label>
              <input type="number" required min="0" max="20" step="0.5" value={programForm.maxAge} onChange={(e) => setProgramForm({ ...programForm, maxAge: e.target.value })} className={field} />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Sessions per Term</label>
              <input type="number" min="1" max="200" value={programForm.sessionsTotal} onChange={(e) => setProgramForm({ ...programForm, sessionsTotal: e.target.value })} className={field} />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Term (Weeks)</label>
              <input type="number" min="1" max="104" value={programForm.termWeeks} onChange={(e) => setProgramForm({ ...programForm, termWeeks: e.target.value })} className={field} />
            </div>
          </div>

          <div className="sm:w-1/2">
            <label className="block text-xs font-bold text-[#172B50] mb-1">Program Status</label>
            <select value={programForm.status} onChange={(e) => setProgramForm({ ...programForm, status: e.target.value })} className={field}>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          <p className="text-[11px] text-[#172B50]/65">
            Session length and timings are set per batch under Training Batches. Fees are managed with payments, and the centres a program runs at follow its batches.
          </p>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button type="button" onClick={() => setIsProgramModalOpen(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50"
            >
              {editingProgram ? 'Save Changes' : 'Create Program'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Academy Locations Manager Modal */}
      <Modal
        isOpen={isLocationModalOpen}
        onClose={() => setIsLocationModalOpen(false)}
        title="Manage Academy Locations"
        subtitle="Add new centres, edit their details, or close and reopen a centre."
        maxWidth="max-w-3xl"
      >
        <div className="space-y-5">
          <form onSubmit={handleSaveLocation} className="bg-[#FFF4E8] p-4 rounded-2xl border border-[#172B5015] space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold text-[#172B50] uppercase tracking-wider">
                {editingLocation ? `Editing: ${editingLocation.name}` : 'Add New Academy Location'}
              </h4>
              {editingLocation && (
                <button type="button" onClick={() => openLocationEditor(null)} className="text-[11px] font-bold text-[#F4510B] hover:underline cursor-pointer">
                  + Switch to Add New
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#172B50] mb-1">Location Name *</label>
                <input type="text" required minLength={2} value={locationForm.name} onChange={(e) => setLocationForm({ ...locationForm, name: e.target.value })} placeholder="e.g., KK Nagar" className={`${field} bg-white`} />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#172B50] mb-1">Venue Type</label>
                <select value={locationForm.venueType} onChange={(e) => setLocationForm({ ...locationForm, venueType: e.target.value })} className={`${field} bg-white`}>
                  {VENUE_OPTIONS.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#172B50] mb-1">Space Details</label>
                <input type="text" value={locationForm.spaceDetails} onChange={(e) => setLocationForm({ ...locationForm, spaceDetails: e.target.value })} placeholder="Main Arena, Mat Zone" className={`${field} bg-white`} />
              </div>
            </div>
            <input type="text" required minLength={5} value={locationForm.address} onChange={(e) => setLocationForm({ ...locationForm, address: e.target.value })} placeholder="Centre street address / landmark... *" className={`${field} bg-white`} />
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <input type="text" value={locationForm.managerName} onChange={(e) => setLocationForm({ ...locationForm, managerName: e.target.value })} placeholder="Venue manager name" className={`${field} bg-white flex-1`} />
              <input type="text" value={locationForm.managerPhone} onChange={(e) => setLocationForm({ ...locationForm, managerPhone: e.target.value })} placeholder="Venue manager phone" className={`${field} bg-white flex-1`} />
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer shrink-0 disabled:opacity-50">
                {editingLocation ? 'Update Location' : 'Add Location'}
              </button>
            </div>
          </form>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {centers.map((loc) => {
              const isInactive = loc.status === 'Inactive';
              return (
                <div
                  key={loc.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border ${
                    isInactive ? 'bg-slate-50 border-slate-200 opacity-70' : 'bg-white border-[#172B5015]'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold text-[#172B50]">{loc.name}</span>
                      <span className="text-[10px] font-semibold text-[#172B50] opacity-60">({loc.venueLabel})</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${isInactive ? 'bg-slate-200 text-slate-700' : 'bg-emerald-50 text-emerald-700'}`}>{loc.status}</span>
                    </div>
                    <p className="text-[11px] text-[#172B50] opacity-65 mt-0.5">
                      {loc.address} • {loc.batchCount} open batches
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => openLocationEditor(loc)} className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#FFF4E8] text-[#172B50] hover:bg-[#172B50] hover:text-white cursor-pointer">
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setClosing(loc);
                        setCloseReason('');
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                        isInactive ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                      }`}
                    >
                      {isInactive ? 'Activate' : 'Deactivate'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Modal>

      {/* Reason for closing / reopening a centre */}
      <Modal
        isOpen={Boolean(closing)}
        onClose={() => setClosing(null)}
        title={closing?.status === 'Inactive' ? 'Reopen Location' : 'Deactivate Location'}
        subtitle={closing?.name || ''}
      >
        <div className="space-y-4">
          <textarea
            rows={3}
            value={closeReason}
            onChange={(e) => setCloseReason(e.target.value)}
            placeholder="Reason (required, recorded in the audit trail)..."
            className={field}
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setClosing(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !closeReason.trim()}
              onClick={confirmToggle}
              className="px-4 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer disabled:opacity-50"
            >
              Confirm
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
