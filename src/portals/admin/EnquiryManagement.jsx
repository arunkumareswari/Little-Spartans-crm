import React, { useMemo, useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Plus,
  CheckCircle2,
  Calendar,
  ArrowRight,
  MapPin,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Info,
  Eye,
  Edit3,
  UserPlus,
  User,
  Users,
  AlertCircle,
  TrendingUp,
  GraduationCap,
  Filter,
  Layers,
  X,
  MoreHorizontal,
  Phone,
  Mail,
  MessageSquare,
  UploadCloud,
  Link2,
  RotateCw,
  Clock,
  Zap,
  XCircle,
  RefreshCw,
  PlayCircle,
  BarChart2,
  LayoutGrid,
  FileText,
  SlidersHorizontal,
  Download,
  Check,
  ArrowUpDown,
  UserCheck,
  Sparkles,
  Inbox,
  Share2,
  History,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import { useCrm } from '../../context/CrmContext';
import { useEnquiryApi, useLeadActivities } from '../../features/enquiries/useEnquiryApi';
import DemoSlotPicker, { clockLabel } from '../../features/enquiries/DemoSlotPicker';
import FilterSelect from '../../components/common/FilterSelect';
import CompactKpiCard from '../../components/common/CompactKpiCard';
import { ageBandProblem, childAgeMonths, programFits, programsFor, resolveRefs } from '../../features/enquiries/enquiryAdapter';
import Modal from '../../components/common/Modal';
import EnquiryLiveCalendarFilter, { getDateFilterBounds } from '../../components/common/EnquiryLiveCalendarFilter';
import { getCommonLocations, filterEnquiries } from '../../services/locationService';
import {
  calculateAgeFromDob,
  findExistingParent,
  validateEnquiryForEnrollment,
} from '../../services/enrollmentService';
import {
  ENQUIRY_SOURCES,
  ENQUIRY_SOURCE_CONFIG,
  DEMO_STATUSES,
} from '../../services/demoService';
import { csvLine } from '../../features/reports/exportOptions';
import {
  LEAD_STATUS,
  STATUS_COLORS,
  calculateDaysSince,
  formatDisplayDate,
  statusLabel,
  resolveLeadStatus,
  calculateLeadKPIs,
  calculateLeadFunnel,
  getDonutChartData,
  getStoredAutomationLogs,
  clearAutomationLogs,
  saveAutomationLog,
  parseCSVLeads,
  getSampleLeadsCSV,
} from '../../services/enquiryFunnelService';
import { DateInput } from '../../components/common/DateTimeInputs';
import AppSelect from '../../components/common/AppSelect';
import WhatsAppConsentFields from '../../components/common/WhatsAppConsentFields';
import { takeQuickAction } from '../../utils/quickAction';

/** An enquiry has moved to a demo once a demo was booked for it (or it went on to enrol). */
const movedToDemo = (enq) =>
  Boolean(enq.demoId) || [LEAD_STATUS.DEMO_REQUESTED, LEAD_STATUS.DEMO_ATTENDED, LEAD_STATUS.CONVERTED].includes(enq.resolvedStatus);

export default function EnquiryManagement() {
  const {
    data,
    navigateToPersonRecord,
    setCurrentView,
    setFocusedRecord,
    addToast,
  } = useCrm();

  // Enquiries, demos, centres and programs come from the API (leads module).
  const api = useEnquiryApi();
  const {
    saveEnquiry,
    scheduleDemo,
    markLost: apiMarkLost,
    reopen: apiReopen,
    logFollowUp,
    changeStatus,
    enrollLead,
    addActivity: addEnquiryActivity,
  } = api;
  const commonLocations = useMemo(
    () => api.centers.map((c) => ({ id: c.id, name: c.name.toUpperCase(), city: c.city || '', courts: [], status: 'Active' })),
    [api.centers]
  );
  const apiPrograms = api.programs;
  // The ids behind the location and program names picked in the forms (the demo classes are looked up by id).
  useEffect(() => {
    if (api.error) addToast(api.error.message || 'Could not load enquiries.', 'error');
  }, [api.error]); // eslint-disable-line react-hooks/exhaustive-deps
  const todayYmd = new Date().toLocaleDateString('en-CA');

  // ==========================================
  // Filters, Search, Tabs & Sorting State
  // ==========================================
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('All');
  const [selectedProgram, setSelectedProgram] = useState('All');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('All');
  // All, only the enquiries not yet moved to a demo, or only those moved (demo booked, attended or enrolled).
  const [demoFilter, setDemoFilter] = useState('All');
  const [dateFilterMode, setDateFilterMode] = useState('all'); // all, today, yesterday, this_week, last_7_days, this_month, single_date, custom_range
  const [selectedCalendarDate, setSelectedCalendarDate] = useState(''); // YYYY-MM-DD
  const [customDateRange, setCustomDateRange] = useState({ start: '', end: '' });
  const activeTab = 'All'; // the status tabs are gone; the status dropdown filters
  const [sortField, setSortField] = useState('code'); // newest enquiry (highest ENQ number) first
  const [sortAsc, setSortAsc] = useState(false);
  const [showFilterDrawer, setShowFilterDrawer] = useState(false);
  const [selectedSource, setSelectedSource] = useState('All');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Active Dropdown Action Menu
  const [activeMenuId, setActiveMenuId] = useState(null);
  const menuRef = useRef(null);

  // Close 3-dot menu on click outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setActiveMenuId(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // ==========================================
  // Modals State
  // ==========================================
  // 1. Add / Edit Enquiry Modal
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingEnquiry, setEditingEnquiry] = useState(null);
  const [formState, setFormState] = useState({
    childName: '',
    dob: '',
    childAge: '',
    gender: '',
    parentName: '',
    phone: '',
    email: '',
    interestedProgram: '',
    center: '',
    preferredBatchId: '',
    demoDate: '',
    demoTime: '',
    source: ENQUIRY_SOURCES.MANUAL,
    enquiryDate: todayYmd,
    lastParentResponse: todayYmd,
    notes: '',
    stage: 'New',
  });

  // 2. Convert to Demo Modal State
  const [demoModalEnquiry, setDemoModalEnquiry] = useState(null);
  const [isDemoEditMode, setIsDemoEditMode] = useState(false);
  const [demoModalForm, setDemoModalForm] = useState({
    location: '',
    program: '',
    contact: '',
    demoDate: '',
    demoTime: '',
    notes: '',
  });
  const [demoEditDraft, setDemoEditDraft] = useState(null);
  const formRefs = useMemo(
    () => resolveRefs(formState, { centers: api.centers, programs: api.programs }),
    [formState.center, formState.interestedProgram, api.centers, api.programs], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const draftRefs = useMemo(
    () => resolveRefs({ center: demoEditDraft?.location, interestedProgram: demoEditDraft?.program }, { centers: api.centers, programs: api.programs }),
    [demoEditDraft?.location, demoEditDraft?.program, api.centers, api.programs],
  );

  // 3. Enquiry Details Modal
  const [detailEnquiryId, setDetailEnquiryId] = useState(null);

  // 4. Enrollment Confirmation Modal
  const [enrollModalEnquiry, setEnrollModalEnquiry] = useState(null);
  const [enrollOverrides, setEnrollOverrides] = useState({
    dob: '',
    childAge: '',
    gender: 'Male',
    preferredBatchId: '',
    center: '',
    interestedProgram: '',
    email: '',
    phone: '',
    startDate: '',
    consent: false,
    whatsappConsent: false,
    whatsappMarketingConsent: false,
  });
  const [enrollErrors, setEnrollErrors] = useState([]);
  const [isSubmittingEnrollment, setIsSubmittingEnrollment] = useState(false);
  const [enrollmentResult, setEnrollmentResult] = useState(null);

  // 5. Follow-up Modal
  const [followUpModalEnquiry, setFollowUpModalEnquiry] = useState(null);
  const [followUpForm, setFollowUpForm] = useState({
    type: 'Phone Call',
    date: todayYmd,
    notes: '',
    parentResponded: true,
    outcome: 'Interested',
  });

  // 6. Quick Status Update Modal
  const [statusUpdateEnquiry, setStatusUpdateEnquiry] = useState(null);
  const [newStatusChoice, setNewStatusChoice] = useState('');
  const [statusReason, setStatusReason] = useState('');
  const [statusSavedSuccess, setStatusSavedSuccess] = useState(null);

  const handleNavigateToDemo = (demoId) => {
    if (setFocusedRecord) {
      setFocusedRecord({ type: 'demo', id: demoId });
    }
    if (setCurrentView) {
      setCurrentView('demos');
    }
  };

  // 7. Activity History Modal
  const [activityHistoryEnquiry, setActivityHistoryEnquiry] = useState(null);
  const [isSavingForm, setIsSavingForm] = useState(false);
  const [currentActivities, setCurrentActivities] = useState([]);

  // 8. View Automation Logs Modal
  const [isAutomationLogsModalOpen, setIsAutomationLogsModalOpen] = useState(false);
  const [automationLogs, setAutomationLogs] = useState([]);

  // The public form parents fill themselves: copy its address, and open the device's share window where there is one.
  const handleShareEnquiryLink = async () => {
    const url = `${window.location.origin}/enquiry`;
    let copied = true;
    try {
      await navigator.clipboard.writeText(url);
      addToast('Enquiry link copied. Paste it in WhatsApp or any message.', 'success');
    } catch {
      copied = false;
    }
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Little Spartans', text: 'Book a free demo class at Little Spartans:', url });
        return;
      }
    } catch (error) {
      if (error.name === 'AbortError') return; // the share window was closed
    }
    if (!copied) addToast(`Could not copy. The enquiry link is ${url}`, 'info');
  };

  // 9. Import Leads Modal
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [importPreview, setImportPreview] = useState(null);
  const [isImporting, setIsImporting] = useState(false);

  // 10. Lead Funnel Popup Modal
  const [isLeadFunnelModalOpen, setIsLeadFunnelModalOpen] = useState(false);

  // Load automation logs
  useEffect(() => {
    setAutomationLogs(getStoredAutomationLogs());
  }, [isAutomationLogsModalOpen]);

  // Activity timeline comes from the API (the server records creation, stage changes and demo bookings itself)
  const { activities: historyActivities } = useLeadActivities(activityHistoryEnquiry?.id);
  const { activities: detailActivities } = useLeadActivities(detailEnquiryId);
  useEffect(() => {
    setCurrentActivities(historyActivities);
  }, [historyActivities]);

  // ==========================================
  // Dynamic KPIs, Funnel & Status Resolution
  // ==========================================
  const rawEnquiries = api.enquiries;
  const demos = api.demos;
  // Conversion comes from the lead's stage, not from a student list.
  const students = useMemo(() => [], []);

  // Enrich enquiries with dynamic status and days
  const enrichedEnquiries = useMemo(() => {
    return rawEnquiries.map((enq) => {
      const resolvedStatus = resolveLeadStatus(enq, demos, students);
      const lastResponseDate = enq.lastParentResponse || enq.enquiryDate || enq.createdAt || todayYmd;
      const days = calculateDaysSince(lastResponseDate);
      return {
        ...enq,
        resolvedStatus,
        daysSinceResponse: days,
      };
    });
  }, [rawEnquiries, demos, students, todayYmd]);

  // Dynamic KPI Metrics
  const kpis = useMemo(() => {
    return calculateLeadKPIs(enrichedEnquiries, demos, students, commonLocations);
  }, [enrichedEnquiries, demos, students, commonLocations]);

  // Dynamic Funnel Metrics
  const funnelData = useMemo(() => {
    return calculateLeadFunnel(enrichedEnquiries, demos, students);
  }, [enrichedEnquiries, demos, students]);

  // Dynamic Donut Chart Data
  const donutData = useMemo(() => {
    return getDonutChartData(kpis);
  }, [kpis]);

  // Live date filter bounds
  const dateBounds = useMemo(() => getDateFilterBounds(), []);

  // Compute number of enquiries on each calendar date
  const enquiriesCountByDate = useMemo(() => {
    const counts = {};
    enrichedEnquiries.forEach((enq) => {
      // Respect location filter in calendar badges if a specific location is selected
      if (selectedLocation !== 'All') {
        const locVal = selectedLocation.trim().toLowerCase();
        const enqCenter = (enq.center || '').trim().toLowerCase();
        const enqLoc = (enq.location || '').trim().toLowerCase();
        if (enqCenter !== locVal && enqLoc !== locVal) return;
      }
      const rawDate = enq.enquiryDate || enq.createdAt || '';
      const ymd = rawDate.includes('T') ? rawDate.split('T')[0] : rawDate.slice(0, 10);
      if (ymd) {
        counts[ymd] = (counts[ymd] || 0) + 1;
      }
    });
    return counts;
  }, [enrichedEnquiries, selectedLocation]);

  // ==========================================
  // Filtering & Sorting
  // ==========================================
  const filteredEnquiries = useMemo(() => {
    return enrichedEnquiries.filter((enq) => {
      // 1. Status Filter Tab
      if (activeTab === 'New') {
        const isNew = enq.daysSinceResponse <= 2 && enq.resolvedStatus !== LEAD_STATUS.CONVERTED && enq.resolvedStatus !== LEAD_STATUS.LOST;
        if (!isNew) return false;
      } else if (activeTab !== 'All') {
        if (enq.resolvedStatus !== activeTab) return false;
      }

      // 1b. Moved to Demo or not
      if (demoFilter !== 'All' && movedToDemo(enq) !== (demoFilter === 'Moved')) return false;

      // 2. Location Filter
      if (selectedLocation !== 'All') {
        const locVal = selectedLocation.trim().toLowerCase();
        const enqCenter = (enq.center || '').trim().toLowerCase();
        const enqLoc = (enq.location || '').trim().toLowerCase();
        if (enqCenter !== locVal && enqLoc !== locVal) {
          return false;
        }
      }

      // 3. Program Filter
      if (selectedProgram !== 'All' && enq.interestedProgram !== selectedProgram) {
        return false;
      }

      // 4. Status Dropdown Filter
      if (selectedStatusFilter !== 'All' && enq.resolvedStatus !== selectedStatusFilter) {
        return false;
      }

      // 5. Source Filter
      if (selectedSource !== 'All' && (enq.source || ENQUIRY_SOURCES.MANUAL) !== selectedSource) {
        return false;
      }

      // 6. Live Calendar & Date Range Filter
      const enqDateRaw = enq.enquiryDate || enq.createdAt || '';
      const enqYmd = enqDateRaw.includes('T') ? enqDateRaw.split('T')[0] : enqDateRaw.slice(0, 10);

      if (dateFilterMode === 'today') {
        if (enqYmd !== dateBounds.todayYmd) return false;
      } else if (dateFilterMode === 'yesterday') {
        if (enqYmd !== dateBounds.yesterdayYmd) return false;
      } else if (dateFilterMode === 'this_week') {
        if (enqYmd < dateBounds.startOfWeekYmd || enqYmd > dateBounds.endOfWeekYmd) return false;
      } else if (dateFilterMode === 'last_7_days') {
        if (enqYmd < dateBounds.sevenDaysAgoYmd || enqYmd > dateBounds.todayYmd) return false;
      } else if (dateFilterMode === 'this_month') {
        if (enqYmd < dateBounds.startOfMonthYmd || enqYmd > dateBounds.endOfMonthYmd) return false;
      } else if (dateFilterMode === 'single_date' && selectedCalendarDate) {
        if (enqYmd !== selectedCalendarDate) return false;
      } else if (dateFilterMode === 'custom_range') {
        if (customDateRange?.start && enqYmd < customDateRange.start) return false;
        if (customDateRange?.end && enqYmd > customDateRange.end) return false;
      }

      // 7. Search Input Filter
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const child = (enq.childName || '').toLowerCase();
        const parent = (enq.parentName || '').toLowerCase();
        const phone = (enq.phone || '').toLowerCase();
        const email = (enq.email || '').toLowerCase();
        const id = (enq.unifiedJourneyId || enq.id || '').toLowerCase();
        if (!child.includes(q) && !parent.includes(q) && !phone.includes(q) && !email.includes(q) && !id.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [
    enrichedEnquiries,
    activeTab,
    selectedLocation,
    selectedProgram,
    selectedStatusFilter,
    demoFilter,
    selectedSource,
    dateFilterMode,
    selectedCalendarDate,
    customDateRange,
    dateBounds,
    searchTerm,
  ]);

  // Sort
  const sortedEnquiries = useMemo(() => {
    return [...filteredEnquiries].sort((a, b) => {
      let valA = '';
      let valB = '';
      if (sortField === 'code') {
        valA = Number(String(a.code || '').replace(/\D/g, '')) || 0;
        valB = Number(String(b.code || '').replace(/\D/g, '')) || 0;
      } else if (sortField === 'enquiryDate') {
        valA = a.enquiryDate || a.createdAt || '';
        valB = b.enquiryDate || b.createdAt || '';
      } else if (sortField === 'childName') {
        valA = a.childName || '';
        valB = b.childName || '';
      } else if (sortField === 'parentName') {
        valA = a.parentName || '';
        valB = b.parentName || '';
      } else if (sortField === 'resolvedStatus') {
        valA = a.resolvedStatus || '';
        valB = b.resolvedStatus || '';
      } else if (sortField === 'id') {
        valA = a.id || '';
        valB = b.id || '';
      } else {
        valA = a[sortField] || '';
        valB = b[sortField] || '';
      }

      if (typeof valA === 'string') valA = valA.toLowerCase();
      if (typeof valB === 'string') valB = valB.toLowerCase();

      if (valA < valB) return sortAsc ? -1 : 1;
      if (valA > valB) return sortAsc ? 1 : -1;
      return 0;
    });
  }, [filteredEnquiries, sortField, sortAsc]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(sortedEnquiries.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedEnquiries = sortedEnquiries.slice((safePage - 1) * pageSize, safePage * pageSize);

  // Detail Enquiry object
  const detailEnquiry = useMemo(
    () => enrichedEnquiries.find((e) => e.id === detailEnquiryId) || null,
    [enrichedEnquiries, detailEnquiryId]
  );

  // Available batches for modals
  const availableFormBatches = useMemo(() => {
    return api.batches.filter(
      (c) =>
        c.status !== 'Inactive' &&
        (!formState.center || c.center === formState.center) &&
        (!formState.interestedProgram || c.program === formState.interestedProgram)
    );
  }, [api.batches, formState.center, formState.interestedProgram]);

  const availableEnrollBatches = useMemo(() => {
    const loc = enrollOverrides.center || enrollModalEnquiry?.center;
    const prog = enrollOverrides.interestedProgram || enrollModalEnquiry?.interestedProgram;
    return api.batches.filter((b) => (!loc || b.center === loc) && (!prog || b.program === prog));
  }, [api.batches, enrollModalEnquiry, enrollOverrides]);

  // Sort handler
  const handleSort = (field) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
    setCurrentPage(1);
  };

  // ==========================================
  // Action Handlers
  // ==========================================
  const handleOpenAddModal = () => {
    setEditingEnquiry(null);
    setFormState({
      childName: '',
      dob: '',
      childAge: '',
      gender: '',
      parentName: '',
      phone: '',
      email: '',
      interestedProgram: '',
      center: selectedLocation !== 'All' ? selectedLocation : '',
      preferredBatchId: '',
      demoDate: '',
      demoTime: '',
      source: ENQUIRY_SOURCES.MANUAL,
      enquiryDate: todayYmd,
      lastParentResponse: todayYmd,
      notes: '',
      stage: 'New',
    });
    setIsFormModalOpen(true);
  };

  // Dashboard quick action: arrive with the form open.
  useEffect(() => {
    if (takeQuickAction('enquiry:new')) handleOpenAddModal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleOpenEditModal = (enq) => {
    setEditingEnquiry(enq);
    setFormState({
      childName: enq.childName || '',
      dob: enq.dob || '',
      childAge: String(enq.childAge ?? ''),
      gender: enq.gender || '',
      parentName: enq.parentName || '',
      phone: enq.phone || '',
      email: enq.email || '',
      interestedProgram: enq.interestedProgram || '',
      center: enq.center || '',
      preferredBatchId: enq.preferredBatchId || '',
      source: enq.source || ENQUIRY_SOURCES.MANUAL,
      enquiryDate: enq.enquiryDate || enq.createdAt || todayYmd,
      lastParentResponse: enq.lastParentResponse || enq.enquiryDate || todayYmd,
      notes: enq.notes || '',
      stage: enq.stage || 'New',
    });
    setIsFormModalOpen(true);
    setActiveMenuId(null);
  };

  // Age or location changed: a program that no longer fits both is cleared, with the batch and demo picked for it.
  const changeAgeOrPlace = (patch) =>
    setFormState((prev) => {
      const next = { ...prev, ...patch };
      const program = apiPrograms.find((p) => p.name === next.interestedProgram);
      const { centerId } = resolveRefs(next, { centers: api.centers, programs: apiPrograms });
      if (!program || programFits(program, childAgeMonths(next, todayYmd), centerId)) return next;
      return { ...next, interestedProgram: '', preferredBatchId: '', demoDate: '', demoTime: '' };
    });

  const handleDobChange = (dob) => {
    const age = calculateAgeFromDob(dob);
    changeAgeOrPlace(age === null ? { dob } : { dob, childAge: String(age) });
  };

  // A demo can be booked only in a program that fits the child's age (the server's rule); say so before saving.
  const formAgeMonths = childAgeMonths(formState, todayYmd);
  const formAgeProblem = ageBandProblem(apiPrograms.find((p) => p.name === formState.interestedProgram), formAgeMonths);
  const formPrograms = programsFor(apiPrograms, { ageMonths: formAgeMonths, centerId: formRefs.centerId, chosen: formState.interestedProgram });
  const noDemoYet = !formState.interestedProgram || Boolean(formAgeProblem);
  const draftAgeProblem =
    demoEditDraft && demoModalEnquiry
      ? ageBandProblem(apiPrograms.find((p) => p.name === demoEditDraft.program), childAgeMonths(demoModalEnquiry, todayYmd))
      : null;

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!formState.childName.trim() || !formState.parentName.trim() || !formState.phone.trim()) return;
    if (!formState.center) {
      addToast('Select an academy location.', 'error');
      return;
    }
    if (isSavingForm) return;

    setIsSavingForm(true);
    const saved = await saveEnquiry(editingEnquiry, {
      ...formState,
      childName: formState.childName.trim(),
      parentName: formState.parentName.trim(),
      phone: formState.phone.trim(),
      email: formState.email.trim(),
      notes: formState.notes.trim() || (editingEnquiry ? '' : 'Enquiry recorded at admissions desk.'),
    });
    setIsSavingForm(false);
    if (!saved) return;

    addToast(editingEnquiry ? `Enquiry ${saved.code} updated successfully.` : `Enquiry ${saved.code} added.`, 'success');
    if (!editingEnquiry && formState.interestedProgram && !formAgeProblem && formState.demoDate && formState.demoTime) {
      const booked = await scheduleDemo(saved, {
        demoDate: formState.demoDate,
        demoTime: formState.demoTime,
        location: formState.center,
        program: formState.interestedProgram,
      });
      if (booked.success) addToast(`Demo booked for ${formState.demoDate} at ${formState.demoTime}.`, 'success');
      else addToast(`Enquiry saved, but the demo was not booked: ${booked.error}`, 'error');
    }
    setIsFormModalOpen(false);
    setEditingEnquiry(null);
  };

  // Convert to Demo
  const handleOpenConvertDemo = (enq) => {
    const notes = enq.notes ? `Enquiry note: ${enq.notes}` : '';
    setDemoModalEnquiry(enq);
    setDemoModalForm({ demoDate: '', demoTime: '', notes });
    // No demo day yet, so open straight on the date and time.
    setDemoEditDraft({
      location: enq.center || enq.location || '',
      program: enq.interestedProgram || enq.program || '',
      contact: enq.phone || '',
      demoDate: '',
      demoTime: '',
      notes,
    });
    setIsDemoEditMode(true);
    setActiveMenuId(null);
  };

  const handleSaveDemoFromEnquiry = async (e) => {
    e.preventDefault();
    if (!demoModalEnquiry) return;
    if (!demoModalForm.demoDate || !demoModalForm.demoTime) {
      addToast('Pick a demo date and time first (use Edit).', 'error');
      return;
    }

    const res = await scheduleDemo(demoModalEnquiry, demoModalForm);
    if (res.success) {
      addToast(`Demo scheduled successfully for ${demoModalEnquiry.childName}!`, 'success');
      setDemoModalEnquiry(null);
    } else {
      addToast(res.error || 'Failed to schedule demo.', 'error');
    }
  };

  // Mark as Lost
  const handleMarkAsLost = async (enq) => {
    setActiveMenuId(null);
    if (!window.confirm(`Mark ${enq.childName}'s enquiry as Lost?`)) return;
    if (await apiMarkLost(enq)) {
      saveAutomationLog({
        enquiryId: enq.id,
        childName: enq.childName,
        fromStatus: enq.resolvedStatus,
        toStatus: LEAD_STATUS.LOST,
        rule: 'Manual Mark as Lost',
        reason: 'Admin manually marked enquiry as Lost.',
      });
      addToast(`Lead ${enq.code} (${enq.childName}) marked as Lost.`, 'info');
    }
  };

  // Reopen Lead
  const handleReopenLead = async (enq) => {
    setActiveMenuId(null);
    if (await apiReopen(enq)) {
      saveAutomationLog({
        enquiryId: enq.id,
        childName: enq.childName,
        fromStatus: LEAD_STATUS.LOST,
        toStatus: LEAD_STATUS.ACTIVE,
        rule: 'Manual Lead Reopen',
        reason: 'Lead reopened by Admin. The follow-up timer restarts.',
      });
      addToast(`Lead ${enq.code} (${enq.childName}) successfully reopened as Active.`, 'success');
    }
  };

  // Follow-up
  const handleOpenFollowUp = (enq) => {
    setFollowUpModalEnquiry(enq);
    setFollowUpForm({
      type: 'Phone Call',
      date: todayYmd,
      notes: '',
      parentResponded: true,
      outcome: 'Interested',
    });
    setActiveMenuId(null);
  };

  const handleSaveFollowUp = async (e) => {
    e.preventDefault();
    if (!followUpModalEnquiry) return;

    const summary = `${followUpForm.type} conducted. Outcome: ${followUpForm.outcome}. Parent responded: ${followUpForm.parentResponded ? 'Yes' : 'No'}.`;
    const ok = await logFollowUp(followUpModalEnquiry, {
      type: followUpForm.type,
      description: followUpForm.notes ? `${summary} ${followUpForm.notes}` : summary,
      parentResponded: followUpForm.parentResponded,
    });
    if (!ok) return;

    addToast(`Follow-up logged for ${followUpModalEnquiry.childName}.`, 'success');
    setFollowUpModalEnquiry(null);
  };

  // Quick Status Update
  const handleOpenStatusUpdate = (enq) => {
    setStatusUpdateEnquiry(enq);
    setNewStatusChoice(enq.resolvedStatus || enq.status || LEAD_STATUS.ACTIVE);
    setStatusReason('');
    setStatusSavedSuccess(null);
    setActiveMenuId(null);
  };

  const handleSaveStatusUpdate = async (e) => {
    e.preventDefault();
    if (!statusUpdateEnquiry || !newStatusChoice) return;

    // Demo Requested and Converted need details (date and time; batch and consent), so they open the matching dialog.
    const hasBookedDemo = demos.some((d) => d.enquiryId === statusUpdateEnquiry.id && d.status === 'Scheduled');
    if (newStatusChoice === LEAD_STATUS.DEMO_REQUESTED || (newStatusChoice === LEAD_STATUS.DEMO_ATTENDED && !hasBookedDemo)) {
      const target = statusUpdateEnquiry;
      if (newStatusChoice === LEAD_STATUS.DEMO_ATTENDED) addToast('Book the demo first. Mark it attended on the demo day.', 'info');
      setStatusUpdateEnquiry(null);
      handleOpenConvertDemo(target);
      return;
    }
    if (newStatusChoice === LEAD_STATUS.CONVERTED) {
      const target = statusUpdateEnquiry;
      setStatusUpdateEnquiry(null);
      openEnrollConfirmation(target);
      return;
    }

    const res = await changeStatus(statusUpdateEnquiry, newStatusChoice, statusReason);
    if (!res.success) return;

    saveAutomationLog({
      enquiryId: statusUpdateEnquiry.id,
      childName: statusUpdateEnquiry.childName,
      fromStatus: statusUpdateEnquiry.resolvedStatus || statusUpdateEnquiry.status,
      toStatus: newStatusChoice,
      rule: 'Manual Status Update',
      reason: statusReason || 'Status changed by Admin.',
    });

    if (res.demoId) {
      setStatusSavedSuccess({ newStatus: newStatusChoice, demoId: res.demoId, enquiryId: statusUpdateEnquiry.id });
    } else {
      setStatusUpdateEnquiry(null);
      setStatusSavedSuccess(null);
    }
  };

  // Open Activity History
  const handleOpenActivityHistory = (enq) => {
    setActivityHistoryEnquiry(enq);
    setActiveMenuId(null);
  };

  // Enroll Student Confirmation
  const openEnrollConfirmation = (enq) => {
    api.refreshBatches();
    if (enq.resolvedStatus === LEAD_STATUS.CONVERTED || enq.stage === 'Enrolled') return;
    setEnrollModalEnquiry(enq);
    setEnrollOverrides({
      dob: enq.dob || '',
      childAge: String(enq.childAge || ''),
      gender: enq.gender || 'Male',
      preferredBatchId: enq.preferredBatchId || '',
      center: enq.center || '',
      interestedProgram: enq.interestedProgram || '',
      email: enq.email || '',
      phone: enq.phone || '',
      startDate: todayYmd,
      consent: false,
      whatsappConsent: Boolean(enq.whatsappConsent),
      whatsappMarketingConsent: Boolean(enq.whatsappMarketingConsent),
    });
    setEnrollErrors([]);
    setEnrollmentResult(null);
    setIsSubmittingEnrollment(false);
    setActiveMenuId(null);
  };

  const handleConfirmEnrollment = async (e) => {
    e.preventDefault();
    if (!enrollModalEnquiry || isSubmittingEnrollment) return;

    setIsSubmittingEnrollment(true);
    setEnrollErrors([]);
    const res = await enrollLead(enrollModalEnquiry, {
      dob: enrollOverrides.dob,
      gender: enrollOverrides.gender,
      batchId: enrollOverrides.preferredBatchId,
      startDate: enrollOverrides.startDate,
      consent: enrollOverrides.consent,
      whatsappConsent: enrollOverrides.whatsappConsent,
      whatsappMarketingConsent: enrollOverrides.whatsappMarketingConsent,
      email: enrollOverrides.email,
    });
    setIsSubmittingEnrollment(false);
    if (!res.success) {
      setEnrollErrors(res.errors || ['Unable to complete enrollment.']);
      return;
    }
    setEnrollmentResult(res);
  };

  // CSV Import Handlers
  const handleCSVTextChange = (text) => {
    setCsvText(text);
    if (!text.trim()) {
      setImportPreview(null);
      return;
    }
    const parsed = parseCSVLeads(text);
    setImportPreview(parsed);
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result;
      if (typeof content === 'string') {
        handleCSVTextChange(content);
      }
    };
    reader.readAsText(file);
  };

  const handleDownloadSampleCSV = () => {
    const csvContent = getSampleLeadsCSV();
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `little_spartans_sample_leads.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleConfirmImport = async () => {
    if (!importPreview || importPreview.valid.length === 0 || isImporting) return;
    setIsImporting(true);

    let count = 0;
    for (const lead of importPreview.valid) {
      const saved = await saveEnquiry(null, { ...lead, notes: lead.notes || 'Imported via bulk CSV intake.' });
      if (saved) count += 1;
    }

    addToast(`Successfully imported ${count} admission lead${count === 1 ? '' : 's'}.`, count > 0 ? 'success' : 'error');
    setIsImporting(false);
    setIsImportModalOpen(false);
    setCsvText('');
    setImportPreview(null);
  };

  // CSV Export of current filtered leads
  const handleExportCSV = () => {
    if (filteredEnquiries.length === 0) {
      addToast('No leads match the current filters to export.', 'info');
      return;
    }
    const headers = ['Enquiry ID', 'Enquiry Date', 'Kid Name', 'Age', 'Gender', 'Parent Name', 'Phone', 'Email', 'Location', 'Program', 'Status', 'Last Response', 'Days'];
    const rows = filteredEnquiries.map((e) => [
      e.id,
      e.enquiryDate || e.createdAt,
      e.childName || '',
      e.childAge || '',
      e.gender || '',
      e.parentName || '',
      e.phone || '',
      e.email || '',
      e.center || '',
      e.interestedProgram || '',
      statusLabel(e.resolvedStatus) || '',
      e.lastParentResponse || e.enquiryDate,
      e.daysSinceResponse,
    ]);
    // R2-03: names here come from the public enquiry form; csvLine stops them running as formulas.
    const csvStr = [csvLine(headers), ...rows.map(csvLine)].join('\n');
    const blob = new Blob([csvStr], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `enquiries_export_${todayYmd}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Helper for Age pill color
  const getAgeBadgeStyle = (ageStr) => {
    const ageNum = parseInt(ageStr, 10) || 6;
    if (ageNum % 2 === 0) {
      return 'bg-[#EBF5FB] text-[#2980B9] border border-[#AED6F1]';
    }
    return 'bg-[#FDEDEC] text-[#E74C3C] border border-[#FADBD8]';
  };

  // Helper for Days color
  const getDaysBadgeStyle = (days, status) => {
    if (status === LEAD_STATUS.LOST) {
      return 'text-[#EF4444] font-extrabold';
    }
    if (days <= 2) {
      return 'text-[#10B981] font-extrabold';
    }
    if (days <= 5) {
      return 'text-[#059669] font-bold';
    }
    return 'text-[#F59E0B] font-extrabold';
  };

  return (
    <div className="space-y-5 pb-10">
      <PageHeader
        actions={
          <>
            {/* Lead Funnel Trigger Button */}
            <button
              type="button"
              onClick={() => setIsLeadFunnelModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-[#FFF4E8] text-[#F4510B] border border-[#F4510B35] rounded-xl shadow-2xs hover:bg-[#F4510B] hover:text-white transition-all cursor-pointer group active:scale-95"
              title="Open Lead Funnel & Conversion Analytics"
            >
              <Filter className="w-4 h-4 text-[#F4510B] group-hover:text-white transition-colors" />
              <span>Lead Funnel</span>
            </button>

            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-white text-[#172B50] border border-[#172B5020] rounded-xl shadow-2xs hover:bg-[#FFF5ED] hover:border-[#F4510B40] transition-all cursor-pointer"
            >
              <UploadCloud className="w-4 h-4 text-[#172B50]" />
              <span>Import Leads</span>
            </button>

            <button
              type="button"
              onClick={handleOpenAddModal}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm shadow-[#F4510B]/30 hover:brightness-110 active:scale-95 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4 text-white stroke-[2.5]" />
              <span>New Enquiry</span>
            </button>

          </>
        }
      />

      {/* ======================================================== */}
      {/* 2. Five Dynamic KPI Cards (1 Row on Desktop)             */}
      {/* ======================================================== */}
      {/* The Dashboard's compact KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <CompactKpiCard title="Total Enquiries" value={kpis.totalEnquiries} chip={`${commonLocations.length} locations`} icon={Users} color="orange" />
        <CompactKpiCard title="Active Leads" value={kpis.activeLeads} chip="≤ 14 days" icon={Zap} color="green" />
        <CompactKpiCard title="Stale Leads" value={kpis.staleLeads} chip="> 14 days" icon={Clock} color="amber" />
        <CompactKpiCard title="Converted" value={kpis.converted} chip="Enrolled" icon={GraduationCap} color="blue" />
        <CompactKpiCard title="Lost Leads" value={kpis.lostLeads} chip="30 days" icon={XCircle} color="red" />
      </div>

      {/* Moved to Demo or not */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {[
          { key: 'All', label: 'All Enquiries', count: enrichedEnquiries.length, icon: Layers },
          { key: 'NotMoved', label: 'Not Moved to Demo', count: enrichedEnquiries.filter((e) => !movedToDemo(e)).length, icon: Sparkles },
          { key: 'Moved', label: 'Moved to Demo', count: enrichedEnquiries.filter(movedToDemo).length, icon: Calendar },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = demoFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setDemoFilter(tab.key);
                setCurrentPage(1);
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer shadow-2xs ${
                isActive
                  ? 'bg-[#172B50] text-white border border-[#172B50]'
                  : 'bg-white text-[#172B50] border border-[#172B5018] hover:border-[#F4510B40] hover:bg-[#FFF5ED]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-[#172B50]/70'}`} />
              <span>{tab.label}</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${isActive ? 'bg-white/20 text-white' : 'bg-[#172B500C] text-[#172B50]'}`}>
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* ======================================================== */}
      {/* 6. Search and Filters Toolbar Bar                       */}
      {/* ======================================================== */}
      {/* relative z-30: its popups (date filter, dropdowns) open above the table */}
      <div className="relative z-30 flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-[#172B5015] shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[300px]">
          {/* Location Selector */}
          <FilterSelect
            ariaLabel="Filter enquiries by location"
            icon={MapPin}
            value={selectedLocation}
            onChange={(v) => {
              setSelectedLocation(v);
              setCurrentPage(1);
            }}
            options={[{ value: 'All', label: 'All Locations' }, ...commonLocations.map((loc) => ({ value: loc.name, label: ((name) => name.split(' ').map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' '))(loc.name) }))]}
          />

          {/* Program Selector */}
          <FilterSelect
            ariaLabel="Filter enquiries by program"
            icon={LayoutGrid}
            value={selectedProgram}
            onChange={(v) => {
              setSelectedProgram(v);
              setCurrentPage(1);
            }}
            options={[{ value: 'All', label: 'All Programs' }, ...apiPrograms.map((prog) => ({ value: prog.name, label: prog.name }))]}
          />

          {/* Status Dropdown */}
          <FilterSelect
            ariaLabel="Filter enquiries by lead status"
            icon={UserCheck}
            value={selectedStatusFilter}
            onChange={(v) => {
              setSelectedStatusFilter(v);
              setCurrentPage(1);
            }}
            options={[
              { value: 'All', label: 'All Status' },
              { value: LEAD_STATUS.ACTIVE, label: 'Active' },
              { value: LEAD_STATUS.STALE, label: 'Stale' },
              { value: LEAD_STATUS.DEMO_REQUESTED, label: 'Demo Scheduled' },
              { value: LEAD_STATUS.DEMO_ATTENDED, label: 'Demo Attended' },
              { value: LEAD_STATUS.CONVERTED, label: 'Converted' },
              { value: LEAD_STATUS.LOST, label: 'Lost' },
            ]}
          />

          {/* Live Calendar Date Filter */}
          <EnquiryLiveCalendarFilter
            dateFilterMode={dateFilterMode}
            selectedDate={selectedCalendarDate}
            customDateRange={customDateRange}
            onDateFilterChange={({ mode, selectedDate, customRange }) => {
              setDateFilterMode(mode);
              setSelectedCalendarDate(selectedDate || '');
              setCustomDateRange(customRange || { start: '', end: '' });
              setCurrentPage(1);
            }}
            enquiriesCountByDate={enquiriesCountByDate}
            selectedLocation={selectedLocation}
            totalFilteredCount={filteredEnquiries.length}
          />

          {/* Search Box */}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#172B50]/40 absolute left-3.5 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search by kid, parent, phone, email, or Enquiry ID..."
              className="w-full pl-9 pr-8 py-2 text-xs font-medium bg-[#F8FAFC] text-[#172B50] placeholder-[#172B5060] border border-[#172B5018] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F4510B20] focus:border-[#F4510B]"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setCurrentPage(1);
                }}
                className="absolute right-3 top-2.5 text-[#172B50]/40 hover:text-[#172B50] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Advanced Filter Button */}
          <button
            type="button"
            onClick={() => setShowFilterDrawer((prev) => !prev)}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-all cursor-pointer shadow-2xs ${
              showFilterDrawer || selectedSource !== 'All'
                ? 'bg-[#FFF5ED] border-[#F4510B] text-[#F4510B]'
                : 'bg-[#F8FAFC] border-[#172B5018] text-[#F4510B] hover:bg-[#FFF5ED]'
            }`}
            title="Toggle Lead Source Filters"
          >
            <Filter className="w-4 h-4" />
          </button>
        </div>

        {/* Export Report / CSV button */}
        <button
          type="button"
          onClick={handleExportCSV}
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#172B50] bg-white border border-[#172B5018] rounded-xl hover:bg-[#FFF5ED] transition-colors cursor-pointer shrink-0"
          title="Export Filtered Enquiries to CSV"
        >
          <Download className="w-3.5 h-3.5 text-[#172B50]" />
          <span>Export</span>
        </button>
      </div>

      {/* Advanced Filter Drawer (Sources) */}
      {showFilterDrawer && (
        <div className="bg-white rounded-2xl p-4 border border-[#172B5015] shadow-2xs space-y-2 animate-in fade-in duration-150">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#172B50]/60">
            Filter by Acquisition Channel:
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedSource('All');
                setCurrentPage(1);
              }}
              className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                selectedSource === 'All'
                  ? 'bg-[#172B50] text-white shadow-xs'
                  : 'bg-[#F8FAFC] text-[#172B50] hover:bg-[#FFF5ED] border border-[#172B5018]'
              }`}
            >
              All Sources ({enrichedEnquiries.length})
            </button>
            {Object.values(ENQUIRY_SOURCES).map((src) => {
              const count = enrichedEnquiries.filter(
                (e) => (e.source || ENQUIRY_SOURCES.MANUAL).toLowerCase() === src.toLowerCase()
              ).length;
              const cfg = ENQUIRY_SOURCE_CONFIG[src] || ENQUIRY_SOURCE_CONFIG[ENQUIRY_SOURCES.OTHER];
              const isSelected = selectedSource === src;
              return (
                <button
                  key={src}
                  type="button"
                  onClick={() => {
                    setSelectedSource(src);
                    setCurrentPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    isSelected
                      ? `${cfg.badgeClass} ring-2 ring-[#F4510B]`
                      : `${cfg.badgeClass} opacity-85 hover:opacity-100`
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${cfg.dotClass}`} />
                  <span>
                    {src} ({count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 7. Enquiry Table (7 Core Columns, Compact & Responsive)  */}
      {/* ======================================================== */}
      <div className="bg-white rounded-2xl border border-[#172B5015] shadow-xs overflow-hidden relative">
        <div className="overflow-x-auto min-h-[350px]">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#FFF9F5] text-[#172B50] border-b border-[#172B5010]">
                {/* 1. Enquiry ID (the only sortable column; newest first by default) */}
                <th className="py-3.5 px-3 font-extrabold text-[#172B50] whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('code')}
                    className="inline-flex items-center gap-1 hover:text-[#F4510B] cursor-pointer"
                  >
                    <span>Enquiry ID</span>
                    <ArrowUpDown className="w-3 h-3 text-[#172B50]/50" />
                  </button>
                </th>

                {/* 2. Enquiry Date (Sortable) */}
                <th className="py-3.5 px-3 font-extrabold text-[#172B50] whitespace-nowrap">
                  <span>Enquiry Date</span>
                </th>

                {/* 3. Child Name (Sortable) */}
                <th className="py-3.5 px-3 font-extrabold text-[#172B50] whitespace-nowrap">
                  <span>Kid Name</span>
                </th>

                {/* 3b. Age */}
                <th className="py-3.5 px-3 font-extrabold text-[#172B50] whitespace-nowrap">Age</th>

                {/* 3c. Parent Name (Sortable) */}
                <th className="py-3.5 px-3 font-extrabold text-[#172B50] whitespace-nowrap">
                  <span>Parent Name</span>
                </th>

                {/* 4. Program */}
                <th className="py-3.5 px-3 font-extrabold text-[#172B50] whitespace-nowrap">
                  Program
                </th>

                {/* 5. Location */}
                <th className="py-3.5 px-3 font-extrabold text-[#172B50] whitespace-nowrap">
                  Location
                </th>

                {/* 5b. The demo day and time the parent asked for */}
                <th className="py-3.5 px-3 font-extrabold text-[#172B50] whitespace-nowrap">
                  Demo Date &amp; Time
                </th>

                {/* 6. Status (Sortable) */}
                <th className="py-3.5 px-3 font-extrabold text-[#172B50] whitespace-nowrap">
                  <span>Status</span>
                </th>

                {/* 7. Actions */}
                <th className="py-3.5 px-3 font-extrabold text-[#172B50] text-right whitespace-nowrap">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#172B500C]">
              {paginatedEnquiries.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-16 px-4 text-center">
                    <div className="max-w-md mx-auto flex flex-col items-center">
                      <div className="w-16 h-16 rounded-2xl bg-[#FFF5ED] flex items-center justify-center text-[#F4510B] mb-3 shadow-2xs">
                        <Inbox className="w-8 h-8" />
                      </div>
                      <h3 className="text-base font-black text-[#172B50]">No enquiries found</h3>
                      <p className="text-xs text-[#172B50]/70 mt-1 max-w-sm">
                        No enquiries match the current filters or search term. Try resetting your filters or create a new admission lead.
                      </p>
                      <button
                        type="button"
                        onClick={handleOpenAddModal}
                        className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-[#F4510B] text-white text-xs font-bold rounded-xl shadow-sm hover:brightness-110 cursor-pointer"
                      >
                        <Plus className="w-4 h-4 stroke-[2.5]" />
                        <span>Add Enquiry</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedEnquiries.map((enq) => {
                  const isMenuOpen = activeMenuId === enq.id;
                  const status = enq.resolvedStatus;
                  const ageDisplay = enq.childAge === '' || enq.childAge == null ? '-' : `${enq.childAge} Y`;

                  return (
                    <tr
                      key={enq.code}
                      className="hover:bg-[#FFF9F5]/70 transition-colors"
                    >
                      {/* 1. Enquiry ID */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDetailEnquiryId(enq.id)}
                          className="font-black text-[#172B50] hover:text-[#F4510B] cursor-pointer text-left"
                          title="Click to view full enquiry details"
                        >
                          {enq.code}
                        </button>
                      </td>

                      {/* 2. Enquiry Date */}
                      <td className="py-3.5 px-3 text-[#172B50]/80 whitespace-nowrap font-medium">
                        {formatDisplayDate(enq.enquiryDate || enq.createdAt)}
                      </td>

                      {/* 3. Child Name */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDetailEnquiryId(enq.id)}
                          className="font-black text-[#172B50] hover:text-[#F4510B] cursor-pointer text-left"
                          title="Click to view full enquiry details"
                        >
                          {enq.childName}
                        </button>
                      </td>

                      {/* 3b. Age */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {enq.childAge === '' || enq.childAge == null ? (
                          <span className="text-[#172B50]/50">-</span>
                        ) : (
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10.5px] font-extrabold ${getAgeBadgeStyle(
                              enq.childAge
                            )}`}
                          >
                            {ageDisplay}
                          </span>
                        )}
                      </td>

                      {/* 3c. Parent Name */}
                      <td className="py-3.5 px-3 whitespace-nowrap text-[#172B50] font-medium">
                        {enq.parentName || '-'}
                      </td>

                      {/* 4. Program */}
                      <td className="py-3.5 px-3 whitespace-nowrap text-[#172B50] font-medium">
                        {enq.interestedProgram || enq.program || '-'}
                      </td>

                      {/* 5. Location */}
                      <td className="py-3.5 px-3 whitespace-nowrap text-[#172B50] font-semibold">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F8FAFC] border border-[#172B5012] text-xs">
                          <MapPin className="w-3 h-3 text-[#F4510B]" />
                          <span>
                            {(enq.center || enq.location || 'KK NAGAR')
                              .split(' ')
                              .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
                              .join(' ')}
                          </span>
                        </span>
                      </td>

                      {/* 5b. Demo date and time */}
                      <td className="py-3.5 px-3 whitespace-nowrap text-xs text-[#172B50]">
                        {enq.trialDate && enq.trialDate !== '-' ? (
                          <>
                            <span className="block font-bold">
                              {new Date(`${enq.trialDate}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
                            </span>
                            {enq.demoTime && <span className="block text-[11px] text-[#172B50]/70">{clockLabel(enq.demoTime)}</span>}
                          </>
                        ) : (
                          <span className="text-[#172B50]/40">—</span>
                        )}
                      </td>

                      {/* 6. Status Badge */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {status === LEAD_STATUS.DEMO_ATTENDED && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#D4F4DD] text-[#059669] border border-[#A7F3D0]">
                            <PlayCircle className="w-3 h-3 text-[#059669]" />
                            <span>Demo Attended</span>
                          </span>
                        )}
                        {status === LEAD_STATUS.DEMO_REQUESTED && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#DCEEFA] text-[#2563EB] border border-[#BAE6FD]">
                            <Calendar className="w-3 h-3 text-[#2563EB]" />
                            <span>Demo Scheduled</span>
                          </span>
                        )}
                        {status === LEAD_STATUS.STALE && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#FEF3C7] text-[#D97706] border border-[#FDE68A]">
                            <Clock className="w-3 h-3 text-[#D97706]" />
                            <span>Stale Lead</span>
                          </span>
                        )}
                        {status === LEAD_STATUS.LOST && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#FEE2E2] text-[#DC2626] border border-[#FECACA]">
                            <XCircle className="w-3 h-3 text-[#DC2626]" />
                            <span>Lost Lead</span>
                          </span>
                        )}
                        {status === LEAD_STATUS.ACTIVE && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]">
                            <Zap className="w-3 h-3 text-[#059669]" />
                            <span>Active Lead</span>
                          </span>
                        )}
                        {status === LEAD_STATUS.CONVERTED && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-[#D4F4DD] text-[#059669] border border-[#A7F3D0]">
                            <GraduationCap className="w-3 h-3 text-[#059669]" />
                            <span>Converted</span>
                          </span>
                        )}
                      </td>

                      {/* 7. Actions: only Move to Demo. Attended, not interested and reschedule are handled in Demo Management. */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        {[LEAD_STATUS.NEW, LEAD_STATUS.ACTIVE, LEAD_STATUS.STALE].includes(status) ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenConvertDemo(enq);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F4510B] hover:bg-orange-600 text-white text-[10px] font-bold cursor-pointer transition-colors"
                          >
                            <Calendar className="w-3 h-3" />
                            <span>Move to Demo</span>
                          </button>
                        ) : [LEAD_STATUS.DEMO_REQUESTED, LEAD_STATUS.DEMO_ATTENDED].includes(status) ? (
                          <span className="text-[11px] font-bold text-[#172B50]/50">In Demo</span>
                        ) : (
                          <span className="text-[#172B50]/40">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-[#172B5010] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#172B50]">
          <div className="flex items-center gap-2 text-[#172B50]/70 font-semibold">
            <div className="w-4 h-4 rounded-full border border-[#F4510B] text-[#F4510B] flex items-center justify-center text-[10px] font-black shrink-0">
              i
            </div>
            <span>
              Showing Page {safePage} of {totalPages} • {filteredEnquiries.length} enquiry record
              {filteredEnquiries.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="px-3.5 py-1.5 rounded-xl border border-[#172B5020] bg-white text-xs font-bold text-[#172B50] hover:bg-[#FFF5ED] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              &lt; Prev
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="px-3.5 py-1.5 rounded-xl border border-[#172B5020] bg-white text-xs font-bold text-[#172B50] hover:bg-[#FFF5ED] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              Next &gt;
            </button>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* MODAL 0: Lead Funnel & Conversion Analytics Popup       */}
      {/* ======================================================== */}
      <Modal
        isOpen={isLeadFunnelModalOpen}
        onClose={() => setIsLeadFunnelModalOpen(false)}
        title="Lead Funnel & Conversion Analytics"
        subtitle="End-to-end conversion progression, status distribution, and automated follow-up rules"
        maxWidth="max-w-5xl"
      >
        <div className="space-y-4">
          {/* Top Section: Funnel Card & Status Overview Card Side-by-Side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
            {/* Card A: Lead Funnel */}
            <div className="bg-white rounded-2xl border border-[#172B5015] p-4 sm:p-5 shadow-2xs">
              <div className="flex items-center justify-between pb-3 border-b border-[#172B500C] mb-4">
                <h3 className="text-sm font-black text-[#172B50] tracking-tight flex items-center gap-2">
                  <span>Lead Funnel</span>
                </h3>
                <div
                  className="text-[#172B50]/40 hover:text-[#172B50] cursor-pointer"
                  title="Visual progression from Initial Enquiry to Enrollment. Click any stage to filter leads."
                >
                  <Info className="w-4 h-4" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 sm:gap-6 items-center">
                {/* Visual Funnel Stack (Clickable Stages) */}
                <div className="sm:col-span-7 space-y-2 py-1">
                  {/* Funnel Stage 1: Enquiries */}
                  <div
                    onClick={() => {
                      setSelectedStatusFilter('All');
                      setIsLeadFunnelModalOpen(false);
                    }}
                    className="w-full py-2.5 px-3 bg-[#FCD5B5] text-[#172B50] rounded-xl flex items-center justify-center font-extrabold text-xs shadow-2xs transition-all hover:scale-[1.02] hover:brightness-95 cursor-pointer select-none"
                    style={{ clipPath: 'polygon(2% 0%, 98% 0%, 95% 100%, 5% 100%)' }}
                    title="Click to view all enquiries"
                  >
                    <span>
                      <strong className="text-sm font-black mr-2">{funnelData.stages.enquiries}</strong> Enquiries (100%)
                    </span>
                  </div>

                  {/* Funnel Stage 2: Demo Requested */}
                  <div
                    onClick={() => {
                      setSelectedStatusFilter('Demo Requested');
                      setIsLeadFunnelModalOpen(false);
                    }}
                    className="w-[88%] mx-auto py-2.5 px-3 bg-[#DCEEFA] text-[#172B50] rounded-xl flex items-center justify-center font-extrabold text-xs shadow-2xs transition-all hover:scale-[1.02] hover:brightness-95 cursor-pointer select-none"
                    style={{ clipPath: 'polygon(3% 0%, 97% 0%, 93% 100%, 7% 100%)' }}
                    title="Click to filter Demo Scheduled leads"
                  >
                    <span>
                      <strong className="text-sm font-black mr-2">{funnelData.stages.demoRequested}</strong> Demo Scheduled ({funnelData.percentages.demoRequested}%)
                    </span>
                  </div>

                  {/* Funnel Stage 3: Demo Attended */}
                  <div
                    onClick={() => {
                      setSelectedStatusFilter('Demo Attended');
                      setIsLeadFunnelModalOpen(false);
                    }}
                    className="w-[76%] mx-auto py-2.5 px-3 bg-[#CCE3F7] text-[#172B50] rounded-xl flex items-center justify-center font-extrabold text-xs shadow-2xs transition-all hover:scale-[1.02] hover:brightness-95 cursor-pointer select-none"
                    style={{ clipPath: 'polygon(4% 0%, 96% 0%, 91% 100%, 9% 100%)' }}
                    title="Click to filter Demo Attended leads"
                  >
                    <span>
                      <strong className="text-sm font-black mr-2">{funnelData.stages.demoAttended}</strong> Demo Attended ({funnelData.percentages.demoAttended}%)
                    </span>
                  </div>

                  {/* Funnel Stage 4: Converted */}
                  <div
                    onClick={() => {
                      setSelectedStatusFilter('Converted');
                      setIsLeadFunnelModalOpen(false);
                    }}
                    className="w-[64%] mx-auto py-2.5 px-3 bg-[#D4F4DD] text-[#172B50] rounded-xl flex items-center justify-center font-extrabold text-xs shadow-2xs transition-all hover:scale-[1.02] hover:brightness-95 cursor-pointer select-none"
                    style={{ clipPath: 'polygon(5% 0%, 95% 0%, 90% 100%, 10% 100%)' }}
                    title="Click to filter Converted leads"
                  >
                    <span>
                      <strong className="text-sm font-black mr-2">{funnelData.stages.converted}</strong> Converted ({funnelData.percentages.converted}%)
                    </span>
                  </div>
                </div>

                {/* Funnel Insights */}
                <div className="sm:col-span-5 space-y-3 pl-0 sm:pl-2 border-t sm:border-t-0 sm:border-l border-[#172B500C] pt-3 sm:pt-0">
                  <h4 className="text-[11px] font-black uppercase tracking-wider text-[#172B50]/60">
                    Funnel Insights
                  </h4>

                  <div className="space-y-3 text-xs">
                    {/* Metric 1 */}
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-[#FFF4E8] flex items-center justify-center text-[#F4510B] shrink-0">
                        <BarChart2 className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="font-black text-[#172B50] text-sm">
                          {funnelData.insights.enquiryToDemoRate}%
                        </div>
                        <div className="text-[11px] text-[#172B50]/70 font-semibold">
                          Enquiry → Demo Request
                        </div>
                      </div>
                    </div>

                    {/* Metric 2 */}
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-[#EFF6FF] flex items-center justify-center text-[#2563EB] shrink-0">
                        <PlayCircle className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="font-black text-[#172B50] text-sm">
                          {funnelData.insights.demoToAttendedRate}%
                        </div>
                        <div className="text-[11px] text-[#172B50]/70 font-semibold">
                          Demo Request → Attended
                        </div>
                      </div>
                    </div>

                    {/* Metric 3 */}
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-[#ECFDF5] flex items-center justify-center text-[#10B981] shrink-0">
                        <GraduationCap className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="font-black text-[#172B50] text-sm">
                          {funnelData.insights.attendedToConvertedRate}%
                        </div>
                        <div className="text-[11px] text-[#172B50]/70 font-semibold">
                          Attended → Converted
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Card B: Lead Status Overview */}
            <div className="bg-white rounded-2xl border border-[#172B5015] p-4 sm:p-5 shadow-2xs">
              <div className="flex items-center justify-between pb-3 border-b border-[#172B500C] mb-4">
                <h3 className="text-sm font-black text-[#172B50] tracking-tight">
                  Lead Status Overview
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                {/* SVG Donut Chart with Center Total */}
                <div className="sm:col-span-5 flex items-center justify-center relative">
                  <svg className="w-36 h-36 transform -rotate-90" viewBox="0 0 100 100">
                    {/* Background Ring if total is 0 */}
                    {donutData.total === 0 ? (
                      <circle
                        cx="50"
                        cy="50"
                        r={donutData.radius}
                        fill="transparent"
                        stroke="#E2E8F0"
                        strokeWidth="12"
                      />
                    ) : (
                      donutData.slices.map((slice, idx) => (
                        <circle
                          key={idx}
                          cx="50"
                          cy="50"
                          r={donutData.radius}
                          fill="transparent"
                          stroke={slice.color}
                          strokeWidth="12"
                          strokeDasharray={slice.strokeDasharray}
                          strokeDashoffset={slice.strokeDashoffset}
                          className="transition-all duration-500"
                        />
                      ))
                    )}
                  </svg>
                  {/* Donut Center Text */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                    <span className="text-2xl font-black text-[#172B50] leading-none">
                      {donutData.total}
                    </span>
                    <span className="text-[10px] font-bold text-[#172B50]/60 mt-0.5">
                      Total Leads
                    </span>
                  </div>
                </div>

                {/* Status Legend Table (Clickable Rows) */}
                <div className="sm:col-span-7 space-y-2 text-xs">
                  {donutData.slices.map((slice, idx) => {
                    const statusTarget =
                      slice.label.startsWith('Active') ? 'Active' :
                      slice.label.startsWith('Stale') ? 'Stale' :
                      slice.label.startsWith('Demo Scheduled') ? 'Demo Requested' :
                      slice.label.startsWith('Demo Attended') ? 'Demo Attended' :
                      slice.label.startsWith('Converted') ? 'Converted' :
                      slice.label.startsWith('Lost') ? 'Lost' : 'All';

                    return (
                      <div
                        key={idx}
                        onClick={() => {
                          setSelectedStatusFilter(statusTarget);
                          setIsLeadFunnelModalOpen(false);
                        }}
                        className="flex items-center justify-between py-1 px-1.5 rounded-lg hover:bg-[#FFF4E8]/60 cursor-pointer transition-colors group"
                        title={`Click to filter by ${slice.label}`}
                      >
                        <div className="flex items-center gap-2 truncate pr-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 group-hover:scale-125 transition-transform"
                            style={{ backgroundColor: slice.color }}
                          />
                          <span className="text-[#172B50] font-semibold truncate text-[11.5px] group-hover:text-[#F4510B] transition-colors">
                            {slice.label}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-extrabold text-[#172B50]">{slice.count}</span>
                          <span className="text-[11px] text-[#172B50]/60 font-semibold w-11 text-right">
                            {slice.percentage}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Section: Automatic Lead Status Rules Horizontal Strip */}
          <div className="bg-[#FFF9F5] rounded-2xl border border-[#F4510B20] p-3 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs shadow-2xs">
            <div className="flex flex-wrap items-center gap-3 sm:gap-5 flex-1">
              {/* Header Tag */}
              <div className="flex items-center gap-2 font-black text-[#172B50] shrink-0">
                <Calendar className="w-4 h-4 text-[#F4510B]" />
                <span>Lead Status Rule (Auto)</span>
              </div>

              <div className="hidden lg:block w-px h-6 bg-[#172B5018]" />

              {/* Rule 1: Active 0-5 days */}
              <div
                onClick={() => {
                  setSelectedStatusFilter('Active');
                  setIsLeadFunnelModalOpen(false);
                }}
                className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity"
                title="Filter Active Leads"
              >
                <div className="w-5 h-5 rounded-full bg-[#E8F8F0] flex items-center justify-center text-[#10B981] shrink-0">
                  <Zap className="w-3 h-3" />
                </div>
                <div>
                  <span className="font-extrabold text-[#172B50]">Active: 0 – 14 days</span>
                  <span className="text-[11px] text-[#172B50]/60 block sm:inline sm:ml-1.5">
                    New enquiry, under follow-up
                  </span>
                </div>
              </div>

              <div className="hidden lg:block w-px h-6 bg-[#172B5018]" />

              {/* Rule 2: Stale > 14 days */}
              <div
                onClick={() => {
                  setSelectedStatusFilter('Stale');
                  setIsLeadFunnelModalOpen(false);
                }}
                className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity"
                title="Filter Stale Leads"
              >
                <div className="w-5 h-5 rounded-full bg-[#FEF3C7] flex items-center justify-center text-[#F59E0B] shrink-0">
                  <Clock className="w-3 h-3" />
                </div>
                <div>
                  <span className="font-extrabold text-[#172B50]">Stale: &gt; 14 days</span>
                  <span className="text-[11px] text-[#172B50]/60 block sm:inline sm:ml-1.5">
                    No response after 14 days
                  </span>
                </div>
              </div>

              <div className="hidden lg:block w-px h-6 bg-[#172B5018]" />

              {/* Rule 3: Lost */}
              <div
                onClick={() => {
                  setSelectedStatusFilter('Lost');
                  setIsLeadFunnelModalOpen(false);
                }}
                className="flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity"
                title="Filter Lost Leads"
              >
                <div className="w-5 h-5 rounded-full bg-[#FEE2E2] flex items-center justify-center text-[#EF4444] shrink-0">
                  <XCircle className="w-3 h-3" />
                </div>
                <div>
                  <span className="font-extrabold text-[#172B50]">Lost: No response for 30 days</span>
                  <span className="text-[11px] text-[#172B50]/60 block sm:inline sm:ml-1.5">
                    Automatically marked as Lost
                  </span>
                </div>
              </div>
            </div>

            {/* View Automation Logs Button */}
            <button
              type="button"
              onClick={() => setIsAutomationLogsModalOpen(true)}
              className="px-3.5 py-1.5 bg-white border border-[#172B5018] rounded-xl text-xs font-bold text-[#172B50] hover:bg-[#FFF5ED] hover:border-[#F4510B40] transition-colors flex items-center gap-1.5 shrink-0 self-start lg:self-center cursor-pointer shadow-2xs active:scale-95"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#172B50]" />
              <span>View Automation Logs</span>
            </button>
          </div>
        </div>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL 1: Add / Edit Enquiry                      */}
      {/* ======================================================== */}
      <Modal
        isOpen={isFormModalOpen}
        onClose={() => setIsFormModalOpen(false)}
        title={editingEnquiry ? `Edit Enquiry: ${editingEnquiry.code}` : 'New Enquiry'}
        titleAction={
          editingEnquiry ? null : (
            <button
              type="button"
              onClick={handleShareEnquiryLink}
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-white text-[#F4510B] border border-[#F4510B35] rounded-lg hover:bg-[#FFF5ED] hover:border-[#F4510B] transition-all cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Share Link</span>
            </button>
          )
        }
      >
        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Kid Name *</label>
              <input
                type="text"
                required
                value={formState.childName}
                onChange={(e) => setFormState({ ...formState, childName: e.target.value })}
                placeholder="e.g. Aarav Krishna"
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Parent Name *</label>
              <input
                type="text"
                required
                value={formState.parentName}
                onChange={(e) => setFormState({ ...formState, parentName: e.target.value })}
                placeholder="e.g. Rohit Krishna"
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Date of Birth</label>
              <DateInput
                value={formState.dob}
                onChange={(e) => handleDobChange(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Age (Years)</label>
              <input
                type="number"
                min="1"
                max="18"
                value={formState.childAge}
                readOnly={Boolean(formState.dob)}
                title={formState.dob ? 'Worked out from the date of birth' : undefined}
                onChange={(e) => changeAgeOrPlace({ childAge: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Gender</label>
              <AppSelect
                value={formState.gender}
                onChange={(e) => setFormState({ ...formState, gender: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              >
                <option value="">Select gender</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </AppSelect>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Contact Phone *</label>
              <input
                type="tel"
                required
                value={formState.phone}
                onChange={(e) => setFormState({ ...formState, phone: e.target.value })}
                placeholder="+91 98765 43210"
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Email ID</label>
              <input
                type="email"
                value={formState.email}
                onChange={(e) => setFormState({ ...formState, email: e.target.value })}
                placeholder="parent@example.com"
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Academy Location *</label>
              <AppSelect
                value={formState.center}
                onChange={(e) => changeAgeOrPlace({ center: e.target.value, preferredBatchId: '', demoDate: '', demoTime: '' })}
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              >
                <option value="">Select location</option>
                {commonLocations.map((loc) => (
                  <option key={loc.id} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </AppSelect>
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Sports Program</label>
              <AppSelect
                value={formState.interestedProgram}
                onChange={(e) => setFormState({ ...formState, interestedProgram: e.target.value, preferredBatchId: '', demoDate: '', demoTime: '' })}
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              >
                <option value="">Select program</option>
                {formPrograms.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </AppSelect>
              {formPrograms.length === 0 && <p className="mt-1 text-[11px] text-[#172B50]/60">No program for this age at this location. The enquiry can still be saved.</p>}
              {formAgeProblem && <p role="alert" className="mt-1 text-[11px] font-semibold text-red-600">{formAgeProblem}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Preferred Batch</label>
              <AppSelect
                value={formState.preferredBatchId}
                onChange={(e) => setFormState({ ...formState, preferredBatchId: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              >
                <option value="">Open / Unscheduled Batch</option>
                {availableFormBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.timeSlot || 'Batch'})
                  </option>
                ))}
              </AppSelect>
            </div>
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Lead Source</label>
              <AppSelect
                value={formState.source}
                onChange={(e) => setFormState({ ...formState, source: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              >
                {Object.values(ENQUIRY_SOURCES).map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </AppSelect>
            </div>
          </div>

          {!editingEnquiry && (
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Book a demo class (optional)</label>
              <DemoSlotPicker
                centerId={formRefs.centerId}
                programId={formRefs.programId}
                date={noDemoYet ? '' : formState.demoDate}
                time={noDemoYet ? '' : formState.demoTime}
                disabled={noDemoYet}
                onChange={({ demoDate, demoTime }) => setFormState((prev) => ({ ...prev, demoDate, demoTime }))}
              />
              {!formState.interestedProgram && <p className="mt-1 text-[11px] text-[#172B50]/60">Select a program to book a demo.</p>}
              {formAgeProblem && <p className="mt-1 text-[11px] text-[#172B50]/60">The enquiry can still be saved; book the demo after choosing a program that fits.</p>}
            </div>
          )}

          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1">Notes / Preferences</label>
            <textarea
              rows={2}
              value={formState.notes}
              onChange={(e) => setFormState({ ...formState, notes: e.target.value })}
              placeholder="e.g. Interested in trial session on weekends, previous sports experience..."
              className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
            />
          </div>

          <div className="pt-3 border-t border-[#172B5015] flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setIsFormModalOpen(false)}
              className="px-4 py-2 text-xs font-bold text-[#172B50] hover:bg-[#FFF5ED] rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 active:scale-95 transition-all cursor-pointer"
            >
              {editingEnquiry ? 'Update Enquiry' : 'Save Enquiry'}
            </button>
          </div>
        </form>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL 2: Import Leads Modal (CSV Parser)                */}
      {/* ======================================================== */}
      <Modal
        isOpen={isImportModalOpen}
        onClose={() => {
          setIsImportModalOpen(false);
          setImportPreview(null);
          setCsvText('');
        }}
        title="Import Enquiries"
        subtitle="Bulk import enquiries from CSV file or copy-pasted tabular records"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-[#FFF9F5] border border-[#F4510B25] flex items-center justify-between gap-3 text-xs">
            <div>
              <span className="font-bold text-[#172B50] block">Need the standard format template?</span>
              <span className="text-[11px] text-[#172B50]/70">
                Headers: Kid Name, Parent Name, Phone, Email ID, Program, Location, Age, Notes
              </span>
            </div>
            <button
              type="button"
              onClick={handleDownloadSampleCSV}
              className="px-3 py-1.5 bg-white border border-[#F4510B] text-[#F4510B] rounded-xl font-bold flex items-center gap-1.5 shadow-2xs hover:bg-[#FFF5ED] cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Sample CSV</span>
            </button>
          </div>

          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1">
              Upload CSV File
            </label>
            <input
              type="file"
              accept=".csv,.txt"
              onChange={handleFileUpload}
              className="w-full text-xs text-[#172B50] file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#172B50] file:text-white hover:file:bg-[#F4510B] file:cursor-pointer cursor-pointer border border-[#172B5020] rounded-xl p-2 bg-[#F8FAFC]"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1">
              Or Paste CSV / Tabular Text Directly
            </label>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => handleCSVTextChange(e.target.value)}
              placeholder="Kid Name,Parent Name,Phone,Email ID,Program,Location,Age,Notes&#10;Aarav Krishna,Rohit Krishna,+91 98765 43210,rohit@gmail.com,Football,KK NAGAR,6,Interested in trials"
              className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
            />
          </div>

          {importPreview && (
            <div className="space-y-2 pt-2 border-t border-[#172B5015]">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{importPreview.valid.length} Valid Leads Ready to Import</span>
                </span>
                {importPreview.errors.length > 0 && (
                  <span className="text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-4 h-4" />
                    <span>{importPreview.errors.length} Warning/Errors</span>
                  </span>
                )}
              </div>

              {/* Preview table snippet */}
              {importPreview.valid.length > 0 && (
                <div className="max-h-36 overflow-y-auto border border-[#172B5015] rounded-xl">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-[#F8FAFC] text-[#172B50] border-b border-[#172B5010]">
                      <tr>
                        <th className="p-2">Kid</th>
                        <th className="p-2">Parent</th>
                        <th className="p-2">Phone</th>
                        <th className="p-2">Program</th>
                        <th className="p-2">Location</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#172B500A]">
                      {importPreview.valid.slice(0, 5).map((row, i) => (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="p-2 font-bold text-[#172B50]">{row.childName}</td>
                          <td className="p-2">{row.parentName}</td>
                          <td className="p-2">{row.phone}</td>
                          <td className="p-2">{row.interestedProgram}</td>
                          <td className="p-2">{row.center}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <div className="pt-3 border-t border-[#172B5015] flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => {
                setIsImportModalOpen(false);
                setImportPreview(null);
                setCsvText('');
              }}
              className="px-4 py-2 text-xs font-bold text-[#172B50] hover:bg-[#FFF5ED] rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!importPreview || importPreview.valid.length === 0 || isImporting}
              onClick={handleConfirmImport}
              className="px-5 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
            >
              {isImporting ? 'Importing Leads...' : `Import ${importPreview?.valid.length || 0} Leads`}
            </button>
          </div>
        </div>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL 3: Convert to Scheduled Demo                      */}
      {/* ======================================================== */}
      <Modal
        isOpen={Boolean(demoModalEnquiry)}
        onClose={() => setDemoModalEnquiry(null)}
        title="Schedule Demo Class"
        subtitle={
          demoModalEnquiry
            ? `Scheduling trial for ${demoModalEnquiry.childName} (${demoModalEnquiry.center} • ${demoModalEnquiry.interestedProgram})`
            : ''
        }
      >
        {demoModalEnquiry && (
          <form onSubmit={handleSaveDemoFromEnquiry} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-1">
              <span className="font-bold block">Carried Forward from Lead:</span>
              {!isDemoEditMode ? (
                <div className="space-y-0.5">
                  <p>Location: <strong>{demoModalForm.location || demoModalEnquiry.center || demoModalEnquiry.location || '—'}</strong></p>
                  <p>Program: <strong>{demoModalForm.program || demoModalEnquiry.interestedProgram || demoModalEnquiry.program || '—'}</strong></p>
                  <p>Contact: <strong>{demoModalForm.contact || demoModalEnquiry.phone || '—'}</strong></p>
                </div>
              ) : (
                <p className="text-[11px] text-blue-800">
                  Editing demo session details below. Changes will apply to this demo session without altering the original enquiry.
                </p>
              )}
            </div>

            {!isDemoEditMode ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#172B5014]">
                    <span className="text-[10px] font-bold uppercase text-[#172B50]/60 block">Demo Date</span>
                    <span className="font-bold text-[#172B50]">{demoModalForm.demoDate || '—'}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#172B5014]">
                    <span className="text-[10px] font-bold uppercase text-[#172B50]/60 block">Session Time</span>
                    <span className="font-bold text-[#172B50]">{demoModalForm.demoTime || '—'}</span>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#172B5014] text-xs">
                  <span className="text-[10px] font-bold uppercase text-[#172B50]/60 block mb-0.5">Session Goals / Notes</span>
                  <span className="text-[#172B50]/85">{demoModalForm.notes || 'No specific notes added.'}</span>
                </div>

                <div className="pt-3 border-t border-[#172B5015] flex items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDemoEditDraft({
                        location: demoModalForm.location || demoModalEnquiry.center || demoModalEnquiry.location || '',
                        program: demoModalForm.program || demoModalEnquiry.interestedProgram || demoModalEnquiry.program || '',
                        contact: demoModalForm.contact || demoModalEnquiry.phone || '',
                        demoDate: demoModalForm.demoDate,
                        demoTime: demoModalForm.demoTime,
                        notes: demoModalForm.notes || '',
                      });
                      setIsDemoEditMode(true);
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] bg-[#FFF4E8] border border-[#F4510B30] hover:bg-[#F4510B] hover:text-white transition-colors cursor-pointer"
                  >
                    Edit
                  </button>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsDemoEditMode(false);
                        setDemoModalEnquiry(null);
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 text-xs font-bold bg-[#172B50] text-white rounded-xl shadow-sm hover:bg-[#F4510B] cursor-pointer"
                    >
                      Confirm Demo Session
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-[#172B50] block mb-1">Academy Location *</label>
                    <AppSelect
                      required
                      value={demoEditDraft?.location || ''}
                      onChange={(e) => {
                        const { centerId } = resolveRefs({ center: e.target.value }, { centers: api.centers, programs: apiPrograms });
                        const program = apiPrograms.find((p) => p.name === demoEditDraft.program);
                        const keep = program && programFits(program, childAgeMonths(demoModalEnquiry, todayYmd), centerId);
                        setDemoEditDraft({ ...demoEditDraft, location: e.target.value, program: keep ? demoEditDraft.program : '', demoDate: '', demoTime: '' });
                      }}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white"
                    >
                      <option value="">Select Location</option>
                      {commonLocations.map((loc) => (
                        <option key={loc.id} value={loc.name}>{loc.name}</option>
                      ))}
                    </AppSelect>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#172B50] block mb-1">Sports Program *</label>
                    <AppSelect
                      required
                      value={demoEditDraft?.program || ''}
                      onChange={(e) => setDemoEditDraft({ ...demoEditDraft, program: e.target.value, demoDate: '', demoTime: '' })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white"
                    >
                      <option value="">Select Program</option>
                      {programsFor(apiPrograms, { ageMonths: childAgeMonths(demoModalEnquiry, todayYmd), centerId: draftRefs.centerId, chosen: demoEditDraft?.program }).map((p) => {
                        const name = p.name;
                        return <option key={p.id} value={name}>{name}</option>;
                      })}
                    </AppSelect>
                    {draftAgeProblem && <p role="alert" className="mt-1 text-[11px] font-semibold text-red-600">{draftAgeProblem}</p>}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-[#172B50] block mb-1">Parent Contact *</label>
                  <input
                    type="tel"
                    required
                    readOnly
                    title="The phone number identifies the lead; change it from the enquiry's Edit form."
                    value={demoEditDraft?.contact || ''}
                    onChange={(e) => setDemoEditDraft({ ...demoEditDraft, contact: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-slate-50 cursor-not-allowed"
                  />
                </div>

                <DemoSlotPicker
                  centerId={draftRefs.centerId}
                  programId={draftRefs.programId}
                  date={draftAgeProblem ? '' : demoEditDraft?.demoDate}
                  time={draftAgeProblem ? '' : demoEditDraft?.demoTime}
                  disabled={Boolean(draftAgeProblem)}
                  onChange={({ demoDate, demoTime }) => setDemoEditDraft((prev) => ({ ...prev, demoDate, demoTime }))}
                  allowManual
                  required
                />

                <div>
                  <label className="text-xs font-bold text-[#172B50] block mb-1">Session Goals / Notes</label>
                  <textarea
                    rows={2}
                    value={demoEditDraft?.notes || ''}
                    onChange={(e) => setDemoEditDraft({ ...demoEditDraft, notes: e.target.value })}
                    placeholder="Specific instructions or assessment focus..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
                  />
                </div>

                <div className="pt-3 border-t border-[#172B5015] flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDemoEditDraft(null);
                      setIsDemoEditMode(false);
                      if (!demoModalForm.demoDate) setDemoModalEnquiry(null); // nothing chosen yet: close
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (draftAgeProblem || !demoEditDraft?.demoDate || !demoEditDraft?.demoTime) return;
                      setDemoModalForm({
                        location: demoEditDraft.location,
                        program: demoEditDraft.program,
                        contact: demoEditDraft.contact,
                        demoDate: demoEditDraft.demoDate,
                        demoTime: demoEditDraft.demoTime,
                        notes: demoEditDraft.notes,
                      });
                      setDemoEditDraft(null);
                      setIsDemoEditMode(false);
                    }}
                    className="px-5 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </Modal>

      {/* ======================================================== */}
      {/* MODAL 4: Follow-up Logger                               */}
      {/* ======================================================== */}
      <Modal
        isOpen={Boolean(followUpModalEnquiry)}
        onClose={() => setFollowUpModalEnquiry(null)}
        title="Add Parent Follow-up"
        subtitle={
          followUpModalEnquiry
            ? `Logging outreach for ${followUpModalEnquiry.childName} (Parent: ${followUpModalEnquiry.parentName})`
            : ''
        }
      >
        {followUpModalEnquiry && (
          <form onSubmit={handleSaveFollowUp} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Contact Channel *</label>
                <AppSelect
                  value={followUpForm.type}
                  onChange={(e) => setFollowUpForm({ ...followUpForm, type: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5025] text-[#172B50]"
                >
                  <option value="Phone Call">Phone Call</option>
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="Email">Email</option>
                  <option value="In-Person Meeting">In-Person Meeting</option>
                </AppSelect>
              </div>
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Interaction Date *</label>
                <DateInput
                  required
                  value={followUpForm.date}
                  onChange={(e) => setFollowUpForm({ ...followUpForm, date: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5025] text-[#172B50]"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Parent Response Outcome</label>
              <AppSelect
                value={followUpForm.outcome}
                onChange={(e) => setFollowUpForm({ ...followUpForm, outcome: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5025] text-[#172B50]"
              >
                <option value="Interested - Trial Requested">Interested - Trial Requested</option>
                <option value="Interested - Deciding on Schedule">Interested - Deciding on Schedule</option>
                <option value="Call Back Later">Call Back Later</option>
                <option value="Not Reachable / Busy">Not Reachable / Busy</option>
                <option value="Not Interested at this time">Not Interested at this time</option>
              </AppSelect>
            </div>

            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Follow-up Notes / Summary</label>
              <textarea
                rows={3}
                required
                value={followUpForm.notes}
                onChange={(e) => setFollowUpForm({ ...followUpForm, notes: e.target.value })}
                placeholder="Parent confirmed they will attend weekend session, prefers morning slot..."
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5025] text-[#172B50]"
              />
            </div>

            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2">
              <input
                type="checkbox"
                id="parentRespondedCheck"
                checked={followUpForm.parentResponded}
                onChange={(e) => setFollowUpForm({ ...followUpForm, parentResponded: e.target.checked })}
                className="w-4 h-4 rounded border-gray-300 text-[#10B981] focus:ring-[#10B981] cursor-pointer"
              />
              <label htmlFor="parentRespondedCheck" className="text-xs text-emerald-900 font-bold cursor-pointer">
                Parent responded (resets inactivity timer to 0 days, restores Active status)
              </label>
            </div>

            <div className="pt-3 border-t border-[#172B5015] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setFollowUpModalEnquiry(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 cursor-pointer"
              >
                Save Follow-up
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ======================================================== */}
      {/* MODAL 5: Manual Status Update                           */}
      {/* ======================================================== */}
      <Modal
        isOpen={Boolean(statusUpdateEnquiry)}
        onClose={() => {
          setStatusUpdateEnquiry(null);
          setStatusSavedSuccess(null);
        }}
        title={statusSavedSuccess ? "Status Updated Successfully" : "Update Lead Status"}
        subtitle={statusUpdateEnquiry ? `Changing status for ${statusUpdateEnquiry.childName} (${statusUpdateEnquiry.code})` : ''}
      >
        {statusUpdateEnquiry && (
          statusSavedSuccess ? (
            <div className="py-2 space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-extrabold text-[#172B50]">
                    Status Updated to {statusSavedSuccess.newStatus}
                  </h4>
                  <p className="text-xs text-[#172B50] opacity-80 mt-1 leading-relaxed">
                    Lead <strong>{statusUpdateEnquiry.childName} ({statusUpdateEnquiry.code})</strong> has been successfully updated.
                    {statusSavedSuccess.demoId && (
                      <span className="block mt-1 font-bold text-emerald-800">
                        Linked Demo Record: {statusSavedSuccess.demoId} in Demo Management.
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#172B5015] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setStatusUpdateEnquiry(null);
                    setStatusSavedSuccess(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
                >
                  Stay on Enquiry List
                </button>
                {statusSavedSuccess.demoId && (
                  <button
                    type="button"
                    onClick={() => {
                      const dId = statusSavedSuccess.demoId;
                      setStatusUpdateEnquiry(null);
                      setStatusSavedSuccess(null);
                      handleNavigateToDemo(dId);
                    }}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-extrabold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 active:scale-95 cursor-pointer"
                  >
                    <span>View in Demo Management</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveStatusUpdate} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">New Status</label>
                <AppSelect
                  value={newStatusChoice}
                  onChange={(e) => setNewStatusChoice(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5025] text-[#172B50]"
                >
                  <option value={LEAD_STATUS.ACTIVE}>Active Lead (0-14 days)</option>
                  <option value={LEAD_STATUS.STALE}>Stale Lead (&gt; 14 days)</option>
                  <option value={LEAD_STATUS.DEMO_REQUESTED}>Demo Scheduled</option>
                  <option value={LEAD_STATUS.DEMO_ATTENDED}>Demo Attended</option>
                  <option value={LEAD_STATUS.CONVERTED}>Converted (Enrolled)</option>
                  <option value={LEAD_STATUS.LOST}>Lost Lead</option>
                </AppSelect>
              </div>

              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Reason for Status Change</label>
                <textarea
                  rows={2}
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  placeholder="Parent confirmed relocation, scheduling conflict, etc."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5025] text-[#172B50]"
                />
              </div>

              <div className="pt-3 border-t border-[#172B5015] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setStatusUpdateEnquiry(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold bg-[#172B50] text-white rounded-xl shadow-sm hover:bg-[#F4510B] cursor-pointer"
                >
                  Update Status
                </button>
              </div>
            </form>
          )
        )}
      </Modal>

      {/* ======================================================== */}
      {/* MODAL 6: Activity History Timeline                      */}
      {/* ======================================================== */}
      <Modal
        isOpen={Boolean(activityHistoryEnquiry)}
        onClose={() => setActivityHistoryEnquiry(null)}
        title="Activity History Timeline"
        subtitle={activityHistoryEnquiry ? `${activityHistoryEnquiry.childName} • ${activityHistoryEnquiry.code} • ${activityHistoryEnquiry.center}` : ''}
        maxWidth="max-w-2xl"
      >
        {activityHistoryEnquiry && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-[#FFF9F5] border border-[#F4510B20] flex items-center justify-between text-xs">
              <span className="font-bold text-[#172B50]">
                Current Status:{' '}
                <strong className="text-[#F4510B]">{statusLabel(activityHistoryEnquiry.resolvedStatus)}</strong>
              </span>
              <span className="text-[#172B50]/70">
                Inactivity:{' '}
                <strong>
                  {activityHistoryEnquiry.daysSinceResponse}{' '}
                  {activityHistoryEnquiry.daysSinceResponse === 1 ? 'day' : 'days'}
                </strong>
              </span>
            </div>

            {currentActivities.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#172B50]/60">
                No past activities recorded yet.
              </div>
            ) : (
              <div className="relative border-l-2 border-[#172B5015] ml-4 space-y-4 py-2">
                {currentActivities.map((act, index) => (
                  <div key={index} className="relative pl-6">
                    {/* Circle Node */}
                    <div className="absolute -left-[9px] top-1 w-4 h-4 rounded-full bg-[#F4510B] border-2 border-white shadow-2xs" />
                    <div className="bg-white p-3 rounded-xl border border-[#172B5012] shadow-2xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-xs text-[#172B50]">{act.type}</span>
                        <span className="text-[10px] text-[#172B50]/50 font-medium">
                          {formatDisplayDate(act.timestamp)}
                        </span>
                      </div>
                      <p className="text-xs text-[#172B50]/80 mt-1">{act.description}</p>
                      {act.author && (
                        <span className="text-[10px] text-[#F4510B] font-bold block mt-1">
                          By: {act.author}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-[#172B5015] flex items-center justify-end">
              <button
                type="button"
                onClick={() => setActivityHistoryEnquiry(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-[#172B50] text-white hover:bg-[#F4510B] cursor-pointer"
              >
                Close History
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ======================================================== */}
      {/* MODAL 7: Automation Logs                                */}
      {/* ======================================================== */}
      <Modal
        isOpen={isAutomationLogsModalOpen}
        onClose={() => setIsAutomationLogsModalOpen(false)}
        title="Automatic Lead Status Logs"
        subtitle="Audit logs of automated and rule-based status transitions"
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center justify-between">
            <span>
              Rules active: <strong>Active (0-14 days)</strong>, <strong>Stale (&gt; 14 days)</strong>, and <strong>Lost (no response for 5 days)</strong>.
            </span>
            <button
              type="button"
              onClick={() => {
                clearAutomationLogs();
                setAutomationLogs([]);
                addToast('Automation logs cleared.', 'info');
              }}
              className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
            >
              Clear Logs
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto border border-[#172B5015] rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#172B50] border-b border-[#172B5010]">
                <tr>
                  <th className="p-2.5">Timestamp</th>
                  <th className="p-2.5">Lead / Enquiry</th>
                  <th className="p-2.5">Transition</th>
                  <th className="p-2.5">Applied Rule</th>
                  <th className="p-2.5">Reason / Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172B500C]">
                {automationLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-[#172B50]/60">
                      No automated status change logs recorded yet.
                    </td>
                  </tr>
                ) : (
                  automationLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="p-2.5 text-[11px] text-[#172B50]/60 whitespace-nowrap">
                        {formatDisplayDate(log.timestamp)}
                      </td>
                      <td className="p-2.5 font-bold text-[#172B50] whitespace-nowrap">
                        {log.childName} ({log.enquiryId})
                      </td>
                      <td className="p-2.5 whitespace-nowrap">
                        <span className="text-[11px] font-bold bg-[#172B500A] px-2 py-0.5 rounded text-[#172B50]">
                          {log.fromStatus} → {log.toStatus}
                        </span>
                      </td>
                      <td className="p-2.5 font-bold text-[#F4510B] text-[11px] whitespace-nowrap">
                        {log.rule}
                      </td>
                      <td className="p-2.5 text-[11px] text-[#172B50]/80">
                        {log.reason}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="pt-3 border-t border-[#172B5015] flex items-center justify-end">
            <button
              type="button"
              onClick={() => setIsAutomationLogsModalOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-[#172B50] text-white hover:bg-[#F4510B] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>

      {/* ======================================================== */}
      {/* MODAL 8: Enquiry Full Details View                      */}
      {/* ======================================================== */}
      <Modal
        isOpen={Boolean(detailEnquiry)}
        onClose={() => setDetailEnquiryId(null)}
        title={detailEnquiry ? `Kid Journey Details: ${detailEnquiry.code}` : 'Enquiry Details'}
        subtitle={
          detailEnquiry
            ? `${detailEnquiry.center} • ${detailEnquiry.interestedProgram} • Status: ${statusLabel(detailEnquiry.resolvedStatus)}`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {detailEnquiry && (() => {
          const activities = detailActivities;
          const daysText = `${detailEnquiry.daysSinceResponse ?? 0} ${detailEnquiry.daysSinceResponse === 1 ? 'day' : 'days'}`;
          const lastResponseText = formatDisplayDate(detailEnquiry.lastParentResponse || detailEnquiry.enquiryDate || detailEnquiry.createdAt);
          const enquiryDateText = formatDisplayDate(detailEnquiry.enquiryDate || detailEnquiry.createdAt);

          return (
            <div className="space-y-4 text-xs">
              {/* 1. Header Banner: ID, Enquiry Date, Status & Source */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-[#FFF9F5] border border-[#F4510B20]">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-[#172B50]/60 block">Unified Journey ID</span>
                    <span className="font-black text-sm text-[#172B50]">{detailEnquiry.code}</span>
                  </div>
                  <div className="h-6 w-px bg-[#172B5015]" />
                  <div>
                    <span className="text-[10px] font-bold uppercase text-[#172B50]/60 block">Enquiry Date</span>
                    <span className="font-bold text-[#172B50]">{enquiryDateText}</span>
                  </div>
                  <div className="h-6 w-px bg-[#172B5015]" />
                  <div>
                    <span className="text-[10px] font-bold uppercase text-[#172B50]/60 block">Source</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white border border-[#172B5020] text-[#172B50]">
                      {detailEnquiry.source || 'Manual Desk'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase text-[#172B50]/60">Status:</span>
                  <span className="px-2.5 py-1 rounded-full text-xs font-black bg-[#172B50] text-white">
                    {statusLabel(detailEnquiry.resolvedStatus)}
                  </span>
                </div>
              </div>

              {/* 2. Grid: Child Information & Parent / Contact Information */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Child Information */}
                <div className="bg-white p-3.5 rounded-2xl border border-[#172B5015] space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[#F4510B] font-bold text-[11px] uppercase tracking-wider">
                    <User className="w-3.5 h-3.5" />
                    <span>Kid Information</span>
                  </div>
                  <p className="text-sm font-black text-[#172B50]">{detailEnquiry.childName}</p>
                  <div className="space-y-0.5 text-[#172B50]/80">
                    <p><strong className="text-[#172B50]">Age:</strong> {detailEnquiry.childAge || 6} Years</p>
                    <p><strong className="text-[#172B50]">Gender:</strong> {detailEnquiry.gender || 'Not specified'}</p>
                    {detailEnquiry.dob && <p><strong className="text-[#172B50]">DOB:</strong> {detailEnquiry.dob}</p>}
                  </div>
                </div>

                {/* Parent / Contact Information */}
                <div className="bg-white p-3.5 rounded-2xl border border-[#172B5015] space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[#F4510B] font-bold text-[11px] uppercase tracking-wider">
                    <Users className="w-3.5 h-3.5" />
                    <span>Parent / Contact</span>
                  </div>
                  <p className="text-sm font-black text-[#172B50]">{detailEnquiry.parentName}</p>
                  <div className="space-y-1 text-[#172B50]/80">
                    <div className="flex items-center gap-2">
                      <Phone className="w-3 h-3 text-[#F4510B]" />
                      <span className="font-semibold">{detailEnquiry.phone}</span>
                      <a
                        href={`https://wa.me/${(detailEnquiry.phone || '').replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#10B981]/10 text-[#059669] hover:bg-[#10B981]/20 font-bold text-[10px]"
                        title="Open WhatsApp chat"
                      >
                        <MessageSquare className="w-2.5 h-2.5" />
                        <span>Chat</span>
                      </a>
                    </div>
                    <div className="flex items-center gap-2">
                      <Mail className="w-3 h-3 text-[#172B50]/60" />
                      <span className="truncate">{detailEnquiry.email || '—'}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. Program, Location & Response Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl border border-[#172B5015] bg-[#F8FAFC]">
                  <span className="text-[10px] font-bold uppercase text-[#172B50]/60 block">Selected Program</span>
                  <span className="font-bold text-[#172B50] block mt-0.5">
                    {detailEnquiry.interestedProgram || detailEnquiry.program || 'Junior Football Champions'}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-[#172B5015] bg-[#F8FAFC]">
                  <span className="text-[10px] font-bold uppercase text-[#172B50]/60 block">Location</span>
                  <span className="font-black text-[#F4510B] block mt-0.5">
                    {(detailEnquiry.center || detailEnquiry.location || 'KK NAGAR')
                      .split(' ')
                      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
                      .join(' ')}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-[#172B5015] bg-[#F8FAFC]">
                  <span className="text-[10px] font-bold uppercase text-[#172B50]/60 block">Last Parent Response</span>
                  <span className="font-bold text-[#172B50] block mt-0.5">{lastResponseText}</span>
                </div>
                <div className="p-3 rounded-xl border border-[#172B5015] bg-[#F8FAFC]">
                  <span className="text-[10px] font-bold uppercase text-[#172B50]/60 block">Days Since Enquiry</span>
                  <span className={`inline-block mt-0.5 ${getDaysBadgeStyle(detailEnquiry.daysSinceResponse, detailEnquiry.resolvedStatus)}`}>
                    {daysText}
                  </span>
                </div>
              </div>

              {/* 4. Follow-up History and Notes */}
              <div className="bg-white p-3.5 rounded-2xl border border-[#172B5015] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[#172B50] font-black text-xs">
                    <Clock className="w-3.5 h-3.5 text-[#F4510B]" />
                    <span>Follow-up History &amp; Notes</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenFollowUp(detailEnquiry);
                      setDetailEnquiryId(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFF5ED] text-[#F4510B] border border-[#F4510B30] text-[11px] font-bold hover:bg-[#F4510B] hover:text-white cursor-pointer transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Follow-up</span>
                  </button>
                </div>

                {/* Notes Block */}
                {detailEnquiry.notes ? (
                  <div className="p-2.5 bg-[#FFF9F5] rounded-xl border border-[#F4510B20] text-xs">
                    <span className="text-[10px] font-bold uppercase text-[#172B50]/60 block mb-0.5">Enquiry Notes:</span>
                    <p className="text-[#172B50]/85 whitespace-pre-wrap leading-relaxed">{detailEnquiry.notes}</p>
                  </div>
                ) : (
                  <div className="p-2 bg-[#F8FAFC] rounded-xl border border-[#172B5010] text-[#172B50]/60 text-[11px] italic">
                    No general intake notes recorded.
                  </div>
                )}

                {/* Follow-up / Activity Timeline Items */}
                <div className="space-y-2 pt-1">
                  <span className="text-[10px] font-bold uppercase text-[#172B50]/60 block">Recent Activity Log:</span>
                  {activities && activities.length > 0 ? (
                    <div className="max-h-40 overflow-y-auto space-y-2 pr-1">
                      {activities.slice(0, 4).map((act) => (
                        <div key={act.id} className="p-2 rounded-xl bg-[#F8FAFC] border border-[#172B5010] flex items-start justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-extrabold text-[#172B50] text-[11px]">{act.type}</span>
                              <span className="text-[10px] text-[#172B50]/50">• {act.author || 'Admin'}</span>
                            </div>
                            <p className="text-[#172B50]/75 text-[11px] leading-snug">{act.description}</p>
                          </div>
                          <span className="text-[10px] text-[#172B50]/50 whitespace-nowrap shrink-0">
                            {formatDisplayDate(act.timestamp)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#172B50]/60 italic">No previous follow-up interactions logged yet.</p>
                  )}
                </div>
              </div>

              {/* 5. Footer Actions */}
              <div className="pt-3 border-t border-[#172B5015] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`https://wa.me/${(detailEnquiry.phone || '').replace(/[^0-9]/g, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      addEnquiryActivity(detailEnquiry.id, {
                        type: 'WhatsApp Initiated',
                        description: `Direct WhatsApp message to ${detailEnquiry.phone}`,
                        author: 'Admin Desk',
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 text-[#059669] hover:bg-[#10B981]/20 font-bold text-xs cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenEditModal(detailEnquiry);
                      setDetailEnquiryId(null);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-[#172B5020] text-xs font-bold text-[#172B50] hover:bg-[#FFF5ED] cursor-pointer"
                  >
                    Edit Enquiry
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenActivityHistory(detailEnquiry);
                      setDetailEnquiryId(null);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-[#172B5020] text-xs font-bold text-[#172B50] hover:bg-[#FFF5ED] cursor-pointer"
                  >
                    Activity History
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {(() => {
                    const detailLinkedDemo = demos.find(
                      (d) => d.id === detailEnquiry.demoId || d.enquiryId === detailEnquiry.id
                    );
                    if (detailLinkedDemo) {
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            const dId = detailLinkedDemo.id;
                            setDetailEnquiryId(null);
                            handleNavigateToDemo(dId);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#F4510B35] bg-[#FFF4E8] text-[#F4510B] hover:bg-[#FFE8D5] text-xs font-extrabold cursor-pointer shadow-2xs"
                        >
                          <span>View in Demo{detailLinkedDemo.demoCount > 1 ? ` (Demo ${detailLinkedDemo.demoNo})` : ""}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      );
                    }
                    return null;
                  })()}
                  {detailEnquiry.resolvedStatus !== LEAD_STATUS.CONVERTED && (
                    <button
                      type="button"
                      onClick={() => {
                        openEnrollConfirmation(detailEnquiry);
                        setDetailEnquiryId(null);
                      }}
                      className="px-4 py-1.5 rounded-xl text-xs font-bold bg-[#F4510B] text-white hover:brightness-110 cursor-pointer shadow-2xs"
                    >
                      Enroll Kid
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailEnquiryId(null)}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#172B50] text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* ======================================================== */}
      {/* MODAL 9: Enroll Student Confirmation & Result           */}
      {/* ======================================================== */}
      <Modal
        isOpen={Boolean(enrollModalEnquiry)}
        onClose={() => {
          setEnrollModalEnquiry(null);
          setEnrollmentResult(null);
        }}
        title={enrollmentResult ? 'Kid Enrolled Successfully' : 'Confirm Kid Enrollment'}
        subtitle={
          enrollmentResult
            ? `Kid profile and parent credentials established`
            : enrollModalEnquiry
            ? `Converting lead ${enrollModalEnquiry.code} into active enrolled kid`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {enrollmentResult ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 font-black text-sm">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span>Enrollment Successful!</span>
              </div>
              <p className="text-xs">
                <strong>{enrollmentResult.student?.name}</strong> is now enrolled at{' '}
                <strong>{enrollmentResult.student?.center}</strong>.
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                <div>
                  Kid ID: <strong>{enrollmentResult.student?.id}</strong>
                </div>
                <div>
                  Parent ID: <strong>{enrollmentResult.parent?.id}</strong>
                </div>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end">
              <button
                type="button"
                onClick={() => {
                  setEnrollModalEnquiry(null);
                  setEnrollmentResult(null);
                }}
                className="px-5 py-2 text-xs font-bold bg-[#172B50] text-white rounded-xl hover:bg-[#F4510B] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          enrollModalEnquiry && (
            <form onSubmit={handleConfirmEnrollment} className="space-y-4">
              {enrollErrors.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs space-y-1">
                  <div className="font-bold">Please resolve the following:</div>
                  <ul className="list-disc list-inside">
                    {enrollErrors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#172B50] block mb-1">Location *</label>
                  <AppSelect
                    value={enrollOverrides.center || enrollModalEnquiry.center}
                    onChange={(e) => setEnrollOverrides({ ...enrollOverrides, center: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5025] text-[#172B50]"
                  >
                    {commonLocations.map((loc) => (
                      <option key={loc.id} value={loc.name}>
                        {loc.name}
                      </option>
                    ))}
                  </AppSelect>
                </div>
                <div>
                  <label className="text-xs font-bold text-[#172B50] block mb-1">Program *</label>
                  <AppSelect
                    value={enrollOverrides.interestedProgram || enrollModalEnquiry.interestedProgram}
                    onChange={(e) => setEnrollOverrides({ ...enrollOverrides, interestedProgram: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5025] text-[#172B50]"
                  >
                    <option value="">Select program</option>
                    {apiPrograms.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name}
                      </option>
                    ))}
                  </AppSelect>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Assigned Training Batch</label>
                <AppSelect
                  value={enrollOverrides.preferredBatchId || enrollModalEnquiry.preferredBatchId}
                  onChange={(e) => setEnrollOverrides({ ...enrollOverrides, preferredBatchId: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5025] text-[#172B50]"
                >
                  <option value="">Select a batch</option>
                  {availableEnrollBatches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.center} • {b.timeSlot || 'Session'})
                    </option>
                  ))}
                </AppSelect>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-[#172B50] block mb-1">Start Date *</label>
                  <DateInput
                    value={enrollOverrides.startDate || ''}
                    onChange={(e) => setEnrollOverrides({ ...enrollOverrides, startDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5025] text-[#172B50]"
                  />
                </div>
                {!enrollModalEnquiry.dob && (
                  <div>
                    <label className="text-xs font-bold text-[#172B50] block mb-1">Kid Date of Birth *</label>
                    <DateInput
                      value={enrollOverrides.dob || ''}
                      max={todayYmd}
                      onChange={(e) => setEnrollOverrides({ ...enrollOverrides, dob: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5025] text-[#172B50]"
                    />
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2 text-xs font-semibold text-[#172B50] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(enrollOverrides.consent)}
                  onChange={(e) => setEnrollOverrides({ ...enrollOverrides, consent: e.target.checked })}
                  className="mt-0.5 w-3.5 h-3.5 accent-[#F4510B] cursor-pointer"
                />
                <span>The parent has signed the paper consent form for processing the kid&apos;s data.</span>
              </label>
              <WhatsAppConsentFields
                utility={enrollOverrides.whatsappConsent}
                marketing={enrollOverrides.whatsappMarketingConsent}
                onChange={(c) => setEnrollOverrides({ ...enrollOverrides, whatsappConsent: c.utility, whatsappMarketingConsent: c.marketing })}
              />

              <div className="pt-3 border-t border-[#172B5015] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEnrollModalEnquiry(null)}
                  className="px-4 py-2 text-xs font-bold text-[#172B50] hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingEnrollment}
                  className="px-5 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 active:scale-95 disabled:opacity-40 cursor-pointer"
                >
                  {isSubmittingEnrollment ? 'Enrolling...' : 'Confirm & Complete Enrollment'}
                </button>
              </div>
            </form>
          )
        )}
      </Modal>
    </div>
  );
}
