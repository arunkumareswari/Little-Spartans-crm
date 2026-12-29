import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Edit3,
  Power,
  MapPin,
  Users,
  Clock,
  Award,
  Search,
  Layers,
  Image as ImageIcon,
  Upload,
  Trash2,
  CheckCircle2,
  XCircle,
  Sparkles,
  Target,
} from 'lucide-react';
import { useProgramsPageApi } from '../../../features/programs/useProgramsPageApi';
import PageHeader from '../../../components/common/PageHeader';
import Modal from '../../../components/common/Modal';
import {
  PROGRAM_CATEGORIES,
  PROGRAM_TYPES,
  SKILL_LEVELS,
  isProgramAvailableAtLocation,
  normalizeLoc,
} from '../../../services/programCatalogService';
import AppSelect from '../../../components/common/AppSelect';
import { useQuery } from '@tanstack/react-query';
import { listPlans } from '../../../services/membershipPlans';

const DEFAULT_PROGRAM_FORM = {
  name: '',
  category: PROGRAM_CATEGORIES[0] || 'Multi-Sport',
  coverImage: '',
  description: '',
  highlightsText: '',
  objectivesText: '',
  minAge: 5,
  maxAge: 14,
  skillLevel: 'All Levels',
  ageGroup: '5-14 yrs',
  duration: '60 mins / session',
  sessionsPerWeek: 2,
  planIds: [],
  programType: PROGRAM_TYPES[0],
  locations: [],
  status: 'Active',
};

const parseLinesToArray = (value) => {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  return String(value || '')
    .split(/\n|,/)
    .map((v) => v.trim())
    .filter(Boolean);
};

export default function SportsProgramsPage({ onNavigateModule }) {
  const plansQuery = useQuery({ queryKey: ['membership-plans'], queryFn: () => listPlans() });
  const {
    programs,
    data,
    loadError,
    addProgram,
    updateProgram,
    toggleProgramStatus,
  } = useProgramsPageApi();

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [locationFilter, setLocationFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [feedback, setFeedback] = useState(null);

  // Program Modal State
  const [isProgramModalOpen, setIsProgramModalOpen] = useState(false);
  const [editingProgram, setEditingProgram] = useState(null);
  const [programForm, setProgramForm] = useState(DEFAULT_PROGRAM_FORM);
  const [programFormError, setProgramFormError] = useState('');
  const fileInputRef = useRef(null);

  const allLocations = data.locations || [];
  const activeLocations = useMemo(
    () => allLocations.filter((loc) => (loc.status || 'Active') !== 'Inactive'),
    [allLocations]
  );

  const dashboardMetrics = useMemo(() => {
    const totalPrograms = programs.length;
    const activePrograms = programs.filter((p) => p.status === 'Active').length;
    const inactivePrograms = totalPrograms - activePrograms;
    const totalBatches = (data.classes || []).length;
    const totalEnrollments = data.totalEnrolled;
    return {
      totalPrograms,
      activePrograms,
      inactivePrograms,
      totalBatches,
      totalEnrollments,
    };
  }, [programs, data.classes, data.totalEnrolled]);

  const filteredPrograms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return programs.filter((prog) => {
      if (statusFilter !== 'All' && prog.status !== statusFilter) return false;
      if (categoryFilter !== 'All' && prog.category !== categoryFilter) return false;
      if (
        locationFilter !== 'All' &&
        !isProgramAvailableAtLocation(prog, locationFilter, allLocations)
      ) {
        return false;
      }
      if (q) {
        const haystack = [
          prog.name,
          prog.category,
          prog.description,
          prog.skillLevel,
          prog.programType,
          ...(prog.highlights || []),
          ...(prog.locations || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [programs, statusFilter, categoryFilter, locationFilter, searchQuery, allLocations]);

  const showToast = (type, message) => {
    setFeedback({ type, message });
    setTimeout(() => {
      setFeedback((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const openAddProgramModal = () => {
    setEditingProgram(null);
    setProgramFormError('');
    setProgramForm({
      ...DEFAULT_PROGRAM_FORM,
      locations: activeLocations.length > 0 ? [activeLocations[0].name] : [],
    });
    setIsProgramModalOpen(true);
  };

  const openEditProgramModal = (program) => {
    setEditingProgram(program);
    setProgramFormError('');
    setProgramForm({
      name: program.name || '',
      category: PROGRAM_CATEGORIES.includes(program.category) ? program.category : PROGRAM_CATEGORIES[0],
      coverImage: program.coverImage || program.image || '',
      description: program.description || '',
      highlightsText: Array.isArray(program.highlights)
        ? program.highlights.join('\n')
        : String(program.highlights || ''),
      objectivesText: Array.isArray(program.objectives)
        ? program.objectives.join('\n')
        : String(program.objectives || ''),
      minAge: program.minAge ?? 5,
      maxAge: program.maxAge ?? 14,
      skillLevel: SKILL_LEVELS.includes(program.skillLevel) ? program.skillLevel : 'All Levels',
      ageGroup: program.ageGroup || `${program.minAge ?? 5}-${program.maxAge ?? 14} yrs`,
      duration: program.duration || '60 mins / session',
      sessionsPerWeek: program.sessionsPerWeek ?? 2,
      planIds: [...(program.planIds || [])],
      programType: PROGRAM_TYPES.includes(program.programType) ? program.programType : PROGRAM_TYPES[0],
      locations: Array.isArray(program.locations) ? [...program.locations] : [],
      status: program.status || 'Active',
    });
    setIsProgramModalOpen(true);
  };

  const handleCoverImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setProgramFormError('Please select a valid image file (PNG, JPG, WEBP).');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setProgramFormError('Cover image must be under 2 MB.');
      return;
    }
    setProgramFormError('');
    const reader = new FileReader();
    reader.onload = () => {
      setProgramForm((prev) => ({ ...prev, coverImage: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
  };

  const toggleLocationSelection = (locName) => {
    setProgramForm((prev) => {
      const exists = prev.locations.some((item) => normalizeLoc(item) === normalizeLoc(locName));
      return {
        ...prev,
        locations: exists
          ? prev.locations.filter((item) => normalizeLoc(item) !== normalizeLoc(locName))
          : [...prev.locations, locName],
      };
    });
  };

  const handleSaveProgram = async (e) => {
    e.preventDefault();
    setProgramFormError('');

    const minA = Number(programForm.minAge);
    const maxA = Number(programForm.maxAge);
    if (!programForm.name.trim()) {
      setProgramFormError('Program Name is required.');
      return;
    }
    if (Number.isNaN(minA) || Number.isNaN(maxA) || minA < 1 || maxA < minA) {
      setProgramFormError('Please enter a valid Minimum and Maximum Age range.');
      return;
    }
    const perWeek = Number(programForm.sessionsPerWeek);
    if (!Number.isInteger(perWeek) || perWeek < 1 || perWeek > 7) {
      setProgramFormError('Classes per week must be between 1 and 7.');
      return;
    }
    if (!programForm.locations.length) {
      setProgramFormError('Select at least one active Academy Location.');
      return;
    }

    const locationIds = programForm.locations
      .map((name) => allLocations.find((l) => normalizeLoc(l.name) === normalizeLoc(name))?.id)
      .filter(Boolean);

    const payload = {
      name: programForm.name.trim(),
      category: programForm.category,
      coverImage: programForm.coverImage,
      image: programForm.coverImage,
      description: programForm.description.trim(),
      highlights: parseLinesToArray(programForm.highlightsText),
      objectives: parseLinesToArray(programForm.objectivesText),
      minAge: minA,
      maxAge: maxA,
      skillLevel: programForm.skillLevel,
      ageGroup: programForm.ageGroup.trim() || `${minA}-${maxA} yrs`,
      sessionsPerWeek: perWeek,
      planIds: programForm.planIds,
      duration: programForm.duration.trim() || '60 mins / session',
      programType: programForm.programType,
      locations: programForm.locations,
      locationIds,
      status: programForm.status,
    };

    if (editingProgram) {
      const res = await updateProgram(editingProgram.id, payload);
      if (!res?.success) {
        setProgramFormError(res?.error || 'Failed to update program.');
        return;
      }
      showToast('success', `Program "${payload.name}" updated successfully.`);
    } else {
      const res = await addProgram(payload);
      if (!res?.success) {
        setProgramFormError(res?.error || 'Failed to create program.');
        return;
      }
      showToast('success', `Program "${payload.name}" created and published according to its status.`);
    }
    setIsProgramModalOpen(false);
  };

  const handleToggleProgramStatus = async (prog) => {
    const res = await toggleProgramStatus(prog.id);
    if (res?.success) {
      const nextStatus = prog.status === 'Active' ? 'Inactive' : 'Active';
      showToast(
        'info',
        `${prog.name} marked as ${nextStatus}. ${
          nextStatus === 'Inactive'
            ? 'Hidden from Parent Explore while preserving historical enrollments.'
            : 'Visible in Parent Explore.'
        }`
      );
    }
  };

  // Location Manager helpers (preserved)
  return (
    <div className="space-y-6">
      <PageHeader
        actions={(
          <button
            type="button"
            onClick={openAddProgramModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F4510B] hover:bg-orange-600 text-white text-xs font-extrabold shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add New Program
          </button>
        )}
      />

      {/* KPI summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="bg-[#FFF4E8] border border-[#F5D5B8] rounded-2xl p-4 h-[98px] overflow-hidden">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Programs</p>
            <p className="text-2xl font-black text-[#172B50] mt-0.5">{dashboardMetrics.totalPrograms}</p>
          </div>
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 h-[98px] overflow-hidden">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Active Programs</p>
            <p className="text-2xl font-black text-emerald-700 mt-0.5">{dashboardMetrics.activePrograms}</p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 h-[98px] overflow-hidden">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Inactive Programs</p>
            <p className="text-2xl font-black text-slate-700 mt-0.5">{dashboardMetrics.inactivePrograms}</p>
          </div>
          <div className="bg-blue-50/60 border border-blue-200 rounded-2xl p-4 h-[98px] overflow-hidden">
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Training Batches</p>
            <p className="text-2xl font-black text-blue-700 mt-0.5">{dashboardMetrics.totalBatches}</p>
          </div>
          <div className="bg-orange-50/70 border border-[#F5D5B8] rounded-2xl p-4 h-[98px] overflow-hidden">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#F4510B]">Total Enrollments</p>
            <p className="text-2xl font-black text-[#172B50] mt-0.5">{dashboardMetrics.totalEnrollments}</p>
          </div>
      </div>

      {loadError && (
        <div className="px-4 py-3 rounded-xl border text-xs font-bold bg-rose-50 border-rose-200 text-rose-800">
          Could not load programs: {loadError.message}
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between px-4 py-3 rounded-xl border text-xs font-bold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-[#FFF4E8] border-[#F5D5B8] text-[#172B50]'
          }`}
        >
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Search & Filters Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search programs by name, category, highlights, or location..."
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#F4510B]"
          />
        </div>

        <AppSelect
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2.5 text-xs font-bold rounded-xl border border-slate-200 bg-white text-[#172B50] focus:outline-none focus:border-[#F4510B]"
        >
          <option value="All">All Categories</option>
          {PROGRAM_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </AppSelect>

        <AppSelect
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          className="px-3 py-2.5 text-xs font-bold rounded-xl border border-slate-200 bg-white text-[#172B50] focus:outline-none focus:border-[#F4510B]"
        >
          <option value="All">All Locations</option>
          {allLocations.map((loc) => (
            <option key={loc.id} value={loc.name}>
              {loc.name} {loc.status === 'Inactive' ? '(Inactive)' : ''}
            </option>
          ))}
        </AppSelect>

        <AppSelect
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2.5 text-xs font-bold rounded-xl border border-slate-200 bg-white text-[#172B50] focus:outline-none focus:border-[#F4510B]"
        >
          <option value="All">All Statuses</option>
          <option value="Active">Active Only</option>
          <option value="Inactive">Inactive Only</option>
        </AppSelect>
      </div>

      {/* Programs Grid */}
      {filteredPrograms.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 py-14 px-6 text-center">
          <Award className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-base font-bold text-[#172B50]">No programs match your current filters</p>
          <p className="text-xs text-slate-500 mt-1">
            Adjust your filters or click &ldquo;Add New Program&rdquo; to publish a new academy program.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredPrograms.map((prog) => {
            const isActive = prog.status === 'Active';
            return (
              <div
                key={prog.id}
                className={`bg-white rounded-2xl border transition-all overflow-hidden flex flex-col justify-between shadow-xs ${
                  isActive ? 'border-[#F5D5B8]' : 'border-slate-200 opacity-80'
                }`}
              >
                <div>
                  {/* Cover Image Banner */}
                  <div className="relative h-40 bg-[#172B50] overflow-hidden">
                    {prog.coverImage ? (
                      <img
                        src={prog.coverImage}
                        alt={prog.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-[#172B50] via-[#223e70] to-[#F4510B] flex items-center justify-center p-4">
                        <div className="text-center">
                          <Award className="w-9 h-9 text-white/80 mx-auto mb-1" />
                          <span className="text-xs font-extrabold text-white/90 uppercase tracking-wider">
                            {prog.category}
                          </span>
                        </div>
                      </div>
                    )}
                    <div className="absolute top-3 left-3 flex items-center gap-1.5">
                      <span className="px-2.5 py-1 rounded-full bg-white text-[#172B50] text-[11px] font-extrabold shadow-xs">
                        {prog.category}
                      </span>
                      {prog.programType && <span className="px-2.5 py-1 rounded-full bg-[#172B50] text-white text-[11px] font-bold">
                        {prog.programType}
                      </span>}
                    </div>
                    <span
                      className={`absolute top-3 right-3 px-2.5 py-1 rounded-full text-[11px] font-extrabold shadow-xs ${
                        isActive
                          ? 'bg-emerald-500 text-white'
                          : 'bg-slate-700 text-white'
                      }`}
                    >
                      {prog.status}
                    </span>
                  </div>

                  {/* Card Body */}
                  <div className="p-5 space-y-3">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-400">{prog.code}</span>
                        <span className="text-[11px] font-bold text-[#F4510B]">{prog.skillLevel}</span>
                      </div>
                      <h3 className="text-lg font-extrabold text-[#172B50] mt-0.5 leading-snug">
                        {prog.name}
                      </h3>
                      <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">
                        {prog.description || 'Structured Little Spartans coaching curriculum.'}
                      </p>
                    </div>

                    {/* Eligibility & Duration */}
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="bg-[#FFF4E8] rounded-xl px-3 py-2 border border-[#F5D5B8]">
                        <span className="text-[10px] font-bold uppercase text-slate-500 block">Age Eligibility</span>
                        <span className="font-bold text-[#172B50]">
                          {prog.minAge}–{prog.maxAge} yrs ({prog.ageGroup})
                        </span>
                      </div>
                      <div className="bg-slate-50 rounded-xl px-3 py-2 border border-slate-200">
                        <span className="text-[10px] font-bold uppercase text-slate-500 block">Duration</span>
                        <span className="font-bold text-[#172B50] flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[#F4510B]" /> {prog.duration} · {prog.sessionsPerWeek} / week
                        </span>
                      </div>
                    </div>

                    {/* Locations */}
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400 mb-1.5 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#F4510B]" /> Academy Locations
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {(prog.locations || []).length === 0 ? (
                          <span className="text-xs text-slate-400">No active locations assigned</span>
                        ) : (
                          prog.locations.map((locName) => {
                            const locRec = allLocations.find(
                              (l) => normalizeLoc(l.name) === normalizeLoc(locName)
                            );
                            const locInactive = locRec?.status === 'Inactive';
                            return (
                              <span
                                key={locName}
                                className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border ${
                                  locInactive
                                    ? 'bg-slate-100 text-slate-500 border-slate-200 line-through'
                                    : 'bg-orange-50 text-[#172B50] border-[#F5D5B8]'
                                }`}
                              >
                                {locName}
                              </span>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* Live Batches & Enrollment Count */}
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                      <span className="font-bold text-[#172B50] flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-[#F4510B]" />
                        {prog.activeBatchCount} Active / {prog.batchCount} Total Batches
                      </span>
                      <span className="font-bold text-slate-600 flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-emerald-600" />
                        {prog.enrolledCount} Enrolled
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="px-5 py-3.5 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openEditProgramModal(prog)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#F4510B] text-[#172B50] text-xs font-bold cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#F4510B]" /> Edit
                  </button>

                  <div className="flex items-center gap-2">
                    {onNavigateModule && (
                      <button
                        type="button"
                        onClick={() => onNavigateModule('batches', prog.name)}
                        className="px-3 py-1.5 rounded-xl bg-[#FFF4E8] hover:bg-orange-100 text-[#172B50] border border-[#F5D5B8] text-xs font-bold cursor-pointer"
                      >
                        Batches
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleToggleProgramStatus(prog)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                        isActive
                          ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" /> {isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Sports Program Modal */}
      <Modal
        isOpen={isProgramModalOpen}
        onClose={() => setIsProgramModalOpen(false)}
        title={editingProgram ? `Edit Program: ${editingProgram.name}` : 'Create New Sports Program'}
        subtitle="Configure program curriculum, cover image, age eligibility, and academy locations."
        maxWidth="max-w-[1200px]"
        width="min(1200px, calc(100vw - 32px))"
      >
        <form onSubmit={handleSaveProgram} className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
          {programFormError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
              <XCircle className="w-4 h-4 shrink-0" />
              <span>{programFormError}</span>
            </div>
          )}

          {/* Two columns on a wide screen: section 1 on the left, sections 2 and 3 on the right */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Section 1: Basic Information */}
          <div className="bg-[#FFF4E8]/60 rounded-2xl p-4 border border-[#F5D5B8] space-y-4">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#F4510B]">
              1. Basic Information & Cover Media
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Program Name *</label>
                <input
                  type="text"
                  required
                  value={programForm.name}
                  onChange={(e) => setProgramForm({ ...programForm, name: e.target.value })}
                  placeholder="e.g., Junior Basketball Academy"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Program Category *</label>
                <AppSelect
                  value={programForm.category}
                  onChange={(e) => setProgramForm({ ...programForm, category: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                >
                  {PROGRAM_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </AppSelect>
              </div>
            </div>

            {/* Cover Image Upload */}
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1.5">
                Program Cover Image
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleCoverImageUpload}
                className="hidden"
              />
              {programForm.coverImage ? (
                <div className="relative rounded-xl border border-[#F5D5B8] bg-white p-3 flex flex-col sm:flex-row items-center gap-4">
                  <img
                    src={programForm.coverImage}
                    alt="Program cover preview"
                    className="w-full sm:w-44 h-28 object-cover rounded-lg border border-slate-200"
                  />
                  <div className="flex-1 space-y-2 text-xs text-slate-600">
                    <p className="font-bold text-[#172B50] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Cover image attached
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFF4E8] text-[#172B50] border border-[#F5D5B8] font-bold hover:bg-orange-100 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#F4510B]" /> Replace Image
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProgramForm((prev) => ({ ...prev, coverImage: '' }));
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold hover:bg-rose-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove Image
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full rounded-xl border-2 border-dashed border-[#F5D5B8] bg-white hover:bg-orange-50/40 p-5 text-center transition-colors cursor-pointer"
                >
                  <ImageIcon className="w-7 h-7 text-[#F4510B] mx-auto mb-1.5" />
                  <p className="text-xs font-bold text-[#172B50]">Click to upload program cover image</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">PNG, JPG, or WEBP up to 2 MB</p>
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Program Description *</label>
              <textarea
                rows={3}
                required
                value={programForm.description}
                onChange={(e) => setProgramForm({ ...programForm, description: e.target.value })}
                placeholder="Describe what kids learn, coaching methodology, and session flow..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-[#F4510B]" /> Program Highlights (one per line)
                </label>
                <textarea
                  rows={3}
                  value={programForm.highlightsText}
                  onChange={(e) => setProgramForm({ ...programForm, highlightsText: e.target.value })}
                  placeholder={"Certified academy coaches\nSmall 1:8 coach-to-kid ratio\nWeekly progress milestones"}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1 flex items-center gap-1">
                  <Target className="w-3.5 h-3.5 text-[#F4510B]" /> Program Objectives (one per line)
                </label>
                <textarea
                  rows={3}
                  value={programForm.objectivesText}
                  onChange={(e) => setProgramForm({ ...programForm, objectivesText: e.target.value })}
                  placeholder={"Build core agility and balance\nMaster foundational sport mechanics\nDevelop teamwork and confidence"}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                />
              </div>
            </div>
          </div>

          <div className="space-y-5">
          {/* Section 2: Eligibility */}
          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#172B50]">
              2. Age & Skill Eligibility
            </h4>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Minimum Age (yrs) *</label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  step="any"
                  placeholder="e.g. 1.5"
                  required
                  value={programForm.minAge}
                  onChange={(e) => {
                    const nextMin = e.target.value; // kept as typed, so the field can be cleared and 1.5 typed
                    setProgramForm((prev) => ({
                      ...prev,
                      minAge: nextMin,
                      ageGroup: `${nextMin}-${prev.maxAge} yrs`,
                    }));
                  }}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Maximum Age (yrs) *</label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  step="any"
                  placeholder="e.g. 1.5"
                  required
                  value={programForm.maxAge}
                  onChange={(e) => {
                    const nextMax = e.target.value;
                    setProgramForm((prev) => ({
                      ...prev,
                      maxAge: nextMax,
                      ageGroup: `${prev.minAge}-${nextMax} yrs`,
                    }));
                  }}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Skill Level *</label>
                <AppSelect
                  value={programForm.skillLevel}
                  onChange={(e) => setProgramForm({ ...programForm, skillLevel: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                >
                  {SKILL_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </AppSelect>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Suitable Age Label</label>
                <input
                  type="text"
                  value={programForm.ageGroup}
                  onChange={(e) => setProgramForm({ ...programForm, ageGroup: e.target.value })}
                  placeholder="6-10 yrs"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Program Details & Active Locations */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-4">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#172B50]">
              3. Schedule Format, Status & Available Academy Locations
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="program-per-week" className="block text-xs font-bold text-[#172B50] mb-1">Classes per Week *</label>
                <input
                  id="program-per-week"
                  type="number"
                  min={1}
                  max={7}
                  required
                  value={programForm.sessionsPerWeek}
                  onChange={(e) => setProgramForm({ ...programForm, sessionsPerWeek: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#F4510B]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Program Duration *</label>
                <input
                  type="text"
                  required
                  value={programForm.duration}
                  onChange={(e) => setProgramForm({ ...programForm, duration: e.target.value })}
                  placeholder="60 mins / session"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#F4510B]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Program Type *</label>
                <AppSelect
                  value={programForm.programType}
                  onChange={(e) => setProgramForm({ ...programForm, programType: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                >
                  {PROGRAM_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </AppSelect>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Program Status *</label>
                <AppSelect
                  value={programForm.status}
                  onChange={(e) => setProgramForm({ ...programForm, status: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </AppSelect>
              </div>
            </div>

            <div>
              <span className="block text-xs font-bold text-[#172B50] mb-1.5">Membership Plans (tick none to offer every plan)</span>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {(plansQuery.data || []).filter((p) => p.status === 'ACTIVE' || programForm.planIds.includes(p.id)).map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-xs font-bold text-[#172B50] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={programForm.planIds.includes(p.id)}
                      onChange={(e) =>
                        setProgramForm((prev) => ({
                          ...prev,
                          planIds: e.target.checked ? [...prev.planIds, p.id] : prev.planIds.filter((id) => id !== p.id),
                        }))
                      }
                      className="w-4 h-4 accent-[#F4510B]"
                    />
                    <span>{p.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1.5">
                Available Academy Locations * (Only Active locations can be assigned)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeLocations.map((loc) => {
                  const isChecked = programForm.locations.some(
                    (l) => normalizeLoc(l) === normalizeLoc(loc.name)
                  );
                  return (
                    <label
                      key={loc.id}
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                        isChecked
                          ? 'bg-[#FFF4E8] border-[#F4510B] text-[#172B50]'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleLocationSelection(loc.name)}
                          className="accent-[#F4510B] w-4 h-4"
                        />
                        <div>
                          <p className="text-xs font-bold text-[#172B50]">{loc.name}</p>
                          <p className="text-[10px] text-slate-500">{loc.city || 'Chennai'}</p>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                        Active
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setIsProgramModalOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-orange-600 cursor-pointer"
            >
              {editingProgram ? 'Save Program Changes' : 'Publish Program'}
            </button>
          </div>
        </form>
      </Modal>

    </div>
  );
}
