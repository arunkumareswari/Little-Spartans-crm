import React, { useCallback, useEffect, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import StudentProfileView from './StudentProfileView';
import { 
  GraduationCap, 
  Search, 
  Plus, 
  Eye, 
  Edit3,
  Shield, 
  AlertTriangle, 
  CheckCircle2, 
  Calendar,
  Clock, 
  MapPin,
  Users,
  User,
  UserCheck,
  UserX,
  Trash2,
  Settings,
  ChevronDown,
  Layers,
  X,
  Check,
  ArrowLeftRight,
  MoreVertical,
  MoreHorizontal
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import Modal from '../../components/common/Modal';
import { useKidsApi } from '../../features/people/useKidsApi';
import { closeKid, openKid, useOpenKidCode } from '../../features/people/useKidRoute';
import PageHeader from '../../components/common/PageHeader';
import { DateInput } from '../../components/common/DateTimeInputs';
import AppSelect from '../../components/common/AppSelect';
import KidAvatar from '../../components/common/KidAvatar';
import BatchCell from '../../components/common/BatchCell';
import { formatDisplayDate } from '../../services/enquiryFunnelService';
import PackFlow from './PackFlow';
import PlanPicker from '../../features/plans/PlanPicker';
import ExistingParent from './ExistingParent';
import { takeQuickAction } from '../../utils/quickAction';

export default function StudentManagement() {
  const [isMobileView, setIsMobileView] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  useEffect(() => {
    const onResize = () => setIsMobileView(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const { focusedRecord, setFocusedRecord } = useCrm();
  const api = useKidsApi();
  const students = api.students; // from the server: one row per kid
  const commonLocations = api.centers;

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('All');
  const [selectedProgram, setSelectedProgram] = useState('All');
  const [isAddOpen, setIsAddOpen] = useState(false);
  // The open profile: which kid is in the address, the list row first, then the full record (parent email, medical notes).
  const openKidCode = useOpenKidCode();
  const openRow = openKidCode ? (students || []).find((s) => s.id === openKidCode) || null : null;
  const [fullRecord, setFullRecord] = useState(null);
  const { loadProfile, loading: kidsLoading, loadError: kidsError } = api;
  useEffect(() => {
    if (!openRow) return undefined;
    let stale = false;
    loadProfile(openRow).then((full) => { if (!stale) setFullRecord(full); }, () => {});
    return () => { stale = true; };
    // The full record is read once per opened kid; the list row itself stays fresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRow?.uuid]);
  const [editingStudent, setEditingStudent] = useState(null);
  const [editOriginal, setEditOriginal] = useState(null);
  const [withdrawTarget, setWithdrawTarget] = useState(null);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [withdrawDate, setWithdrawDate] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionMenu, setActionMenu] = useState(null); // { student, left, top }

  useEffect(() => {
    if (!actionMenu) return undefined;
    const close = () => setActionMenu(null);
    const onDown = (e) => { if (!e.target.closest('.kid-row-menu')) close(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
    };
  }, [actionMenu]);

  const toggleActionMenu = (e, student) => {
    if (actionMenu?.student.id === student.id) {
      setActionMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const height = 170;
    const below = window.innerHeight - rect.bottom >= height;
    setActionMenu({ student, left: Math.max(12, rect.right - 208), top: below ? rect.bottom + 6 : Math.max(12, rect.top - height) });
  };
  const todayYmd = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

  // The edit form: the full record (parent email, medical notes) from the server.
  const openEdit = async (student) => {
    const full = await api.loadProfile(student).catch(() => student);
    setEditOriginal(full);
    setEditingStudent({ ...full });
  };

  useEffect(() => {
    if (focusedRecord?.type === 'student' && focusedRecord.id) {
      const target = (students || []).find((s) => s.id === focusedRecord.id);
      if (target) {
        openKid(target.id);
        setSearchTerm(target.id);
      }
      setFocusedRecord(null);
    }
  }, [focusedRecord, students, setFocusedRecord]);

  // Form states
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [batchId, setBatchId] = useState('');
  const [startDate, setStartDate] = useState(todayYmd);
  const [planId, setPlanId] = useState('');
  const [packTarget, setPackTarget] = useState(null); // the plan sale in progress (PackFlow)
  const closePack = useCallback(() => setPackTarget(null), []);
  const [gender, setGender] = useState('Male');
  const [program, setProgram] = useState('');
  const [center, setCenter] = useState('');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [medicalNote, setMedicalNote] = useState('');
  // K-23: shown only after the server says the kid is outside the program's age band.
  const [ageBand, setAgeBand] = useState(null); // { message, ageMonths, minAgeMonths, maxAgeMonths }
  const [ageBandReason, setAgeBandReason] = useState('');

  // Flexible Kid ID, Child, Parent, Mobile and Centre Search
  // Supports the full or partial kid code, child name, parent name, parent mobile number and centre name
  const filteredStudents = useMemo(() => {
    const rawQuery = searchTerm.trim().toLowerCase();
    const cleanQuery = rawQuery.replace(/[-\s]/g, '');
    const queryDigits = rawQuery.replace(/\D/g, '');

    return (students || []).filter((s) => {
      // 1. Location filter
      const matchesLocation = selectedLocation === 'All' || s.center === selectedLocation;
      if (!matchesLocation) return false;

      // 2. Program filter
      const matchesProgram = selectedProgram === 'All' || s.program === selectedProgram;
      if (!matchesProgram) return false;

      // 3. Search query
      if (!rawQuery) return true;

      const sId = (s.id || '').toLowerCase();
      const sIdClean = sId.replace(/[-\s]/g, '');
      const sName = (s.name || '').toLowerCase();
      const sParentName = (s.parentName || '').toLowerCase();
      const sPhone = (s.parentPhone || '');
      const sPhoneDigits = sPhone.replace(/\D/g, '');
      // The centre name from the API (current.center.name). Centres are data: no hard-coded centre codes here.
      const sCenter = (s.center || '').toLowerCase();

      // Check full or partial kid code (e.g. "LS-KID-26001", "26001", "001")
      const matchesId =
        sId.includes(rawQuery) ||
        (cleanQuery && sIdClean.includes(cleanQuery));

      // Check child name
      const matchesChildName =
        sName.includes(rawQuery) ||
        (cleanQuery && sName.replace(/[-\s]/g, '').includes(cleanQuery));

      // Check parent name
      const matchesParentName = sParentName.includes(rawQuery);

      // Check parent mobile number
      const matchesPhone =
        sPhone.toLowerCase().includes(rawQuery) ||
        (queryDigits.length >= 3 && sPhoneDigits.includes(queryDigits));

      // Check location name
      const matchesCenter = sCenter.includes(rawQuery);

      return matchesId || matchesChildName || matchesParentName || matchesPhone || matchesCenter;
    });
  }, [students, searchTerm, selectedLocation, selectedProgram]);

  const handleOpenAddModal = () => {
    api.refreshBatches(); // a batch created a moment ago must be listed
    setCenter(selectedLocation !== 'All' ? selectedLocation : commonLocations[0]?.name || '');
    setProgram(selectedProgram !== 'All' ? selectedProgram : api.programs[0]?.name || '');
    setBatchId('');
    setStartDate(todayYmd);
    setPlanId('');
    setAgeBand(null);
    setAgeBandReason('');
    setIsAddOpen(true);
  };

  // Dashboard quick action: arrive with the form open.
  useEffect(() => {
    const asked = takeQuickAction('kid:enrol');
    if (!asked) return;
    handleOpenAddModal();
    if (asked.phone) setParentPhone(asked.phone);
    if (asked.parentName) setParentName(asked.parentName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Batches that fit the chosen centre and program
  const batchChoices = useMemo(
    () => api.batches.filter((b) => b.center === center && b.program === program),
    [api.batches, center, program],
  );

  const handleAddStudent = async (e) => {
    e.preventDefault();
    if (!name.trim() || !parentName.trim() || busy) return;
    setBusy(true);
    const result = await api.addStudent({
      name: name.trim(), dob, gender, parentName: parentName.trim(), parentPhone, parentEmail, medicalNote, batchId, startDate, planId,
      ageBandOverrideReason: ageBand ? ageBandReason : '',
    });
    setBusy(false);
    if (result.ageBand) {
      setAgeBand(result.ageBand);
      return;
    }
    if (!result.kid) return;
    setIsAddOpen(false);
    if (result.kid.enrolments?.[0]) setPackTarget({ kid: result.kid, pack: result.kid.enrolments[0] });
    setAgeBand(null);
    setAgeBandReason('');
    setName('');
    setDob('');
    setParentName('');
    setParentPhone('');
    setParentEmail('');
    setMedicalNote('');
  };

  const handleWithdraw = async (e) => {
    e.preventDefault();
    if (!withdrawTarget || busy) return;
    setBusy(true);
    const ok = await api.withdrawStudent(withdrawTarget, { reason: withdrawReason.trim(), effectiveDate: withdrawDate });
    setBusy(false);
    if (ok) setWithdrawTarget(null);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const ok = await api.saveStudent(editOriginal, editingStudent);
    setBusy(false);
    if (ok) setEditingStudent(null);
  };

  // Dynamic Student and Location Counting Logic
  const totalKids = (students || []).length;
  const activeKids = useMemo(() => {
    return (students || []).filter(
      (s) => (s.status || 'Active').toLowerCase() === 'active'
    ).length;
  }, [students]);

  // Everything that is not Active: Ended, Withdrawn and Not enrolled, so Active + Inactive = Total.
  const inactiveKids = totalKids - activeKids;

  const locationsCount = useMemo(() => {
    return (
      commonLocations.length ||
      Array.from(new Set((students || []).map((s) => s.center).filter(Boolean))).length
    );
  }, [commonLocations, students]);

  if (openRow) {
    const full = fullRecord?.uuid === openRow.uuid ? fullRecord : null;
    return <StudentProfileView key={openRow.uuid} student={full ? { ...full, status: openRow.status } : openRow} onBack={closeKid} />;
  }
  if (openKidCode) {
    return (
      <div className="space-y-6">
        <PageHeader title="Kid Profile" />
        <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs p-8 text-center text-sm text-[#172B50]/70 space-y-4">
          <p>{kidsLoading ? 'Loading the profile...' : kidsError ? `Could not load: ${kidsError.message}` : `No kid with the ID ${openKidCode}.`}</p>
          {!kidsLoading && (
            <button type="button" onClick={closeKid} className="px-4 py-2 rounded-xl bg-[#F4510B] text-white text-sm font-bold hover:bg-[#d94103] cursor-pointer">Back to Kids</button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PackFlow target={packTarget} onClose={closePack} />
      {/* 1. Dynamic Student KPI Cards & Filters, straight on the page */}
      <div className="space-y-4">
        {/* Top Row: 4 Dynamic KPI Cards */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 relative z-10">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 flex-1">
            {/* Card 1 – Total Kids */}
            <div className="bg-[#FFF4E8] border border-[#F4510B25] flex items-center gap-3 shadow-2xs rounded-2xl p-4 h-[98px] overflow-hidden">
              <div className="w-11 h-11 rounded-xl bg-[#F4510B18] text-[#F4510B] flex items-center justify-center shrink-0">
                <Users className="w-4 h-4 text-[#F4510B]" />
              </div>
              <div>
                <div className="text-[11px] font-bold text-[#172B50]/70 whitespace-nowrap">Total Kids</div>
                <div className="text-2xl font-black text-[#172B50] leading-none tracking-tight mt-0.5">
                  {totalKids}
                </div>
              </div>
            </div>

            {/* Card 2 – Active Kids */}
            <div className="bg-[#F0FDF4] border border-[#16A34A20] flex items-center gap-3 shadow-2xs rounded-2xl p-4 h-[98px] overflow-hidden">
              <div className="w-11 h-11 rounded-xl bg-[#16A34A18] text-[#16A34A] flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4 text-[#16A34A]" />
              </div>
              <div>
                <div className="text-[11px] font-bold text-[#172B50]/70 whitespace-nowrap">Active Kids</div>
                <div className="text-2xl font-black text-[#172B50] leading-none tracking-tight mt-0.5">
                  {activeKids}
                </div>
              </div>
            </div>

            {/* Card 3 – Inactive Kids */}
            <div className="bg-[#FFF1F2] border border-[#E11D4820] flex items-center gap-3 shadow-2xs rounded-2xl p-4 h-[98px] overflow-hidden">
              <div className="w-11 h-11 rounded-xl bg-[#E11D4818] text-[#E11D48] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4 text-[#E11D48]" />
              </div>
              <div>
                <div className="text-[11px] font-bold text-[#172B50]/70 whitespace-nowrap">Inactive Kids</div>
                <div className="text-2xl font-black text-[#172B50] leading-none tracking-tight mt-0.5">
                  {inactiveKids}
                </div>
              </div>
            </div>

            {/* Card 4 – Locations */}
            <div className="bg-[#F0F7FF] border border-[#0284C720] flex items-center gap-3 shadow-2xs rounded-2xl p-4 h-[98px] overflow-hidden">
              <div className="w-11 h-11 rounded-xl bg-[#0284C718] text-[#0284C7] flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4 text-[#0284C7]" />
              </div>
              <div>
                <div className="text-[11px] font-bold text-[#172B50]/70 whitespace-nowrap">Locations</div>
                <div className="text-2xl font-black text-[#172B50] leading-none tracking-tight mt-0.5">
                  {locationsCount}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Second Row: Search and Filters Container */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 relative z-10">
          {/* Search Input */}
          <div className="relative flex-1 max-w-lg">
            <Search className="w-4 h-4 text-[#172B50]/40 absolute left-3.5 top-3 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by Kid ID (e.g. LS-KID-26001), kid name, or parent..."
              className="w-full pl-10 pr-8 py-2.5 text-xs font-medium bg-white text-[#172B50] placeholder-[#172B5060] border border-[#172B5018] rounded-2xl shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#F4510B20] focus:border-[#F4510B] transition-all"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-2.5 text-[#172B50]/40 hover:text-[#172B50] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Filter Dropdowns */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Location Filter */}
            <div className="flex items-center gap-2">
              <div className="relative inline-flex items-center">
                <AppSelect
                  aria-label="Filter kids by location"
                  value={selectedLocation}
                  onChange={(e) => setSelectedLocation(e.target.value)}
                  className="pl-3.5 pr-8 py-2 text-xs font-bold bg-white text-[#172B50] border border-[#172B5018] rounded-2xl shadow-2xs hover:border-[#F4510B50] focus:outline-none focus:border-[#F4510B] cursor-pointer appearance-none transition-all"
                >
                  <option value="All">All Locations ({(students || []).length})</option>
                  {commonLocations.map((loc) => (
                    <option key={loc.id} value={loc.name}>
                      {loc.name} ({(students || []).filter((s) => s.center === loc.name).length})
                    </option>
                  ))}
                </AppSelect>
                <ChevronDown className="w-3.5 h-3.5 text-[#172B50]/50 absolute right-2.5 pointer-events-none" />
              </div>
            </div>

            {/* Program Filter */}
            <div className="flex items-center gap-2">
              <div className="relative inline-flex items-center">
                <AppSelect
                  aria-label="Filter kids by program"
                  value={selectedProgram}
                  onChange={(e) => setSelectedProgram(e.target.value)}
                  className="pl-3.5 pr-8 py-2 text-xs font-bold bg-white text-[#172B50] border border-[#172B5018] rounded-2xl shadow-2xs hover:border-[#F4510B50] focus:outline-none focus:border-[#F4510B] cursor-pointer appearance-none transition-all"
                >
                  <option value="All">All Programs</option>
                  {api.programs.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </AppSelect>
                <ChevronDown className="w-3.5 h-3.5 text-[#172B50]/50 absolute right-2.5 pointer-events-none" />
              </div>
            </div>

            <button
              type="button"
              onClick={handleOpenAddModal}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#F4510B] hover:bg-[#d94103] active:scale-95 text-white text-xs font-bold rounded-full shadow-[0_4px_14px_rgba(244,81,11,0.35)] transition-all cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4 text-white stroke-[2.5]" />
              <span>Enrol Kid</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Students Table Container */}
      <div className="bg-white rounded-3xl border border-[#172B5015] shadow-sm overflow-hidden relative">
        {isMobileView ? (
        <div className="sm:hidden">
          <div className="bg-[#FFF9F5] border-b border-[#172B5010] px-3 py-2.5 grid grid-cols-12 items-center text-[10px] font-black uppercase tracking-wider text-[#172B50]">
            <div className="col-span-6">KID NAME</div>
            <div className="col-span-2 text-center">AGE</div>
            <div className="col-span-4 pl-2">PROGRAM</div>
          </div>
          {filteredStudents.length > 0 && (
            <div className="divide-y divide-[#172B5010]">
              {filteredStudents.map((student) => (
                <div
                  key={student.id}
                  className="px-3 py-3 grid grid-cols-12 items-center gap-1.5 hover:bg-[#FFF4E8]/35 transition-colors"
                >
                  <div className="col-span-6 flex items-start gap-2.5 min-w-0">
                    <KidAvatar student={student} size="w-9 h-9" />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => openKid(student.id)}
                        className="font-extrabold text-[#172B50] hover:text-[#F4510B] text-xs leading-tight text-left truncate block w-full cursor-pointer"
                      >
                        {student.name}
                      </button>
                      <span className="text-[10.5px] font-bold text-[#F4510B] block mt-0.5 truncate">
                        {student.unifiedJourneyId || student.id}
                      </span>
                      <span className="text-[10.5px] text-[#172B50]/75 block truncate">
                        {student.program}
                      </span>
                      {(student.center || student.location) && (
                        <span className="text-[10px] text-[#172B50]/65 flex items-center gap-1 mt-0.5 truncate">
                          <MapPin className="w-3 h-3 text-[#172B50]/50 shrink-0" />
                          <span className="truncate">{student.center || student.location}</span>
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="col-span-2 text-center text-xs font-semibold text-[#172B50] whitespace-nowrap">
                    {student.age} yrs
                  </div>
                  <div className="col-span-4 pl-2 flex items-center justify-between gap-1 min-w-0">
                    <span className="text-[11px] font-bold text-[#172B50] leading-tight line-clamp-2">
                      {student.program}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        setActionMenu({
                          student,
                          top: Math.min(window.innerHeight - 180, rect.bottom + 4),
                          left: Math.max(8, rect.right - 208),
                        });
                      }}
                      className="p-1 rounded-lg hover:bg-[#172B500D] text-[#172B50]/70 shrink-0 cursor-pointer"
                      aria-label="Student actions"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        ) : (
        <div className={`hidden sm:block overflow-x-auto ${filteredStudents.length === 0 ? '' : 'min-h-[360px] pb-28'}`}>
          <table className="w-full min-w-[820px] sm:min-w-full text-left text-xs">
            <thead>
              <tr className="bg-[#FFF4E8] text-[#172B50] border-b border-[#172B5012]">
                <th className="py-4 px-3 first:pl-5 last:pr-5 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-[#F4510B]" />
                    <span className="font-extrabold text-[#172B50] text-[11px] uppercase tracking-wider">
                      Kid Name
                    </span>
                  </div>
                </th>
                <th className="py-4 px-3 first:pl-5 last:pr-5 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#F4510B]" />
                    <span className="font-extrabold text-[#172B50] text-[11px] uppercase tracking-wider">
                      Age
                    </span>
                  </div>
                </th>
                <th className="py-4 px-3 first:pl-5 last:pr-5 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#F4510B]" />
                    <span className="font-extrabold text-[#172B50] text-[11px] uppercase tracking-wider">
                      Program
                    </span>
                  </div>
                </th>
                <th className="py-4 px-3 first:pl-5 last:pr-5 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#F4510B]" />
                    <span className="font-extrabold text-[#172B50] text-[11px] uppercase tracking-wider">
                      Batch
                    </span>
                  </div>
                </th>
                <th className="py-4 px-3 first:pl-5 last:pr-5 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#F4510B]" />
                    <span className="font-extrabold text-[#172B50] text-[11px] uppercase tracking-wider">
                      Classes Left
                    </span>
                  </div>
                </th>
                <th className="py-4 px-3 first:pl-5 last:pr-5 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#F4510B]" />
                    <span className="font-extrabold text-[#172B50] text-[11px] uppercase tracking-wider">
                      Due Date
                    </span>
                  </div>
                </th>
                <th className="py-4 px-3 first:pl-5 last:pr-5 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#F4510B]" />
                    <span className="font-extrabold text-[#172B50] text-[11px] uppercase tracking-wider">
                      Location
                    </span>
                  </div>
                </th>
                <th className="py-4 px-3 first:pl-5 last:pr-5 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#F4510B]" />
                    <span className="font-extrabold text-[#172B50] text-[11px] uppercase tracking-wider">
                      Parent Name
                    </span>
                  </div>
                </th>
                <th className="py-4 px-3 first:pl-5 last:pr-5 whitespace-nowrap text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    <Settings className="w-4 h-4 text-[#F4510B]" />
                    <span className="font-extrabold text-[#172B50] text-[11px] uppercase tracking-wider">
                      Actions
                    </span>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#172B5010]">
              {false ? (
                <tr>
                  <td colSpan="9" className="py-16 sm:py-20 px-4 text-center relative overflow-hidden">
                    {/* Faint watermark of running kid athletes on the right */}
                    <div className="absolute right-6 bottom-4 opacity-15 pointer-events-none select-none hidden sm:block">
                      <svg className="w-36 h-28 text-[#F4510B]" viewBox="0 0 160 120" fill="currentColor">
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

                    <div className="flex flex-col items-center justify-center max-w-lg mx-auto relative z-10">
                      {/* Sports-themed clipboard & checklist graphic */}
                      <div className="relative w-28 h-28 flex items-center justify-center mb-4">
                        <div className="absolute inset-0 bg-[#FFF5ED] rounded-full blur-[1px] transform scale-95" />
                        <svg 
                          className="w-20 h-20 relative z-10 text-[#F4510B]" 
                          viewBox="0 0 80 80" 
                          fill="none" 
                          stroke="currentColor" 
                          xmlns="http://www.w3.org/2000/svg"
                        >
                          <path d="M55 12L60 8" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />
                          <path d="M63 19L68 17" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />
                          <path d="M59 26L64 27" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />
                          <rect 
                            x="22" 
                            y="18" 
                            width="33" 
                            height="43" 
                            rx="6" 
                            stroke="#F4510B" 
                            strokeWidth="2.5" 
                            fill="#FFFFFF" 
                          />
                          <path 
                            d="M31 18V15C31 13.3431 32.3431 12 34 12H43C44.6569 12 46 13.3431 46 15V18" 
                            stroke="#F4510B" 
                            strokeWidth="2.5" 
                            strokeLinecap="round" 
                          />
                          <circle cx="38.5" cy="15" r="1.5" fill="#F4510B" />
                          <path d="M28 29L30.5 31.5L34 28" stroke="#F4510B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          <line x1="37" y1="29.5" x2="47" y2="29.5" stroke="#F4510B" strokeWidth="2" strokeLinecap="round" />
                          <path d="M28 38L30.5 40.5L34 37" stroke="#F4510B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          <line x1="37" y1="38.5" x2="44" y2="38.5" stroke="#F4510B" strokeWidth="2" strokeLinecap="round" />
                          <path d="M28 47L30.5 49.5L34 46" stroke="#F4510B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          <line x1="37" y1="47.5" x2="42" y2="47.5" stroke="#F4510B" strokeWidth="2" strokeLinecap="round" />
                          <circle 
                            cx="47" 
                            cy="48" 
                            r="8" 
                            stroke="#F4510B" 
                            strokeWidth="2.5" 
                            fill="#FFFFFF" 
                          />
                          <line 
                            x1="53" 
                            y1="54" 
                            x2="60" 
                            y2="61" 
                            stroke="#F4510B" 
                            strokeWidth="2.5" 
                            strokeLinecap="round" 
                          />
                        </svg>
                      </div>

                      {/* Heading */}
                      <h3 className="text-xl font-black text-[#172B50] tracking-tight mb-1.5">
                        No kids found
                      </h3>

                      {/* Supporting text */}
                      <p className="text-xs sm:text-sm text-[#172B50]/70 max-w-md mx-auto mb-6 leading-relaxed">
                        No kids found matching your criteria.
                      </p>

                      {/* CTA Button */}
                      <button
                        type="button"
                        onClick={handleOpenAddModal}
                        className="inline-flex items-center gap-1.5 px-6 py-2.5 bg-[#F4510B] hover:bg-[#d94103] active:scale-95 text-white text-xs sm:text-sm font-bold rounded-full shadow-[0_4px_14px_rgba(244,81,11,0.35)] transition-all cursor-pointer"
                      >
                        <Plus className="w-4 h-4 text-white stroke-[2.5]" />
                        <span>Enrol Kid</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => (
                  <tr key={student.id} className="hover:bg-[#FFF4E8]/35 transition-colors">
                    {/* 1. Kid Name and ID */}
                    <td className="py-3.5 px-3 first:pl-5 last:pr-5">
                      <div className="flex items-center gap-3">
                        <KidAvatar student={student} size="w-10 h-10" />
                        <div>
                          <button
                            type="button"
                            onClick={() => openKid(student.id)}
                            className="font-extrabold text-[#172B50] hover:text-[#F4510B] text-sm block leading-tight text-left whitespace-nowrap cursor-pointer transition-colors"
                          >
                            {student.name}
                          </button>
                          <span className="text-[11px] font-bold text-[#F4510B] block mt-0.5 whitespace-nowrap">
                            {student.unifiedJourneyId || student.id}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* 2. Age */}
                    <td className="py-3.5 px-3 first:pl-5 last:pr-5 whitespace-nowrap">
                      <span className="font-semibold text-[#172B50]">{student.age} yrs</span>
                    </td>

                    {/* 3. Program */}
                    <td className="py-3.5 px-3 first:pl-5 last:pr-5">
                      <span className="font-bold text-[#172B50] block">{student.program}</span>
                    </td>

                    {/* 4. Batch */}
                    <td className="py-3.5 px-3 first:pl-5 last:pr-5">
                      <BatchCell name={student.batchName} days={api.batches.find((b) => b.id === student.batchId)?.days} />
                    </td>

                    {/* 5. Classes Left */}
                    <td className="py-3.5 px-3 first:pl-5 last:pr-5 whitespace-nowrap">
                      {student.phase === 'RUNNING' && student.sessionsLeft !== null ? (
                        <span className="font-bold text-[#172B50]">
                          {student.sessionsLeft} {student.sessionsLeft === 1 ? 'class' : 'classes'}
                        </span>
                      ) : student.phase === 'ENDED' ? (
                        <>
                          <span className="font-bold text-rose-700 block">Plan ended</span>
                          {student.canRenew && <span className="text-[10px] font-semibold text-rose-700 block mt-0.5">Renew to continue classes</span>}
                        </>
                      ) : (
                        <span className="text-[#172B50]/40">-</span>
                      )}
                    </td>

                    {/* 6. Due Date: the day the plan ends */}
                    <td className="py-3.5 px-3 first:pl-5 last:pr-5 whitespace-nowrap">
                      {student.endDate && (student.phase === 'RUNNING' || student.phase === 'ENDED') ? (
                        <span className={`font-semibold ${student.phase === 'ENDED' ? 'text-rose-700' : 'text-[#172B50]'}`}>
                          {formatDisplayDate(student.endDate)}
                        </span>
                      ) : (
                        <span className="text-[#172B50]/40">-</span>
                      )}
                    </td>

                    {/* 7. Location */}
                    <td className="py-3.5 px-3 first:pl-5 last:pr-5 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F4510B]">
                        <MapPin className="w-3.5 h-3.5 text-[#F4510B]" />
                        <span>{student.center}</span>
                      </span>
                    </td>

                    {/* 8. Parent Name */}
                    <td className="py-3.5 px-3 first:pl-5 last:pr-5">
                      <span className="font-bold text-[#172B50] block">{student.parentName || 'Guardian'}</span>
                    </td>

                    {/* 9. Actions */}
                    <td className="py-3.5 px-3 first:pl-5 last:pr-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        aria-label={`Actions for ${student.name}`}
                        aria-expanded={actionMenu?.student.id === student.id}
                        onClick={(e) => toggleActionMenu(e, student)}
                        className="kid-row-menu w-8 h-8 rounded-full inline-flex items-center justify-center bg-[#FFF4E8] hover:bg-[#F4510B] text-[#172B50] hover:text-white border border-[#172B5015] transition-colors cursor-pointer"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        )}
        {filteredStudents.length === 0 && (
          <div className="py-12 px-4 text-center border-t border-[#172B500C]">
            <div className="max-w-md mx-auto flex flex-col items-center">
              <div className="w-20 h-20 rounded-full bg-[#FFF5ED] flex items-center justify-center mb-4">
                <svg viewBox="0 0 80 80" className="w-12 h-12" fill="none">
                  <rect x="20" y="16" width="32" height="42" rx="4" stroke="#F4510B" strokeWidth="2.5" fill="#FFFFFF" />
                  <rect x="28" y="12" width="16" height="8" rx="2" stroke="#F4510B" strokeWidth="2.5" fill="#FFF5ED" />
                  <line x1="27" y1="29" x2="45" y2="29" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="27" y1="37" x2="41" y2="37" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />
                  <line x1="27" y1="45" x2="36" y2="45" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />
                  <circle cx="48" cy="48" r="9" fill="#FFF5ED" stroke="#F4510B" strokeWidth="2.5" />
                  <line x1="54" y1="54" x2="60" y2="61" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />
                </svg>
              </div>
              <h3 className="text-xl font-black text-[#172B50] tracking-tight mb-1.5">
                No kids found
              </h3>
              <p className="text-xs sm:text-sm text-[#172B50]/70 max-w-md mx-auto mb-6 leading-relaxed">
                No kids found matching your criteria.
              </p>
              <button
                type="button"
                onClick={handleOpenAddModal}
                className="inline-flex items-center gap-1.5 px-6 py-2.5 bg-[#F4510B] hover:bg-[#d94103] active:scale-95 text-white text-xs sm:text-sm font-bold rounded-full shadow-[0_4px_14px_rgba(244,81,11,0.35)] transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4 text-white stroke-[2.5]" />
                <span>Enrol Kid</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Row menu, in <body> so the table cannot cut it off */}
      {actionMenu && createPortal(
        <div
          className="kid-row-menu fixed z-[70] w-52 bg-white rounded-2xl border border-[#172B5018] shadow-xl py-1.5"
          style={{ top: actionMenu.top, left: actionMenu.left }}
        >
          <button
            type="button"
            onClick={() => { setActionMenu(null); openKid(actionMenu.student.id); }}
            className="w-full text-left px-3.5 py-2.5 text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B]"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>View Profile</span>
          </button>
          <button
            type="button"
            onClick={() => { setActionMenu(null); openEdit(actionMenu.student); }}
            className="w-full text-left px-3.5 py-2.5 text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B]"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit Kid</span>
          </button>
          {actionMenu.student.status !== 'Withdrawn' && (
            <button
              type="button"
              onClick={() => {
                setActionMenu(null);
                setWithdrawTarget(actionMenu.student);
                setWithdrawReason('');
                setWithdrawDate(todayYmd);
              }}
              className="w-full text-left px-3.5 py-2.5 text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer text-rose-700 hover:bg-rose-50 border-t border-slate-100"
            >
              <UserX className="w-3.5 h-3.5" />
              <span>Withdraw Kid</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => { setDeleteTarget(actionMenu.student); setDeleteReason(''); setActionMenu(null); }}
            className="w-full text-left px-3.5 py-2.5 text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer text-rose-700 hover:bg-rose-50 border-t border-slate-100"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete Kid</span>
          </button>
        </div>,
        document.body,
      )}

      {/* Add Student Modal */}
      <Modal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        title="Enrol Kid"
        subtitle="Fill in complete kid and parent profile details"
      >
        <form onSubmit={handleAddStudent} className="space-y-3.5">
          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1">Kid Full Name *</label>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Samarth Reddy" className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Date of Birth *</label>
              <DateInput required max={todayYmd} value={dob} onChange={(e) => setDob(e.target.value)} className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Gender</label>
              <AppSelect value={gender} onChange={(e) => setGender(e.target.value)} className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none">
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </AppSelect>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Sport Program *</label>
              <AppSelect value={program} onChange={(e) => { setProgram(e.target.value); setBatchId(''); }} className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none">
                {api.programs.map((p) => (
                  <option key={p.id} value={p.name}>{p.name}</option>
                ))}
              </AppSelect>
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Academy Center *</label>
              <AppSelect value={center} onChange={(e) => { setCenter(e.target.value); setBatchId(''); }} className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none">
                {commonLocations.map((loc) => (
                  <option key={loc.id} value={loc.name}>{loc.name}</option>
                ))}
              </AppSelect>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Training Batch *</label>
              <AppSelect required value={batchId} onChange={(e) => setBatchId(e.target.value)} className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none">
                <option value="">{batchChoices.length ? 'Choose a batch' : 'No active batch here'}</option>
                {batchChoices.map((b) => (
                  <option key={b.id} value={b.id}>{b.name} • {b.schedule}</option>
                ))}
              </AppSelect>
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Start Date *</label>
              <DateInput required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
            </div>
          </div>
          <PlanPicker program={program} value={planId} onChange={setPlanId} batchId={batchId} startDate={startDate} dob={dob} className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
          {batchChoices.length === 0 && (
            <p className="text-[11px] text-[#172B50]/60 -mt-2">There is no active batch for this centre and program yet. Create one in Programs &amp; Batches first.</p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Parent / Guardian Name *</label>
              <input type="text" required value={parentName} onChange={(e) => setParentName(e.target.value)} placeholder="Parent's Name" className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Parent Phone Number *</label>
              <input type="tel" required value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} placeholder="+91 99..." className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
              <ExistingParent phone={parentPhone} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Parent Email</label>
              <input type="email" value={parentEmail} onChange={(e) => setParentEmail(e.target.value)} placeholder="optional" className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Medical / Health Notes</label>
              <input type="text" value={medicalNote} onChange={(e) => setMedicalNote(e.target.value)} placeholder="e.g. Allergies, asthma..." className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
            </div>
          </div>

          {ageBand && (
            <div>
              <p className="text-[11px] font-bold text-rose-700 mb-1.5">
                {ageBand.message}
                {ageBand.ageMonths !== undefined && ` (Age ${ageBand.ageMonths} months; band ${ageBand.minAgeMonths}–${ageBand.maxAgeMonths} months)`}
              </p>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Reason for enrolling outside the age band *</label>
              <input type="text" value={ageBandReason} maxLength={300} onChange={(e) => setAgeBandReason(e.target.value)} className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
            </div>
          )}

          <div className="pt-3 border-t border-[#172B5015] flex items-center justify-end gap-2">
            <button type="button" onClick={() => setIsAddOpen(false)} className="px-4 py-2 text-xs font-semibold text-[#172B50] hover:bg-[#FFF4E8] rounded-xl">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="px-5 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 active:scale-95 transition-all disabled:opacity-60">
              {busy ? 'Saving...' : 'Confirm Enrollment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Student Modal */}
      <Modal
        isOpen={Boolean(editingStudent)}
        onClose={() => setEditingStudent(null)}
        title={editingStudent ? `Edit Kid: ${editingStudent.unifiedJourneyId || editingStudent.id}` : 'Edit Kid'}
        subtitle="Update the kid and guardian details. Program, centre and batch change through enrolment."
      >
        {editingStudent && (
          <form onSubmit={handleSaveEdit} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Kid Name *</label>
                <input type="text" required value={editingStudent.name || ''} onChange={(e) => setEditingStudent({ ...editingStudent, name: e.target.value })} className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
              </div>
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Status</label>
                <input type="text" readOnly value={editingStudent.status || 'Active'} className="w-full px-3 py-2 text-xs bg-slate-50 text-[#172B50]/70 border border-[#172B5015] rounded-xl" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Date of Birth</label>
                <DateInput max={todayYmd} value={editingStudent.dob || ''} onChange={(e) => setEditingStudent({ ...editingStudent, dob: e.target.value })} className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
              </div>
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Gender</label>
                <AppSelect value={editingStudent.gender || 'Male'} onChange={(e) => setEditingStudent({ ...editingStudent, gender: e.target.value })} className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none">
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </AppSelect>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Academy Location</label>
                <input type="text" readOnly value={editingStudent.center || ''} className="w-full px-3 py-2 text-xs bg-slate-50 text-[#172B50]/70 border border-[#172B5015] rounded-xl" />
              </div>
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Sports Program</label>
                <input type="text" readOnly value={editingStudent.program || ''} className="w-full px-3 py-2 text-xs bg-slate-50 text-[#172B50]/70 border border-[#172B5015] rounded-xl" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Parent Name</label>
                <input type="text" value={editingStudent.parentName || ''} onChange={(e) => setEditingStudent({ ...editingStudent, parentName: e.target.value })} className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
              </div>
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Parent Phone (login number)</label>
                <input type="tel" readOnly value={editingStudent.parentPhone || ''} className="w-full px-3 py-2 text-xs bg-slate-50 text-[#172B50]/70 border border-[#172B5015] rounded-xl" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Parent Email</label>
                <input type="email" value={editingStudent.parentEmail || ''} onChange={(e) => setEditingStudent({ ...editingStudent, parentEmail: e.target.value })} className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
              </div>
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Medical / Health Notes</label>
                <input
                  type="text"
                  disabled={editingStudent.medicalLocked}
                  value={editingStudent.medicalNote || ''}
                  placeholder={editingStudent.medicalLocked ? 'Needs medical access' : ''}
                  onChange={(e) => setEditingStudent({ ...editingStudent, medicalNote: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#172B5015] flex justify-end gap-2">
              <button type="button" onClick={() => setEditingStudent(null)} className="px-4 py-2 text-xs font-semibold text-[#172B50] hover:bg-[#FFF4E8] rounded-xl cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="px-5 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl cursor-pointer disabled:opacity-60">
                {busy ? 'Saving...' : 'Save Kid'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete: only for a kid added by mistake. The server refuses one with payments or attendance. */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={deleteTarget ? `Delete ${deleteTarget.name}?` : 'Delete'}
        subtitle="The kid and their plan are removed for good. This cannot be undone. A kid with payments or attendance cannot be deleted."
      >
        {deleteTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (await api.removeStudent(deleteTarget, deleteReason.trim())) setDeleteTarget(null);
            }}
            className="space-y-3.5"
          >
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Reason *</label>
              <textarea required minLength={3} rows={3} value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} placeholder="e.g. Added by mistake" className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
            </div>
            <div className="pt-3 border-t border-[#172B5015] flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 text-xs font-semibold text-[#172B50] hover:bg-[#FFF4E8] rounded-xl cursor-pointer">Keep kid</button>
              <button type="submit" className="px-5 py-2 text-xs font-bold bg-[#E11D48] text-white rounded-xl cursor-pointer">Delete permanently</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Withdraw: a kid's history is kept; the enrolment ends with a reason (kept in the audit log) */}
      <Modal
        isOpen={Boolean(withdrawTarget)}
        onClose={() => !busy && setWithdrawTarget(null)}
        title={withdrawTarget ? `Withdraw ${withdrawTarget.name}?` : 'Withdraw'}
        subtitle="The enrolment ends on the date you choose. The record and history are kept."
      >
        {withdrawTarget && (
          <form onSubmit={handleWithdraw} className="space-y-3.5">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Reason *</label>
              <textarea required minLength={3} rows={3} value={withdrawReason} onChange={(e) => setWithdrawReason(e.target.value)} placeholder="e.g. Family relocated" className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Effective date *</label>
              <DateInput required value={withdrawDate} onChange={(e) => setWithdrawDate(e.target.value)} className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none" />
            </div>
            <div className="pt-3 border-t border-[#172B5015] flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setWithdrawTarget(null)} className="px-4 py-2 text-xs font-semibold text-[#172B50] hover:bg-[#FFF4E8] rounded-xl cursor-pointer">
                Keep enrolled
              </button>
              <button type="submit" disabled={busy} className="px-5 py-2 text-xs font-bold bg-[#E11D48] text-white rounded-xl cursor-pointer disabled:opacity-60">
                {busy ? 'Saving...' : 'Withdraw'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
