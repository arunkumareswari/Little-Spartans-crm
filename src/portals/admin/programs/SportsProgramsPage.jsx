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
  Building2,
  ClipboardList,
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
import Modal from '../../../components/common/Modal';
import {
  PROGRAM_CATEGORIES,
  PROGRAM_TYPES,
  SKILL_LEVELS,
  ENROLLMENT_REQUEST_STATUSES,
  isProgramAvailableAtLocation,
  normalizeLoc,
} from '../../../services/programCatalogService';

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
  programType: PROGRAM_TYPES[0] || 'Ongoing Term',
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
  const {
    programs,
    data,
    loadError,
    addProgram,
    updateProgram,
    toggleProgramStatus,
    addLocation,
    updateLocation,
    toggleLocationStatus,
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

  // Location Manager Modal State
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState(null);
  const [locationForm, setLocationForm] = useState({
    name: '',
    city: 'Chennai',
    courts: '',
    address: '',
  });

  // Activate/deactivate a location: the row asks for a reason before the request (server rule).
  const [statusChange, setStatusChange] = useState(null); // { id, reason, error }

  const confirmLocationStatus = async () => {
    if (!statusChange) return;
    if (statusChange.reason.trim().length < 3) {
      setStatusChange({ ...statusChange, error: 'Please give a reason (at least 3 characters).' });
      return;
    }
    const res = await toggleLocationStatus(statusChange.id, statusChange.reason);
    if (res?.success) setStatusChange(null);
    else setStatusChange((prev) => prev && { ...prev, error: res?.error || 'The change could not be saved.' });
  };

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
    const pendingRequests = (data.programEnrollmentRequests || []).filter(
      (r) => r.status === ENROLLMENT_REQUEST_STATUSES.PENDING || r.status === 'Pending'
    ).length;
    return {
      totalPrograms,
      activePrograms,
      inactivePrograms,
      totalBatches,
      totalEnrollments,
      pendingRequests,
    };
  }, [programs, data.classes, data.totalEnrolled, data.programEnrollmentRequests]);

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
  const openLocationEditor = (loc = null) => {
    setEditingLocation(loc);
    if (loc) {
      setLocationForm({
        name: loc.name || '',
        city: loc.city || 'Chennai',
        courts: Array.isArray(loc.courts) ? loc.courts.join(', ') : '',
        address: loc.address || '',
      });
    } else {
      setLocationForm({ name: '', city: 'Chennai', courts: '', address: '' });
    }
  };

  const handleSaveLocation = async (e) => {
    e.preventDefault();
    if (!locationForm.name.trim()) return;
    if (editingLocation) {
      const res = await updateLocation(editingLocation.id, locationForm);
      if (res?.success) openLocationEditor(null);
    } else {
      const res = await addLocation(locationForm);
      if (res?.success) openLocationEditor(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Program Management Dashboard Hero */}
      <div className="bg-white rounded-2xl border border-[#F5D5B8] p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FFF4E8] text-[#F4510B] text-xs font-bold mb-2">
              <Award className="w-3.5 h-3.5" /> Program Management Dashboard
            </div>
            <h2 className="text-xl font-extrabold text-[#172B50]">Academy Sports & Activity Programs</h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Single source of truth for curriculum, age eligibility, academy locations, and Parent Portal discovery.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddProgramModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F4510B] hover:bg-orange-600 text-white text-xs font-extrabold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add New Program
            </button>
            {onNavigateModule && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigateModule('batches')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#FFF4E8] hover:bg-orange-100 text-[#172B50] border border-[#F5D5B8] text-xs font-bold cursor-pointer"
                >
                  <Layers className="w-4 h-4 text-[#F4510B]" /> Manage Training Batches
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateModule('enrollment_requests')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#172B50] hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  <ClipboardList className="w-4 h-4 text-orange-300" /> View Enrollment Requests
                  {dashboardMetrics.pendingRequests > 0 && (
                    <span className="ml-1 px-1.5 py-0.5 rounded-full bg-[#F4510B] text-white text-[10px] font-extrabold">
                      {dashboardMetrics.pendingRequests}
                    </span>
                  )}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                openLocationEditor(null);
                setIsLocationModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-[#172B50] border border-slate-200 text-xs font-bold cursor-pointer"
            >
              <Building2 className="w-4 h-4 text-[#F4510B]" /> Academy Locations ({activeLocations.length})
            </button>
          </div>
        </div>

        {/* 6 KPI Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-5 pt-4 border-t border-slate-100">
          <div className="bg-[#FFF4E8] rounded-xl p-3 border border-[#F5D5B8]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Programs</p>
            <p className="text-2xl font-black text-[#172B50] mt-0.5">{dashboardMetrics.totalPrograms}</p>
          </div>
          <div className="bg-emerald-50/70 rounded-xl p-3 border border-emerald-200">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Active Programs</p>
            <p className="text-2xl font-black text-emerald-700 mt-0.5">{dashboardMetrics.activePrograms}</p>
          </div>
          <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Inactive Programs</p>
            <p className="text-2xl font-black text-slate-700 mt-0.5">{dashboardMetrics.inactivePrograms}</p>
          </div>
          <div className="bg-blue-50/60 rounded-xl p-3 border border-blue-200">
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Training Batches</p>
            <p className="text-2xl font-black text-blue-700 mt-0.5">{dashboardMetrics.totalBatches}</p>
          </div>
          <div className="bg-orange-50/70 rounded-xl p-3 border border-[#F5D5B8]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#F4510B]">Total Enrollments</p>
            <p className="text-2xl font-black text-[#172B50] mt-0.5">{dashboardMetrics.totalEnrollments}</p>
          </div>
          <div className="bg-amber-50/70 rounded-xl p-3 border border-amber-200">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Pending Requests</p>
            <p className="text-2xl font-black text-[#F4510B] mt-0.5">{dashboardMetrics.pendingRequests}</p>
          </div>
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

        <select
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
        </select>

        <select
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
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2.5 text-xs font-bold rounded-xl border border-slate-200 bg-white text-[#172B50] focus:outline-none focus:border-[#F4510B]"
        >
          <option value="All">All Statuses</option>
          <option value="Active">Active Only</option>
          <option value="Inactive">Inactive Only</option>
        </select>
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
                      <span className="px-2.5 py-1 rounded-full bg-[#172B50] text-white text-[11px] font-bold">
                        {prog.programType}
                      </span>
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
                        <span className="text-[11px] font-mono font-bold text-slate-400">{prog.code}</span>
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
                          <Clock className="w-3 h-3 text-[#F4510B]" /> {prog.duration}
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
                        onClick={() => onNavigateModule('batches')}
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
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSaveProgram} className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
          {programFormError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
              <XCircle className="w-4 h-4 shrink-0" />
              <span>{programFormError}</span>
            </div>
          )}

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
                <select
                  value={programForm.category}
                  onChange={(e) => setProgramForm({ ...programForm, category: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                >
                  {PROGRAM_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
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
                placeholder="Describe what children learn, coaching methodology, and session flow..."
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

          {/* Section 2: Eligibility */}
          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#172B50]">
              2. Age & Skill Eligibility
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Minimum Age (yrs) *</label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  required
                  value={programForm.minAge}
                  onChange={(e) => {
                    const nextMin = Number(e.target.value || 1);
                    setProgramForm((prev) => ({
                      ...prev,
                      minAge: nextMin,
                      ageGroup: `${nextMin}-${prev.maxAge} yrs`,
                    }));
                  }}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Maximum Age (yrs) *</label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  required
                  value={programForm.maxAge}
                  onChange={(e) => {
                    const nextMax = Number(e.target.value || 1);
                    setProgramForm((prev) => ({
                      ...prev,
                      maxAge: nextMax,
                      ageGroup: `${prev.minAge}-${nextMax} yrs`,
                    }));
                  }}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Skill Level *</label>
                <select
                  value={programForm.skillLevel}
                  onChange={(e) => setProgramForm({ ...programForm, skillLevel: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                >
                  {SKILL_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                <select
                  value={programForm.programType}
                  onChange={(e) => setProgramForm({ ...programForm, programType: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                >
                  {PROGRAM_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Program Status *</label>
                <select
                  value={programForm.status}
                  onChange={(e) => setProgramForm({ ...programForm, status: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1.5">
                Available Academy Locations * (Only Active locations can be assigned)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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

      {/* Academy Locations Manager Modal */}
      <Modal
        isOpen={isLocationModalOpen}
        onClose={() => setIsLocationModalOpen(false)}
        title="Academy Locations Manager"
        subtitle="Add, edit, or deactivate centres. Deactivated locations cannot be assigned to new programs while preserving historical enrollments."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <form onSubmit={handleSaveLocation} className="bg-[#FFF4E8]/70 p-4 rounded-2xl border border-[#F5D5B8] space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold text-[#172B50]">
                {editingLocation ? `Edit Location: ${editingLocation.name}` : 'Add New Academy Location'}
              </h4>
              {editingLocation && (
                <button
                  type="button"
                  onClick={() => openLocationEditor(null)}
                  className="text-[11px] font-bold text-[#F4510B] hover:underline cursor-pointer"
                >
                  + Switch to Add New
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-[#172B50] mb-1">Location Name *</label>
                <input
                  type="text"
                  required
                  value={locationForm.name}
                  onChange={(e) => setLocationForm({ ...locationForm, name: e.target.value })}
                  placeholder="e.g., OMR Flagship"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-[#172B50]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#172B50] mb-1">City</label>
                <input
                  type="text"
                  value={locationForm.city}
                  onChange={(e) => setLocationForm({ ...locationForm, city: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-[#172B50]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#172B50] mb-1">Courts / Venues</label>
                <input
                  type="text"
                  value={locationForm.courts}
                  onChange={(e) => setLocationForm({ ...locationForm, courts: e.target.value })}
                  placeholder="Main Arena, Mat Zone"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-[#172B50]"
                />
              </div>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <input
                type="text"
                value={locationForm.address}
                onChange={(e) => setLocationForm({ ...locationForm, address: e.target.value })}
                placeholder="Centre street address / landmark..."
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-[#172B50]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:bg-orange-600 cursor-pointer shrink-0"
              >
                {editingLocation ? 'Update Location' : 'Add Location'}
              </button>
            </div>
          </form>

          {statusChange?.error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
              <XCircle className="w-4 h-4 shrink-0" />
              <span>{statusChange.error}</span>
            </div>
          )}

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {allLocations.map((loc) => {
              const isInactive = loc.status === 'Inactive';
              return (
                <div
                  key={loc.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border ${
                    isInactive ? 'bg-slate-50 border-slate-200 opacity-75' : 'bg-white border-slate-200'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold text-[#172B50]">{loc.name}</span>
                      <span className="text-[10px] font-semibold text-slate-500">({loc.city || 'Chennai'})</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isInactive ? 'bg-slate-200 text-slate-700' : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {loc.status || 'Active'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Venues: {(loc.courts || []).join(', ') || 'Main Arena'}
                    </p>
                  </div>
                  {statusChange?.id === loc.id ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      autoFocus
                      maxLength={500}
                      value={statusChange.reason}
                      onChange={(e) => setStatusChange({ ...statusChange, reason: e.target.value, error: '' })}
                      placeholder="Reason (saved in the audit log)"
                      className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-white text-[#172B50]"
                    />
                    <button
                      type="button"
                      onClick={confirmLocationStatus}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                        isInactive
                          ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                      }`}
                    >
                      {isInactive ? 'Confirm Activate' : 'Confirm Deactivate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusChange(null)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#FFF4E8] text-[#172B50] hover:bg-[#172B50] hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openLocationEditor(loc)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#FFF4E8] text-[#172B50] hover:bg-[#172B50] hover:text-white cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusChange({ id: loc.id, reason: '', error: '' })}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                        isInactive
                          ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                      }`}
                    >
                      {isInactive ? 'Activate' : 'Deactivate'}
                    </button>
                  </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </Modal>
    </div>
  );
}
