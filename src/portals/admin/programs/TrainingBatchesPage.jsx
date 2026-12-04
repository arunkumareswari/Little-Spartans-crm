import React, { useMemo, useState } from 'react';
import {
  Users,
  Plus,
  MapPin,
  Edit3,
  Power,
  Search,
  CheckCircle2,
  ArrowRight,
  Layers,
  Armchair,
  ChevronDown,
  Clock,
} from 'lucide-react';
import { useCrm } from '../../../context/CrmContext';
import Modal from '../../../components/common/Modal';
import { useBatchesApi } from '../../../features/scheduling/useBatchesApi';
import { DAY_OPTIONS, ageInYears, formFromBatch, formatIsoDate, todayLocalIso } from '../../../features/scheduling/batchAdapter';

const INPUT = 'w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]';

export default function TrainingBatchesPage({ onNavigateModule }) {
  const { addToast } = useCrm();
  const api = useBatchesApi();
  const { batches, centers, programs } = api;

  const [programFilter, setProgramFilter] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [busy, setBusy] = useState(false);

  // Batch Create/Edit Modal
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState(null);
  const [batchForm, setBatchForm] = useState(null);

  // Close batch dialog
  const [closing, setClosing] = useState(null); // { batch, reason }

  // Roster Modal (read only: kids are enrolled from the Students page or when a demo converts)
  const [managingBatch, setManagingBatch] = useState(null);
  const [roster, setRoster] = useState(null);

  const filteredBatches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return batches.filter((b) => {
      const matchesProgram = programFilter === 'All' || b.program === programFilter;
      const matchesSearch = !q || b.name.toLowerCase().includes(q) || b.program.toLowerCase().includes(q) || b.center.toLowerCase().includes(q);
      return matchesProgram && matchesSearch;
    });
  }, [batches, programFilter, searchTerm]);

  const openCreateModal = () => {
    const program = programs.find((p) => p.name === programFilter) || programs[0];
    setEditingBatch(null);
    setBatchForm({
      centerId: centers[0]?.id || '',
      programId: program?.id || '',
      name: '',
      capacity: '20',
      daysOfWeek: [2, 4],
      startTime: '16:30',
      endTime: '17:30',
      validFrom: todayLocalIso(),
      validTo: '',
      reason: '',
    });
    setIsBatchModalOpen(true);
  };

  const openEditModal = (batch) => {
    setEditingBatch(batch);
    setBatchForm(formFromBatch(batch));
    setIsBatchModalOpen(true);
  };

  const toggleDay = (day) =>
    setBatchForm((prev) => ({
      ...prev,
      daysOfWeek: prev.daysOfWeek.includes(day) ? prev.daysOfWeek.filter((d) => d !== day) : [...prev.daysOfWeek, day],
    }));

  const handleSaveBatch = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (batchForm.daysOfWeek.length === 0) {
      addToast('Pick at least one training day.', 'error');
      return;
    }
    if (editingBatch && batchForm.reason.trim().length < 3) {
      addToast('Please give a reason for the change (at least 3 characters).', 'error');
      return;
    }
    setBusy(true);
    const ok = editingBatch ? await api.saveBatch(editingBatch, batchForm) : await api.addBatch(batchForm);
    setBusy(false);
    if (ok) setIsBatchModalOpen(false);
  };

  const handleConfirmClose = async () => {
    const reason = closing.reason.trim();
    if (reason.length < 3) {
      addToast('Please give a reason (at least 3 characters).', 'error');
      return;
    }
    if (busy) return;
    setBusy(true);
    const ok = await api.endBatch(closing.batch, reason);
    setBusy(false);
    if (ok) setClosing(null);
  };

  const openRoster = async (batch) => {
    setManagingBatch(batch);
    setRoster(null);
    const items = await api.loadRoster(batch);
    setRoster(items || []);
  };

  const totalSlots = batches.reduce((sum, b) => sum + b.capacity, 0);
  const activeBatchesCount = batches.filter((b) => b.status === 'Active').length;
  const locationsCount = centers.length;
  const batchesCount = batches.length;
  const enrolledStudentsCount = batches.reduce((sum, b) => sum + b.enrolled, 0);
  const availableSlotsCount = batches.reduce((sum, b) => sum + Math.max(0, b.capacity - b.enrolled), 0);

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* 1. Four Horizontally Aligned Dynamic KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {/* Card 1 – Total Locations */}
        <div className="bg-white rounded-2xl border border-[#172B5014] p-4 sm:p-5 shadow-xs flex items-center gap-3.5 transition-all hover:border-[#F4510B]/30">
          <div className="w-12 h-12 rounded-full bg-[#FFF0E6] flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5 text-[#F4510B]" />
          </div>
          <div>
            <span className="text-[11px] sm:text-xs font-bold text-[#172B50]/65 block">
              Total Locations
            </span>
            <span className="text-2xl sm:text-3xl font-black text-[#172B50] leading-tight block mt-0.5">
              {locationsCount}
            </span>
          </div>
        </div>

        {/* Card 2 – Total Batches */}
        <div className="bg-white rounded-2xl border border-[#172B5014] p-4 sm:p-5 shadow-xs flex items-center justify-between gap-3 transition-all hover:border-[#F4510B]/30">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-full bg-[#FFF0E6] flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5 text-[#F4510B]" />
            </div>
            <div>
              <span className="text-[11px] sm:text-xs font-bold text-[#172B50]/65 block">
                Total Batches
              </span>
              <span className="text-2xl sm:text-3xl font-black text-[#172B50] leading-tight block mt-0.5">
                {batchesCount}
              </span>
            </div>
          </div>
          <span className={`inline-flex items-center gap-0.5 px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ${
            batchesCount > 0 ? 'bg-[#E8F8EE] text-[#16A34A]' : 'bg-[#172B500C] text-[#172B50]/60'
          }`}>
            {batchesCount > 0 ? `${activeBatchesCount} Active` : '0 Active'}
          </span>
        </div>

        {/* Card 3 – Enrolled Students */}
        <div className="bg-white rounded-2xl border border-[#172B5014] p-4 sm:p-5 shadow-xs flex items-center justify-between gap-3 transition-all hover:border-emerald-300">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-full bg-[#E8F8EE] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 text-[#16A34A]" />
            </div>
            <div>
              <span className="text-[11px] sm:text-xs font-bold text-[#172B50]/65 block">
                Enrolled Students
              </span>
              <span className="text-2xl sm:text-3xl font-black text-[#172B50] leading-tight block mt-0.5">
                {enrolledStudentsCount}
              </span>
            </div>
          </div>
          <span className={`inline-flex items-center gap-0.5 px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ${
            enrolledStudentsCount > 0 ? 'bg-[#E8F8EE] text-[#16A34A]' : 'bg-[#172B500C] text-[#172B50]/60'
          }`}>
            {enrolledStudentsCount > 0 ? `${enrolledStudentsCount} Enrolled` : '0 Enrolled'}
          </span>
        </div>

        {/* Card 4 – Available Slots */}
        <div className="bg-white rounded-2xl border border-[#172B5014] p-4 sm:p-5 shadow-xs flex items-center justify-between gap-3 transition-all hover:border-sky-300">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-full bg-[#E8F4FD] flex items-center justify-center shrink-0">
              <Armchair className="w-5 h-5 text-[#0284C7]" />
            </div>
            <div>
              <span className="text-[11px] sm:text-xs font-bold text-[#172B50]/65 block">
                Available Slots
              </span>
              <span className="text-2xl sm:text-3xl font-black text-[#172B50] leading-tight block mt-0.5">
                {availableSlotsCount}
              </span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-[#E8F4FD] text-[#0284C7] border border-[#0284C720] shrink-0">
            <Armchair className="w-3.5 h-3.5" /> {`${totalSlots} seats in total`}
          </span>
        </div>
      </div>

      {/* 2. Search & Sports Program Filter Bar in One Horizontal Row */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        {/* Search input: Search batch name, program, or coach... */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#172B50]/40 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search batch name, program, or coach..."
            className="w-full pl-11 pr-4 py-2.5 text-xs sm:text-sm font-medium rounded-full border border-[#172B5018] bg-white text-[#172B50] placeholder:text-[#172B50]/40 focus:outline-none focus:border-[#F4510B] focus:ring-1 focus:ring-[#F4510B] shadow-2xs transition-all"
          />
        </div>

        {/* Sports Program dropdown: All Sports Programs */}
        <div className="relative shrink-0 sm:w-64">
          <div className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none flex items-center">
            <Layers className="w-4 h-4 text-[#F4510B]" />
          </div>
          <select
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value)}
            className="w-full appearance-none pl-11 pr-10 py-2.5 text-xs sm:text-sm font-bold rounded-full border border-[#172B5018] bg-white text-[#172B50] hover:border-[#F4510B]/50 focus:outline-none focus:border-[#F4510B] shadow-2xs transition-all cursor-pointer"
          >
            <option value="All">All Sports Programs</option>
            {programs.map((p) => (
              <option key={p.id} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
          <ChevronDown className="w-4 h-4 text-[#172B50]/60 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>

        {/* Create Batch Button - Allocated near All Sports Programs */}
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-[#F4510B] hover:bg-[#d94103] active:scale-95 text-white font-bold text-xs sm:text-sm rounded-full shadow-[0_4px_16px_rgba(244,81,11,0.25)] transition-all cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Create Batch</span>
        </button>
      </div>

      {/* 3. Training Batches Content / Empty State */}
      {filteredBatches.length === 0 ? (
        <div className="bg-white rounded-3xl sm:rounded-[32px] border border-[#172B5015] shadow-xs p-8 sm:p-14 relative overflow-hidden text-center min-h-[440px] flex flex-col items-center justify-center">
          {/* Subtle athletic decorative illustrations near bottom corner */}
          <div className="absolute right-6 sm:right-12 bottom-3 sm:bottom-4 opacity-20 pointer-events-none select-none hidden sm:block">
            <svg className="w-44 h-32 text-[#F4510B]" viewBox="0 0 160 120" fill="currentColor">
              <circle cx="50" cy="25" r="12" />
              <path d="M45 40 L35 70 L20 85 L25 90 L40 75 L48 55 L60 70 L75 80 L80 72 L65 62 L55 45 Z" />
              <path d="M40 45 L25 55 L20 50 L35 40 Z" />
              <path d="M50 45 L65 52 L75 48 L73 40 L62 45 Z" />
              <circle cx="110" cy="20" r="14" />
              <path d="M105 37 L92 68 L75 82 L80 88 L98 73 L108 52 L122 68 L138 78 L142 70 L128 60 L116 42 Z" />
              <path d="M100 42 L82 52 L78 46 L95 37 Z" />
              <path d="M112 42 L128 50 L140 45 L138 37 L125 42 Z" />
            </svg>
          </div>

          {/* Subtle warm cream wave along bottom */}
          <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-[#FFF4E8]/60 to-transparent pointer-events-none" />

          {/* Sports-Themed Clipboard & Equipment Graphic */}
          <div className="relative mb-5 flex items-center justify-center">
            <div className="absolute inset-0 bg-[#FFF5ED] rounded-full blur-[2px] transform scale-110" />
            <svg 
              className="w-44 h-32 relative z-10 text-[#F4510B]" 
              viewBox="0 0 180 120" 
              fill="none" 
              xmlns="http://www.w3.org/2000/svg"
            >
              {/* Sparkles top right */}
              <path d="M128 22L134 16" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M138 30L145 28" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M134 38L140 40" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />

              {/* Soccer Ball on Left */}
              <g transform="translate(18, 52)">
                <circle cx="24" cy="24" r="22" fill="#FFFFFF" stroke="#172B50" strokeWidth="2.5" />
                <polygon points="24,14 32,20 29,29 19,29 16,20" fill="#172B50" />
                <line x1="24" y1="14" x2="24" y2="2" stroke="#172B50" strokeWidth="2" />
                <line x1="32" y1="20" x2="43" y2="15" stroke="#172B50" strokeWidth="2" />
                <line x1="29" y1="29" x2="38" y2="39" stroke="#172B50" strokeWidth="2" />
                <line x1="19" y1="29" x2="10" y2="39" stroke="#172B50" strokeWidth="2" />
                <line x1="16" y1="20" x2="5" y2="15" stroke="#172B50" strokeWidth="2" />
                <path d="M20 2 Q24 6 28 2 Z" fill="#172B50" />
                <path d="M41 12 Q41 18 45 20 Z" fill="#172B50" />
                <path d="M35 41 Q32 37 36 34 Z" fill="#172B50" />
                <path d="M13 41 Q16 37 12 34 Z" fill="#172B50" />
                <path d="M3 20 Q7 18 7 12 Z" fill="#172B50" />
              </g>

              {/* Training Cones on Right */}
              <g transform="translate(112, 60)">
                <path d="M26 12 L16 36 L36 36 Z" fill="#F4510B" opacity="0.85" />
                <ellipse cx="26" cy="36" rx="14" ry="4" fill="#E04000" />
                <ellipse cx="26" cy="38" rx="15" ry="4" fill="#F4510B" />
                <path d="M14 18 L6 40 L26 40 Z" fill="#FF7A38" />
                <ellipse cx="16" cy="40" rx="13" ry="4" fill="#F4510B" />
                <ellipse cx="16" cy="42" rx="14" ry="4" fill="#FF7A38" />
                <path d="M12 28 L19 28 L21 33 L10 33 Z" fill="#FFFFFF" opacity="0.9" />
              </g>

              {/* Clipboard in Center */}
              <g transform="translate(56, 12)">
                <rect x="10" y="16" width="46" height="62" rx="7" fill="#FFFFFF" stroke="#F4510B" strokeWidth="3" />
                <path d="M22 16V12C22 9.8 23.8 8 26 8H40C42.2 8 44 9.8 44 12V16" stroke="#F4510B" strokeWidth="3" strokeLinecap="round" />
                <circle cx="33" cy="12" r="2" fill="#F4510B" />
                <path d="M18 30L21.5 33.5L26 29" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                <line x1="30" y1="31" x2="46" y2="31" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />
                <path d="M18 42L21.5 45.5L26 41" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                <line x1="30" y1="43" x2="42" y2="43" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />
                <path d="M18 54L21.5 57.5L26 53" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                <line x1="30" y1="55" x2="38" y2="55" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />

                <circle cx="44" cy="58" r="10" fill="#FFFFFF" stroke="#F4510B" strokeWidth="3" />
                <line x1="51.5" y1="65.5" x2="60" y2="74" stroke="#F4510B" strokeWidth="3.5" strokeLinecap="round" />
              </g>
            </svg>
          </div>

          {/* Heading */}
          <h3 className="text-xl sm:text-2xl font-black text-[#172B50] tracking-tight mb-2">
            No Training Batches Created Yet
          </h3>

          {/* Description */}
          <p className="text-xs sm:text-sm text-[#172B50]/70 max-w-xl mx-auto mb-6 leading-relaxed">
            Click &ldquo;Create Training Batch&rdquo; to set up a batch under a Location &amp; Sports Program. Its sessions are created from the days and times you pick.
          </p>

          {/* Orange CTA Button */}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-7 py-3 bg-[#F4510B] hover:bg-[#d94103] active:scale-95 text-white font-bold text-sm rounded-full shadow-[0_4px_16px_rgba(244,81,11,0.35)] transition-all cursor-pointer relative z-10"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Create Training Batch</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredBatches.map((batch) => {
            const availableSlots = Math.max(0, batch.capacity - batch.enrolled);
            const fillPct = batch.capacity > 0 ? Math.min(100, Math.round((batch.enrolled / batch.capacity) * 100)) : 0;

            return (
              <div
                key={batch.id}
                className={`bg-white rounded-2xl border p-5 shadow-card space-y-4 ${
                  batch.status === 'Paused' ? 'border-slate-200 opacity-70' : 'border-[#172B5014]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-[#FFF4E8] text-[#F4510B] border border-[#F4510B25]">
                        <MapPin className="w-2.5 h-2.5" /> {batch.center}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-[#172B500D] text-[#172B50]">
                        {batch.program}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-slate-100 text-[#172B50]">
                        {batch.ageGroup}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-[#172B50] mt-2">{batch.name}</h3>
                    <p className="text-xs text-[#172B50] opacity-70 mt-0.5 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>
                        {batch.days} • {batch.startTime} - {batch.endTime} • from {formatIsoDate(batch.validFrom)}
                        {batch.validTo ? ` to ${formatIsoDate(batch.validTo)}` : ''}
                      </span>
                    </p>
                  </div>

                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                      batch.status === 'Active'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    {batch.status}
                  </span>
                </div>

                {/* Seats */}
                <div className="bg-[#FFF4E8]/60 p-3.5 rounded-xl border border-[#172B500D] space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-[#172B50]">
                    <span>
                      Enrolled: {batch.enrolled} / {batch.capacity}
                    </span>
                    <span className={availableSlots === 0 ? 'text-rose-600' : 'text-emerald-700'}>
                      {availableSlots === 0 ? 'Batch Full' : `${availableSlots} slots open`}
                      {` • ${batch.upcomingSessions} upcoming sessions`}
                    </span>
                  </div>
                  <div className="h-2 w-full bg-white rounded-full overflow-hidden border border-[#172B5010]">
                    <div
                      className={`h-full rounded-full transition-all ${
                        fillPct >= 100 ? 'bg-rose-500' : fillPct >= 75 ? 'bg-amber-500' : 'bg-[#F4510B]'
                      }`}
                      style={{ width: `${fillPct}%` }}
                    />
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#172B5010]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openRoster(batch)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-extrabold bg-[#172B50] text-white hover:bg-[#F4510B] transition-colors cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5" /> Students
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(batch)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#FFF4E8] text-[#172B50] hover:bg-slate-200 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setClosing({ batch, reason: '' })}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-rose-50 text-rose-700 hover:bg-rose-100 hover:text-rose-800 transition-colors cursor-pointer"
                      title="Close this batch"
                    >
                      <Power className="w-3 h-3 text-rose-600" /> Close
                    </button>
                  </div>

                  {onNavigateModule && (
                    <button
                      type="button"
                      onClick={() => onNavigateModule('schedules')}
                      className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#F4510B] hover:underline cursor-pointer"
                    >
                      Schedules <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Batch Modal */}
      <Modal
        isOpen={isBatchModalOpen}
        onClose={() => setIsBatchModalOpen(false)}
        title={editingBatch ? `Edit Batch: ${editingBatch.name}` : 'Create Training Batch'}
        subtitle="Hierarchy: Academy Location → Sports Program → Training Batch"
        maxWidth="max-w-xl"
      >
        {batchForm && (
          <form onSubmit={handleSaveBatch} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Academy Location *</label>
                <select required value={batchForm.centerId} onChange={(e) => setBatchForm({ ...batchForm, centerId: e.target.value })} className={INPUT}>
                  <option value="">Select Location</option>
                  {centers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Sports Program *</label>
                <select required value={batchForm.programId} onChange={(e) => setBatchForm({ ...batchForm, programId: e.target.value })} className={INPUT}>
                  <option value="">Select Sports Program</option>
                  {programs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Batch Name</label>
                <input
                  type="text"
                  value={batchForm.name}
                  onChange={(e) => setBatchForm({ ...batchForm, name: e.target.value })}
                  placeholder="Leave blank to name it automatically"
                  className={INPUT}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Max Capacity *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={batchForm.capacity}
                  onChange={(e) => setBatchForm({ ...batchForm, capacity: e.target.value })}
                  className={INPUT}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Training Days *</label>
              <div className="flex flex-wrap gap-1.5">
                {DAY_OPTIONS.map((d) => {
                  const on = batchForm.daysOfWeek.includes(d.value);
                  return (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() => toggleDay(d.value)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                        on ? 'bg-[#F4510B] text-white border-[#F4510B]' : 'bg-white text-[#172B50] border-[#172B5022] hover:bg-[#FFF4E8]'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Starts *</label>
                <input type="time" required value={batchForm.startTime} onChange={(e) => setBatchForm({ ...batchForm, startTime: e.target.value })} className={INPUT} />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Ends *</label>
                <input type="time" required value={batchForm.endTime} onChange={(e) => setBatchForm({ ...batchForm, endTime: e.target.value })} className={INPUT} />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">From *</label>
                <input type="date" required value={batchForm.validFrom} onChange={(e) => setBatchForm({ ...batchForm, validFrom: e.target.value })} className={INPUT} />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Until (optional)</label>
                <input type="date" value={batchForm.validTo} onChange={(e) => setBatchForm({ ...batchForm, validTo: e.target.value })} className={INPUT} />
              </div>
            </div>

            <p className="text-[11px] text-[#172B50]/65">
              Sessions are created automatically from these days and times. Coaches are assigned to sessions under Coach Assignments.
            </p>

            {editingBatch && (
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Reason for the change *</label>
                <input
                  type="text"
                  value={batchForm.reason}
                  onChange={(e) => setBatchForm({ ...batchForm, reason: e.target.value })}
                  placeholder="e.g. Moved to the evening slot at the parents' request"
                  className={INPUT}
                />
                <p className="text-[11px] text-[#172B50]/65 mt-1">Changing days or times regenerates the upcoming sessions. It is kept in the history.</p>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
              <button type="button" onClick={() => setIsBatchModalOpen(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-[#d84306] cursor-pointer"
              >
                {editingBatch ? 'Save Batch' : 'Create Batch'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Close batch: a reason is required and is kept in the history */}
      <Modal
        isOpen={Boolean(closing)}
        onClose={() => setClosing(null)}
        title={closing ? `Close ${closing.batch.name}?` : 'Close batch'}
        subtitle="The batch stops running. Its past sessions and history stay."
        maxWidth="max-w-md"
      >
        {closing && (
          <div className="space-y-3">
            <textarea
              rows={2}
              value={closing.reason}
              onChange={(e) => setClosing((prev) => ({ ...prev, reason: e.target.value }))}
              placeholder="Reason (required)"
              className={`${INPUT} resize-none`}
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setClosing(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClose}
                disabled={busy}
                className="px-5 py-2 rounded-xl text-xs font-extrabold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
              >
                Close batch
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Roster: who holds a seat. Kids are enrolled from the Students page or when a demo converts. */}
      <Modal
        isOpen={Boolean(managingBatch)}
        onClose={() => setManagingBatch(null)}
        title={managingBatch ? `Students: ${managingBatch.name}` : 'Students'}
        subtitle={managingBatch ? `${managingBatch.center} • ${managingBatch.enrolled} of ${managingBatch.capacity} seats taken` : ''}
        maxWidth="max-w-2xl"
      >
        {managingBatch && (
          <div className="space-y-3">
            <h4 className="text-xs font-extrabold text-[#172B50] flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Enrolled Athletes ({roster ? roster.length : '…'})
            </h4>
            {roster === null ? (
              <p className="text-xs text-[#172B50] opacity-60 py-6 text-center">Loading…</p>
            ) : roster.length === 0 ? (
              <p className="text-xs text-[#172B50] opacity-60 py-6 text-center">No students are enrolled in this batch yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-72 overflow-y-auto">
                {roster.map((kid) => (
                  <div key={kid.enrolmentId} className="flex items-center justify-between bg-[#FFF4E8]/60 px-3 py-2 rounded-xl border border-[#172B5012]">
                    <div>
                      <p className="text-xs font-bold text-[#172B50]">{kid.name}</p>
                      <p className="text-[10px] text-[#172B50] opacity-60">
                        {kid.code} • Age {ageInYears(kid.dob) ?? '-'}
                      </p>
                    </div>
                    <div className="text-right">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          kid.phase === 'RUNNING' ? 'bg-emerald-50 text-emerald-700' : 'bg-sky-50 text-sky-700'
                        }`}
                      >
                        {kid.phase === 'RUNNING' ? 'Running' : 'Starts soon'}
                      </span>
                      <p className="text-[10px] text-[#172B50] opacity-60 mt-0.5">
                        {formatIsoDate(kid.startDate)} to {formatIsoDate(kid.endDate)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[11px] text-[#172B50]/65 pt-2 border-t border-[#172B5014]">
              To add a kid, enrol them from the Students page or convert their demo. Seats are counted from the enrolment dates.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
