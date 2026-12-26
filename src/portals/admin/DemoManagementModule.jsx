import React, { useCallback, useMemo, useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  Clock,
  MapPin,
  UserCheck,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  XCircle,
  RotateCcw,
  ArrowRight,
  UserPlus,
  History,
  FileText,
  Eye,
  Edit2,
  CalendarDays,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  GraduationCap,
  X,
  ChevronDown,
  Check,
  PlayCircle,
  MoreHorizontal,
  Info,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import { useCrm } from '../../context/CrmContext';
import { useEnquiryApi } from '../../features/enquiries/useEnquiryApi';
import Modal from '../../components/common/Modal';
import KpiCard from '../../components/common/KpiCard';
import { ageBandProblem, childAgeMonths, demoRef, programFits, programsFor, resolveRefs } from '../../features/enquiries/enquiryAdapter';
import DemoSlotPicker, { clockLabel } from '../../features/enquiries/DemoSlotPicker';
import { formatDisplayDate } from '../../services/enquiryFunnelService';
import { getCommonLocations } from '../../services/locationService';
import {
  DEMO_STATUSES,
  DEMO_STATUS_CONFIG,
  CONVERSION_STAGES,
  CONVERSION_STAGE_CONFIG,
  calculateAgeFromDob,
  calculateDemoMetrics,
} from '../../services/demoService';
import { DateInput, TimeInput } from '../../components/common/DateTimeInputs';
import AppSelect from '../../components/common/AppSelect';
import { packPayment } from '../../features/plans/planClasses';
import PlanPicker, { useProgramPlans } from '../../features/plans/PlanPicker';
import WhatsAppConsentFields from '../../components/common/WhatsAppConsentFields';
import AddPaymentModal from './AddPaymentModal';
import { recordPayment } from '../../services/payments';
import { activateEnrolment } from '../../services/kids';
import { useQueryClient } from '@tanstack/react-query';

const formatDateLabel = (ymdStr) => {
  if (!ymdStr) return '';
  try {
    const [y, m, d] = ymdStr.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  } catch (err) {
    return ymdStr;
  }
};

// What the server records: the statuses a demo can have, and the ones the Admin may set (a move is "Reschedule").
const SETTABLE_STATUSES = [DEMO_STATUSES.ATTENDED, DEMO_STATUSES.NO_SHOW, DEMO_STATUSES.CANCELLED];
const LISTED_STATUSES = [DEMO_STATUSES.SCHEDULED, DEMO_STATUSES.RESCHEDULED, ...SETTABLE_STATUSES];

/** 42 -> "3 yrs 6 mo", 12 -> "1 yr". */
const ageLabel = (months) => {
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y === 0) return `${m} mo`;
  return `${y} yr${y === 1 ? '' : 's'}${m ? ` ${m} mo` : ''}`;
};

export default function DemoManagementModule({ initialFilterLocation = 'All' }) {
  const {
    navigateToPersonRecord,
    setCurrentView,
    addToast,
    focusedRecord,
    setFocusedRecord,
  } = useCrm();

  // Demos, leads, centres and programs come from the API (leads module).
  const api = useEnquiryApi();
  const { enquiries, demos, bookFromForm, reschedule, editDemo, setDemoStatus, assignCoach, enrollLead, closeLead } = api;
  const apiPrograms = api.programs;
  const activeLocations = useMemo(
    () => api.centers.map((c) => ({ id: c.id, name: c.name.toUpperCase(), city: c.city || '', courts: [], status: 'Active' })),
    [api.centers]
  );
  const commonLocations = activeLocations;
  useEffect(() => {
    if (api.error) addToast(api.error.message || 'Could not load demos.', 'error');
  }, [api.error]); // eslint-disable-line react-hooks/exhaustive-deps
  const todayYmd = new Date().toLocaleDateString('en-CA');

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterLocation, setFilterLocation] = useState(initialFilterLocation);
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterProgram, setFilterProgram] = useState('All');
  const [filterCoach, setFilterCoach] = useState('All');
  const [filterDate, setFilterDate] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  // Active conversion dropdown menu
  const [activeConversionDropdown, setActiveConversionDropdown] = useState(null);
  // Converting a demo that is not marked attended yet: ask first, then mark it attended and open the enrol dialog
  const [attendConfirm, setAttendConfirm] = useState(null);
  const [attendBusy, setAttendBusy] = useState(false);
  const [conversionDropdownCoords, setConversionDropdownCoords] = useState({ top: 0, left: 0 });

  // Three-dot actions menu of a row (drawn on the page body so the table never clips it)
  const [actionMenu, setActionMenu] = useState(null); // { id, top, left }
  const openActionMenu = (e, demoId) => {
    e.stopPropagation();
    setActiveConversionDropdown(null);
    if (actionMenu?.id === demoId) {
      setActionMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 210;
    const menuHeight = 190;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const left = Math.max(8, Math.min(rect.right - menuWidth, vw - menuWidth - 8));
    const top = vh - rect.bottom < menuHeight && rect.top > menuHeight ? Math.max(8, rect.top - menuHeight - 6) : rect.bottom + 6;
    setActionMenu({ id: demoId, top, left });
  };

  const openConversionDropdown = (e, demoId) => {
    setActionMenu(null);
    e.stopPropagation();
    if (activeConversionDropdown === demoId) {
      setActiveConversionDropdown(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 200;
    const menuHeight = 220;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

    const left = Math.max(8, Math.min(rect.left, vw - menuWidth - 8));
    const spaceBelow = vh - rect.bottom;
    const top = spaceBelow < menuHeight && rect.top > menuHeight
      ? Math.max(8, rect.top - menuHeight - 6)
      : Math.min(vh - menuHeight - 8, rect.bottom + 6);

    setConversionDropdownCoords({ top, left });
    setActiveConversionDropdown(demoId);
  };

  useEffect(() => {
    const handleGlobalClick = () => {
      setActiveConversionDropdown(null);
      setActionMenu(null);
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setActiveConversionDropdown(null);
        setActionMenu(null);
      }
    };
    window.addEventListener('click', handleGlobalClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', handleGlobalClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // The stage shown is worked out from the lead and the demo. Choosing one performs the matching action.
  const handleUpdateConversionStage = async (demoId, stage) => {
    const target = demos.find((d) => d.id === demoId);
    if (!target) return;
    const lead = enquiries.find((l) => l.id === target.enquiryId);
    if (target.convertedToStudent) {
      addToast('This lead is already enrolled as a kid.', 'info');
      return;
    }
    const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const isBooked = target.status === 'Scheduled';
    switch (stage) {
      case 'Converted to Kid':
        if (target.status === 'Attended') handleOpenConvertModal(target);
        else if (!isBooked) addToast('This demo was missed or cancelled. Reschedule it, then mark it attended before enrolling.', 'info');
        else if (target.demoDate > todayIst) addToast(`This demo is on ${target.demoDate}. It can be marked attended on the demo day, then the kid can be enrolled.`, 'info');
        else setAttendConfirm(target);
        break;
      case 'Demo Attended':
      case 'Demo Absent': {
        const status = stage === 'Demo Attended' ? 'Attended' : 'No Show';
        if (isBooked && target.demoDate > todayIst) {
          addToast(`This demo is on ${target.demoDate}. You can mark it attended or absent on the demo day. If the parent wants another day, use Rescheduled Demo.`, 'info');
          break;
        }
        const res = await setDemoStatus(target, status, '');
        if (res.success) addToast(`${target.childName} marked as ${stage === 'Demo Attended' ? 'attended' : 'absent'}.`, 'success');
        break;
      }
      case 'Not Converted':
        if (!lead) break;
        if (await closeLead(lead)) addToast('Marked as not converted. The lead is closed.', 'info');
        break;
      case 'Re-demo Requested':
      case 'Pending Demo':
        // "Re-demo Requested" = the parent could not come and picks another day: that is a reschedule.
        if (target.status === 'Attended') addToast('This demo was attended, so it cannot be rescheduled.', 'info');
        else if (stage === 'Pending Demo' && isBooked) addToast('This demo is already pending (booked).', 'info');
        else handleOpenRescheduleModal(target);
        break;
      default:
        break;
    }
  };

  // Keep the open details panel in step with the latest data (for example after a coach is assigned)
  useEffect(() => {
    setDetailDemo((current) => (current ? demos.find((d) => d.id === current.id) || current : current));
  }, [demos]);

  // Focus navigation from other modules (e.g. Enquiry List -> View in Demo Management)
  useEffect(() => {
    if (focusedRecord && (focusedRecord.type === 'demo' || !focusedRecord.type) && focusedRecord.id) {
      const target = demos.find(
        (d) => d.id === focusedRecord.id || d.enquiryId === focusedRecord.id
      );
      if (target) {
        setDetailDemo(target);
        if (setFocusedRecord) setFocusedRecord(null);
      }
    }
  }, [focusedRecord, demos, setFocusedRecord]);

  // Add Demo Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addForm, setAddForm] = useState({
    enquiryId: '',
    childName: '',
    childAge: '',
    gender: '',
    dob: '',
    parentName: '',
    phone: '',
    email: '',
    location: '',
    program: '',
    demoDate: todayYmd,
    demoTime: '17:00',
    notes: '',
  });

  // Edit Demo Modal State
  const [editingDemo, setEditingDemo] = useState(null);
  const [editDemoForm, setEditDemoForm] = useState({
    childName: '',
    dob: '',
    childAge: '',
    gender: 'Male',
    parentName: '',
    phone: '',
    email: '',
    location: '',
    program: '',
    demoDate: '',
    demoTime: '',
    notes: '',
  });
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Reschedule Modal State
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [isRescheduling, setIsRescheduling] = useState(false);
  const rescheduleBusy = useRef(false);
  const [rescheduleForm, setRescheduleForm] = useState({
    demoDate: '',
    demoTime: '',
    location: '',
    coachId: '',
    coachName: '',
    rescheduleReason: '',
  });

  // Demo Details / History Modal State
  const [detailDemo, setDetailDemo] = useState(null);

  // Status Change Modal / Quick Action
  const [statusChangeTarget, setStatusChangeTarget] = useState(null);
  const [newStatusValue, setNewStatusValue] = useState(DEMO_STATUSES.COMPLETED);
  const [statusNote, setStatusNote] = useState('');

  // Convert to Student Confirmation Modal
  const [convertTarget, setConvertTarget] = useState(null);
  const [convertOverrides, setConvertOverrides] = useState({
    preferredBatchId: '',
    planId: '',
    notes: '',
    startDate: '',
    dob: '',
    consent: false,
    whatsappConsent: false,
    whatsappMarketingConsent: false,
  });
  const [convertResult, setConvertResult] = useState(null);
  // After enrolling: 'pay' (now or later) -> payment form -> 'activate' -> 'done'. The card flips at each step.
  const [convertStep, setConvertStep] = useState('pay');
  const [payOpen, setPayOpen] = useState(false);
  const [packActive, setPackActive] = useState(false);
  const [activating, setActivating] = useState(false);
  const queryClient = useQueryClient();
  const [conversionError, setConversionError] = useState(null);
  const [isConverting, setIsConverting] = useState(false);

  // Filtered Demos
  const filteredDemos = useMemo(() => {
    const list = demos;
    const query = searchTerm.trim().toLowerCase();

    return list.filter((d) => {
      const matchLoc = filterLocation === 'All' || d.location === filterLocation;
      const matchStatus =
        filterStatus === 'All' ||
        (filterStatus === 'Demo Requested'
          ? ['Demo Requested', 'Requested', 'Pending'].includes(d.status) || d.conversionStatus === 'Demo Requested'
          : filterStatus === 'Demo Attended'
          ? ['Demo Attended', 'Attended', 'Completed'].includes(d.status) || d.conversionStatus === 'Demo Attended'
          : filterStatus === 'Demo Not Attended'
          ? ['Demo Not Attended', 'Not Attended', 'No Show'].includes(d.status) || d.conversionStatus === 'Demo Not Attended'
          : d.status === filterStatus);
      const matchProg = filterProgram === 'All' || d.program === filterProgram;
      const scheduledDate = (d.demoDate || d.date || '').split('T')[0];
      const matchDate = !filterDate || scheduledDate === filterDate;
      const matchQuery =
        !query ||
        (d.displayId || '').toLowerCase().includes(query) ||
        (d.enquiryId && d.enquiryId.toLowerCase().includes(query)) ||
        d.childName.toLowerCase().includes(query) ||
        d.parentName.toLowerCase().includes(query) ||
        d.phone.includes(query);

      return matchLoc && matchStatus && matchProg && matchDate && matchQuery;
    });
  }, [
    demos,
    searchTerm,
    filterLocation,
    filterStatus,
    filterProgram,
    filterDate,
  ]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredDemos.length / pageSize));
  const paginatedDemos = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredDemos.slice(start, start + pageSize);
  }, [filteredDemos, currentPage, pageSize]);

  // Overall metrics
  const metrics = useMemo(() => {
    return calculateDemoMetrics(enquiries, demos);
  }, [enquiries, demos]);

  // Handlers
  const handleOpenAddModal = (fromEnquiry = null) => {
    if (fromEnquiry) {
      const derivedAge = fromEnquiry.dob
        ? calculateAgeFromDob(fromEnquiry.dob)
        : (fromEnquiry.childAge || '');
      setAddForm({
        enquiryId: fromEnquiry.id || '',
        childName: fromEnquiry.childName || '',
        childAge: derivedAge !== null ? String(derivedAge) : '',
        gender: fromEnquiry.gender || '',
        dob: fromEnquiry.dob || '',
        parentName: fromEnquiry.parentName || '',
        phone: fromEnquiry.phone || '',
        email: fromEnquiry.email || '',
        location: fromEnquiry.center || '',
        program: fromEnquiry.interestedProgram || '',
        demoDate: todayYmd,
        demoTime: '17:00',
        notes: fromEnquiry.notes ? `Enquiry note: ${fromEnquiry.notes}` : '',
      });
    } else {
      setAddForm({
        enquiryId: '',
        childName: '',
        childAge: '',
        gender: '',
        dob: '',
        parentName: '',
        phone: '',
        email: '',
        location: '',
        program: '',
        demoDate: todayYmd,
        demoTime: '17:00',
        notes: '',
      });
    }
    setIsAddModalOpen(true);
  };

  const centerIdOf = (location) => resolveRefs({ center: location }, { centers: api.centers, programs: apiPrograms }).centerId;
  const programsOf = (form) => programsFor(apiPrograms, { ageMonths: childAgeMonths(form, todayYmd), centerId: centerIdOf(form.location), chosen: form.program });
  // Date of birth or location changed: a program that no longer fits both is cleared.
  const withFittingProgram = (form) => {
    const program = apiPrograms.find((p) => p.name === form.program);
    return !program || programFits(program, childAgeMonths(form, todayYmd), centerIdOf(form.location)) ? form : { ...form, program: '' };
  };
  const addAgeProblem = ageBandProblem(apiPrograms.find((p) => p.name === addForm.program), childAgeMonths(addForm, todayYmd));

  const handleSaveAddDemo = async (e) => {
    e.preventDefault();
    const res = await bookFromForm(addForm);
    if (res.success) {
      addToast('Demo booked successfully.', 'success');
      setIsAddModalOpen(false);
    } else {
      addToast(res.error || 'Could not book the demo.', 'error');
    }
  };

  const handleOpenEditModal = (demo) => {
    setEditingDemo(demo);
    let autoAge = demo.childAge || '';
    if (!autoAge && demo.dob) {
      const calcAge = calculateAgeFromDob(demo.dob);
      if (calcAge !== null) autoAge = String(calcAge);
    }
    setEditDemoForm({
      childName: demo.childName || '',
      dob: demo.dob || '',
      childAge: autoAge,
      gender: demo.gender || '',
      parentName: demo.parentName || '',
      phone: demo.phone || '',
      email: demo.email || '',
      location: demo.location || activeLocations[0]?.name || 'KK NAGAR',
      program: demo.program || '',
      demoDate: demo.demoDate || todayYmd,
      demoTime: demo.demoTime || '17:00',
      notes: demo.notes || '',
    });
  };

  const handleSaveEditDemo = async (e) => {
    e.preventDefault();
    if (!editingDemo) return;
    setIsSavingEdit(true);
    const res = await editDemo(editingDemo, {
      ...editDemoForm,
      childName: (editDemoForm.childName || '').trim(),
      parentName: (editDemoForm.parentName || '').trim(),
      phone: (editDemoForm.phone || '').trim(),
      email: (editDemoForm.email || '').trim(),
      notes: (editDemoForm.notes || '').trim(),
    });
    setIsSavingEdit(false);
    if (res.success) {
      addToast('Demo details saved.', 'success');
      setEditingDemo(null);
    } else if (res.error) {
      addToast(res.error, 'error');
    }
  };

  const handleOpenRescheduleModal = (demo) => {
    setRescheduleTarget(demo);
    setRescheduleForm({
      demoDate: demo.demoDate,
      demoTime: demo.demoTime,
      location: demo.location,
      coachId: '',
      coachName: '',
      rescheduleReason: '',
    });
  };

  const handleSaveReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget || rescheduleBusy.current) return; // a second click while the first is still being saved
    rescheduleBusy.current = true;
    setIsRescheduling(true);
    try {
      const res = await reschedule(rescheduleTarget, rescheduleForm);
      if (res.success) {
        addToast('Demo rescheduled.', 'success');
        setRescheduleTarget(null);
      }
    } finally {
      rescheduleBusy.current = false;
      setIsRescheduling(false);
    }
  };

  const handleOpenStatusModal = (demo, defaultStatus) => {
    setStatusChangeTarget(demo);
    const wanted = defaultStatus || demo.status;
    setNewStatusValue(SETTABLE_STATUSES.includes(wanted) ? wanted : DEMO_STATUSES.ATTENDED);
    setStatusNote('');
  };

  const handleSaveStatusChange = async (e) => {
    e.preventDefault();
    if (!statusChangeTarget) return;
    const res = await setDemoStatus(statusChangeTarget, newStatusValue, statusNote);
    if (res.success) {
      addToast('Demo status updated.', 'success');
      setStatusChangeTarget(null);
    }
  };

  const confirmAttendAndConvert = async () => {
    const target = attendConfirm;
    if (!target) return;
    setAttendBusy(true);
    const res = await setDemoStatus(target, 'Attended', '');
    setAttendBusy(false);
    setAttendConfirm(null);
    if (res.success) {
      addToast(`${target.childName} marked as attended.`, 'success');
      handleOpenConvertModal({ ...target, status: 'Attended' });
    }
  };

  const handleOpenConvertModal = (demo) => {
    api.refreshBatches();
    const lead = enquiries.find((l) => l.id === demo.enquiryId);
    setConvertTarget(demo);
    setConvertOverrides({
      preferredBatchId: '',
      planId: '',
      startDate: todayYmd,
      dob: demo.dob || '',
      location: demo.location || '',
      program: demo.program || '',
      specialNeeds: false,
      whatsappConsent: Boolean(lead?.whatsappConsent),
      whatsappMarketingConsent: Boolean(lead?.whatsappMarketingConsent),
      notes: '',
    });
    setConvertResult(null);
    setConversionError(null);
  };

  const handleExecuteConversion = async () => {
    if (!convertTarget || isConverting) return;
    const lead = enquiries.find((l) => l.id === convertTarget.enquiryId);
    if (!lead) {
      setConversionError('This demo has no lead to enrol.');
      return;
    }
    if (convertPlans.length > 0 && !convertOverrides.planId) {
      setConversionError('Choose the membership plan.');
      return;
    }
    setIsConverting(true);
    setConversionError(null);
    const res = await enrollLead(lead, {
      dob: convertOverrides.dob,
      gender: convertTarget.gender,
      batchId: convertOverrides.preferredBatchId,
      startDate: convertOverrides.startDate,
      planId: convertOverrides.planId,
      email: convertTarget.email,
      specialNeeds: convertOverrides.specialNeeds,
      medicalNotes: convertOverrides.notes,
      whatsappConsent: convertOverrides.whatsappConsent,
      whatsappMarketingConsent: convertOverrides.whatsappMarketingConsent,
    });
    setIsConverting(false);
    if (res.success) {
      setConvertResult({ ...res, student: { ...res.student, program: convertOverrides.program || convertTarget.program } });
      setConvertStep('pay');
      setPackActive(false);
    } else setConversionError((res.errors || ['Kid enrollment failed.']).join(' '));
  };

  const savePayment = async (body) => {
    try {
      await recordPayment(body);
      addToast('Payment recorded.', 'success');
      await queryClient.invalidateQueries({ queryKey: ['payments'] });
      setPayOpen(false);
      setConvertStep('activate');
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false, error: error.message };
    }
  };

  const activatePack = async () => {
    const pack = convertResult?.kid?.enrolments?.[0];
    if (!pack || activating) return;
    setActivating(true);
    try {
      await activateEnrolment(pack.id);
      await queryClient.invalidateQueries({ queryKey: ['kids'] });
      addToast(`${convertResult.student.name}'s pack is active. The kid now shows in the classes.`, 'success');
      setPackActive(true);
      setConvertStep('done');
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setActivating(false);
    }
  };

  // The location and program can be changed when enrolling; the batches follow them.
  const convertPrograms = useMemo(() => {
    if (!convertTarget) return [];
    const here = [...new Set(api.batches.filter((b) => b.center === convertOverrides.location).map((b) => b.program))];
    return here.includes(convertTarget.program) || !convertTarget.program ? here : [convertTarget.program, ...here];
  }, [api.batches, convertTarget, convertOverrides.location]);
  const matchingBatchesForConvert = useMemo(() => {
    if (!convertTarget) return [];
    return api.batches.filter(
      (b) => b.center === convertOverrides.location && (!convertOverrides.program || b.program === convertOverrides.program)
    );
  }, [api.batches, convertTarget, convertOverrides.location, convertOverrides.program]);

  // The batch decides the program, and the program which plans can be sold.
  const convertProgram = matchingBatchesForConvert.find((b) => b.id === convertOverrides.preferredBatchId)?.program || convertOverrides.program;
  const { plans: convertPlans } = useProgramPlans(convertProgram);
  const setConvertPlan = useCallback((planId) => setConvertOverrides((o) => ({ ...o, planId })), []);

  // The chosen batch's age band against the child's age on the start date, shown before enrolling.
  const convertAge = useMemo(() => {
    const batch = matchingBatchesForConvert.find((b) => b.id === convertOverrides.preferredBatchId);
    const dob = convertOverrides.dob;
    if (!batch || !dob || batch.minAgeMonths == null) return null;
    const on = convertOverrides.startDate || todayYmd;
    const [y1, m1, d1] = dob.split('-').map(Number);
    const [y2, m2, d2] = on.split('-').map(Number);
    const months = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
    return { months, batch, outside: months < batch.minAgeMonths || months >= batch.maxAgeMonths };
  }, [matchingBatchesForConvert, convertOverrides.preferredBatchId, convertOverrides.dob, convertOverrides.startDate, todayYmd]);

  return (
    <div className="space-y-6">
      <PageHeader
        actions={
          <button
            type="button"
            onClick={() => handleOpenAddModal()}
            className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 active:scale-95 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4 text-white" />
            <span>Book Demo Session</span>
          </button>
        }
      />

      {/* KPI Cards Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        <KpiCard
          compact
          title="Total Demos"
          value={metrics.totalDemos || 0}
          subtitle={`Across ${activeLocations.length} locations`}
          icon={Calendar}
          color="orange"
        />

        <KpiCard
          compact
          title="Demo Requests"
          value={demos.filter((d) => ['Demo Requested', 'Requested', 'Pending'].includes(d.status)).length}
          subtitle="In trial funnel"
          icon={Calendar}
          color="blue"
        />

        <KpiCard
          compact
          title="Demo Scheduled"
          value={String(metrics.upcomingDemos || 0).padStart(2, '0')}
          subtitle="Upcoming Trial Sessions"
          icon={Clock}
          color="purple"
        />

        <KpiCard
          compact
          title="Demo Attended"
          value={metrics.completedDemos || 0}
          subtitle="Trial completed"
          icon={PlayCircle}
          color="blue"
        />

        <KpiCard
          compact
          title="Conversion Rate"
          value={`${metrics.conversionRate || 0}%`}
          subtitle={`${metrics.studentConversions || 0} enrolled kids`}
          icon={TrendingUp}
          color="purple"
        />
      </div>

      {/* Demo Status Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {[
          {
            key: 'All',
            label: 'All Demos',
            count: demos.length,
            icon: Calendar,
          },
          {
            key: 'Demo Requested',
            label: 'Demo Requested',
            count: demos.filter((d) =>
              ['Demo Requested', 'Requested', 'Pending'].includes(d.status)
            ).length,
            icon: Clock,
          },
          {
            key: 'Demo Attended',
            label: 'Demo Attended',
            count: demos.filter((d) =>
              ['Demo Attended', 'Attended', 'Completed'].includes(d.status)
            ).length,
            icon: PlayCircle,
          },
          {
            key: 'Demo Not Attended',
            label: 'Demo Not Attended',
            count: demos.filter(
              (d) => ['Demo Not Attended', 'Not Attended', 'No Show'].includes(d.status) || d.conversionStatus === 'Demo Not Attended'
            ).length,
            icon: XCircle,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = filterStatus === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setFilterStatus(tab.key);
                setCurrentPage(1);
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer shadow-2xs ${
                isActive
                  ? 'bg-[#172B50] text-white border border-[#172B50]'
                  : 'bg-white text-[#172B50] border border-[#172B5014] hover:bg-[#FFF5ED] hover:border-[#F4510B]/30'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-[#F4510B]' : 'text-[#172B50] opacity-60'}`} />
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                  isActive ? 'bg-[#F4510B] text-white' : 'bg-[#172B500D] text-[#172B50]'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl p-4 border border-[#172B5014] shadow-card space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#172B50] opacity-40" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search by Kid Name, Parent Name, Phone, Enquiry ID..."
              className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-[#172B5020] text-[#172B50] focus:ring-2 focus:ring-[#F4510B] outline-none"
            />
          </div>

          {/* Quick Date Filter & Presets */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setFilterDate(todayYmd);
                setCurrentPage(1);
              }}
              className={`px-2.5 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                filterDate === todayYmd
                  ? 'bg-[#F4510B] text-white shadow-xs'
                  : 'bg-[#FFF4E8] text-[#172B50] hover:bg-white border border-[#172B5018]'
              }`}
              title="View Today's Scheduled Demos"
            >
              Today
            </button>

            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-[#172B50] opacity-60 absolute left-3 top-2.5 pointer-events-none" />
              <DateInput
                aria-label="Filter demos by scheduled date"
                value={filterDate}
                onChange={(e) => {
                  setFilterDate(e.target.value);
                  setCurrentPage(1);
                }}
                className={`pl-8 pr-2.5 py-1.5 text-xs font-semibold rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F4510B] transition-all ${
                  filterDate
                    ? 'bg-[#FFF5ED] border border-[#F4510B] text-[#172B50] font-bold'
                    : 'bg-[#FFF4E8] text-[#172B50] border border-[#172B5020]'
                }`}
              />
            </div>

            {filterDate && (
              <button
                type="button"
                onClick={() => {
                  setFilterDate('');
                  setCurrentPage(1);
                }}
                className="px-2.5 py-1.5 text-xs font-bold text-[#F4510B] bg-[#FFF4E8] border border-[#F4510B30] rounded-xl hover:bg-white transition-all cursor-pointer flex items-center gap-1"
                title="Clear Date Filter (Show All Dates)"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear Filter</span>
              </button>
            )}
          </div>
        </div>

        {/* Filter Dropdowns Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 border-t border-[#172B5010]">
          <div>
            <label className="block text-[10px] font-extrabold text-[#172B50] uppercase opacity-60 mb-1">
              Location
            </label>
            <AppSelect
              value={filterLocation}
              onChange={(e) => {
                setFilterLocation(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#172B5020] bg-white font-semibold text-[#172B50]"
            >
              <option value="All">All Locations</option>
              {activeLocations.map((loc) => (
                <option key={loc.id} value={loc.name}>
                  {loc.name}
                </option>
              ))}
            </AppSelect>
          </div>

          <div>
            <label className="block text-[10px] font-extrabold text-[#172B50] uppercase opacity-60 mb-1">
              Status
            </label>
            <AppSelect
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#172B5020] bg-white font-semibold text-[#172B50]"
            >
              <option value="All">All Statuses</option>
              {LISTED_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </AppSelect>
          </div>

          <div>
            <label className="block text-[10px] font-extrabold text-[#172B50] uppercase opacity-60 mb-1">
              Program
            </label>
            <AppSelect
              value={filterProgram}
              onChange={(e) => {
                setFilterProgram(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#172B5020] bg-white font-semibold text-[#172B50]"
            >
              <option value="All">All Programs</option>
              {apiPrograms.map((p) => (
                <option key={p.id} value={p.name}>
                  {p.name}
                </option>
              ))}
            </AppSelect>
          </div>
        </div>
      </div>

      {/* Date Filter Active Banner */}
      {filterDate && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-[#FFF4E8] border border-[#F4510B40] rounded-2xl shadow-xs animate-in fade-in duration-200">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#F4510B] text-white flex items-center justify-center shrink-0">
              <CalendarDays className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-extrabold text-[#F4510B] uppercase tracking-wider">
                  Demo Sessions for Date:
                </span>
                <span className="text-sm font-extrabold text-[#172B50]">
                  {formatDateLabel(filterDate)}
                </span>
                {filterDate === todayYmd && (
                  <span className="px-2 py-0.5 text-[10px] font-extrabold bg-[#F4510B] text-white rounded-full">
                    Today
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#172B50] opacity-70">
                Displaying only trial sessions scheduled on {filterDate}. Total scheduled: <strong className="text-[#172B50] font-extrabold">{filteredDemos.length} demo session{filteredDemos.length === 1 ? '' : 's'}</strong>.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
            <span className="px-3 py-1 rounded-full text-xs font-black bg-white text-[#F4510B] border border-[#F4510B30] shadow-2xs">
              {filteredDemos.length} {filteredDemos.length === 1 ? 'Demo' : 'Demos'} Scheduled
            </span>
            <button
              type="button"
              onClick={() => {
                setFilterDate('');
                setCurrentPage(1);
              }}
              className="inline-flex items-center gap-1 px-3 py-1 text-xs font-bold text-[#172B50] bg-white hover:bg-[#FFF5ED] border border-[#172B5020] rounded-xl transition-all cursor-pointer"
            >
              <X className="w-3.5 h-3.5 text-[#F4510B]" />
              <span>Clear Filter</span>
            </button>
          </div>
        </div>
      )}

      {/* Demo List Table */}
      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#172B5012] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-extrabold text-[#172B50]">Demo Class Register</h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#FFF4E8] text-[#F4510B]">
              {filteredDemos.length} Bookings
            </span>
          </div>
          <span className="text-[11px] text-[#172B50] opacity-60">
            Page {currentPage} of {totalPages}
          </span>
        </div>

        {filteredDemos.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#FFF4E8] text-[#F4510B] flex items-center justify-center mx-auto border border-[#F4510B25]">
              <Calendar className="w-6 h-6" />
            </div>
            {filterDate ? (
              <>
                <h3 className="text-sm font-black text-[#172B50]">
                  No demos scheduled for this date
                </h3>
                <p className="text-xs text-[#172B50] opacity-70 max-w-md mx-auto leading-relaxed">
                  No demo classes or trial assessment sessions are scheduled on{' '}
                  <strong className="text-[#172B50]">{formatDateLabel(filterDate) || filterDate}</strong>.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAddForm((prev) => ({ ...prev, demoDate: filterDate }));
                      handleOpenAddModal();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-xs hover:bg-[#D94103] cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Book Demo for {filterDate}</span>
                  </button>
                  {filterDate !== todayYmd && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterDate(todayYmd);
                        setCurrentPage(1);
                      }}
                      className="px-3.5 py-1.5 text-xs font-bold text-[#172B50] bg-[#FFF4E8] hover:bg-white border border-[#172B5020] rounded-xl transition-all cursor-pointer"
                    >
                      View Today's Demos
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setFilterDate('');
                      setCurrentPage(1);
                    }}
                    className="px-3.5 py-1.5 text-xs font-bold text-[#172B50] bg-[#FFF4E8] hover:bg-white border border-[#172B5020] rounded-xl transition-all cursor-pointer"
                  >
                    Clear Filter (View All)
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-sm font-extrabold text-[#172B50]">No Demo Classes Found</h3>
                <p className="text-xs text-[#172B50] opacity-60 max-w-md mx-auto">
                  No demo bookings match your current filter selections. Book a new demo or adjust your filters.
                </p>
                <button
                  type="button"
                  onClick={() => handleOpenAddModal()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Book First Demo</span>
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse text-[#172B50]">
              <thead>
                <tr className="bg-[#FFF9F5] text-[#172B50] border-b border-[#172B5010]">
                  {['Enquiry ID', 'Demo Date', 'Time', 'Kid Name', 'Age', 'Parent Name', 'Program', 'Location', 'Status', 'Conversion'].map((h) => (
                    <th key={h} className="py-3.5 px-3 font-extrabold text-[#172B50] whitespace-nowrap">{h}</th>
                  ))}
                  <th className="py-3.5 px-3 font-extrabold text-[#172B50] text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172B500C]">
                {paginatedDemos.map((demo) => {
                  const cfg = DEMO_STATUS_CONFIG[demo.status] || DEMO_STATUS_CONFIG[DEMO_STATUSES.SCHEDULED];
                  const currentConversion = demo.conversionStatus || (demo.convertedToStudent ? 'Converted to Kid' : 'Pending Demo');
                  const convCfg = CONVERSION_STAGE_CONFIG[currentConversion] || CONVERSION_STAGE_CONFIG['Pending Demo'];

                  return (
                    <tr key={demo.id} className="hover:bg-[#FFF4E8]/30 transition-colors">
                      {/* Enquiry ID */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDetailDemo(demo)}
                          className="font-black text-[#172B50] hover:text-[#F4510B] cursor-pointer text-left"
                          title="Click to view the demo details and history"
                        >
                          {demoRef(demo)}
                        </button>
                      </td>

                      {/* Demo Date */}
                      <td className="py-3.5 px-3 text-[#172B50]/80 whitespace-nowrap font-medium">
                        {demo.demoDate ? formatDisplayDate(demo.demoDate) : 'Date TBD'}
                        {demo.rescheduleCount > 0 && (
                          <span
                            className="ml-2 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-purple-50 text-purple-700 text-[10px] font-extrabold align-middle"
                            title={`Rescheduled ${demo.rescheduleCount} time${demo.rescheduleCount === 1 ? '' : 's'}`}
                          >
                            <RotateCcw className="w-2.5 h-2.5" />×{demo.rescheduleCount}
                          </span>
                        )}
                      </td>

                      {/* Time */}
                      <td className="py-3.5 px-3 text-[#172B50]/80 whitespace-nowrap font-medium">
                        {demo.demoTime ? clockLabel(demo.demoTime) : '-'}
                      </td>

                      {/* Child Name */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDetailDemo(demo)}
                          className="font-black text-[#172B50] hover:text-[#F4510B] cursor-pointer text-left"
                        >
                          {demo.childName}
                        </button>
                      </td>

                      {/* Age */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {demo.childAge === '' || demo.childAge == null || Number.isNaN(demo.childAge) ? (
                          <span className="text-[#172B50]/50">-</span>
                        ) : (
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10.5px] font-extrabold ${
                              Number(demo.childAge) % 2 === 0
                                ? 'bg-[#EBF5FB] text-[#2980B9] border border-[#AED6F1]'
                                : 'bg-[#FDEDEC] text-[#E74C3C] border border-[#FADBD8]'
                            }`}
                          >
                            {demo.childAge} Y
                          </span>
                        )}
                      </td>

                      {/* Parent Name */}
                      <td className="py-3.5 px-3 whitespace-nowrap text-[#172B50] font-medium">{demo.parentName || '-'}</td>

                      {/* Program */}
                      <td className="py-3.5 px-3 whitespace-nowrap text-[#172B50] font-medium">{demo.program || '-'}</td>

                      {/* Location */}
                      <td className="py-3.5 px-3 whitespace-nowrap text-[#172B50] font-semibold">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F8FAFC] border border-[#172B5012] text-xs">
                          <MapPin className="w-3 h-3 text-[#F4510B]" />
                          <span>
                            {(demo.location || '')
                              .split(' ')
                              .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
                              .join(' ')}
                          </span>
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenStatusModal(demo, demo.status)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition-all cursor-pointer hover:shadow-xs ${cfg.badgeClass}`}
                          title="Click to change status"
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${cfg.dotClass}`} />
                          <span>{demo.status}</span>
                        </button>
                      </td>

                      {/* Conversion Status Dropdown */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="relative inline-block text-left">
                          <button
                            type="button"
                            onClick={(e) => openConversionDropdown(e, demo.id)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition-all cursor-pointer shadow-2xs ${convCfg.badgeClass}`}
                            title="Click to update conversion status"
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${convCfg.dotClass}`} />
                            <span>{convCfg.label || currentConversion}</span>
                            <ChevronDown
                              className={`w-3 h-3 opacity-60 ml-0.5 transition-transform duration-150 ${
                                activeConversionDropdown === demo.id ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          {activeConversionDropdown === demo.id && createPortal(
                            <div
                              onClick={(e) => e.stopPropagation()}
                              style={{
                                position: 'fixed',
                                top: conversionDropdownCoords.top,
                                left: conversionDropdownCoords.left,
                                width: '200px',
                                zIndex: 9999,
                              }}
                              className="rounded-xl bg-white shadow-xl border border-[#172B501A] py-1.5 animate-in fade-in zoom-in-95 duration-100"
                            >
                              <div className="px-3 py-1 text-[10px] font-extrabold text-[#172B50]/60 uppercase tracking-wider border-b border-[#172B5010] mb-1">
                                Conversion Status
                              </div>
                              {CONVERSION_STAGES.filter((stage) => stage !== 'Pending Demo').map((stage) => {
                                const isSelected = stage === currentConversion;
                                const stageCfg = CONVERSION_STAGE_CONFIG[stage] || CONVERSION_STAGE_CONFIG['Pending Demo'];
                                const label = stageCfg.label || stage;
                                return (
                                  <button
                                    key={stage}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleUpdateConversionStage(demo.id, stage);
                                      setActiveConversionDropdown(null);
                                    }}
                                    className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between gap-2 hover:bg-[#FFF4E8]/60 transition-colors cursor-pointer ${
                                      isSelected ? 'font-black text-[#F4510B] bg-[#FFF4E8]/40' : 'font-medium text-[#172B50]'
                                    }`}
                                  >
                                    <span className="flex items-center gap-2">
                                      <span className={`w-2 h-2 rounded-full ${stageCfg.dotClass}`} />
                                      <span>{label}</span>
                                    </span>
                                    {isSelected && <Check className="w-3.5 h-3.5 text-[#F4510B]" />}
                                  </button>
                                );
                              })}
                            </div>,
                            document.body
                          )}
                        </div>
                      </td>

                      {/* Actions (three-dot menu) */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => openActionMenu(e, demo.id)}
                          className="w-8 h-8 rounded-lg bg-[#F8FAFC] border border-[#172B5015] hover:bg-[#FFF5ED] hover:border-[#F4510B50] text-[#172B50] inline-flex items-center justify-center transition-all cursor-pointer"
                          title="Actions menu"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>

                        {actionMenu?.id === demo.id && createPortal(
                          <div
                            onClick={(e) => e.stopPropagation()}
                            style={{ position: 'fixed', top: actionMenu.top, left: actionMenu.left, width: '210px', zIndex: 9999 }}
                            className="bg-white rounded-2xl shadow-[0_10px_35px_rgba(23,43,80,0.15)] border border-[#172B5015] py-1.5 text-left text-xs"
                          >
                            <button
                              type="button"
                              onClick={() => { setActionMenu(null); setDetailDemo(demo); }}
                              className="w-full px-3 py-1.5 text-[#172B50] hover:bg-[#FFF5ED] flex items-center gap-2.5 font-bold cursor-pointer transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#172B50]/70" />
                              <span>View Details &amp; History</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => { setActionMenu(null); handleOpenEditModal(demo); }}
                              className="w-full px-3 py-1.5 text-[#172B50] hover:bg-[#FFF5ED] flex items-center gap-2.5 font-bold cursor-pointer transition-colors"
                            >
                              <Edit2 className="w-3.5 h-3.5 text-[#172B50]/70" />
                              <span>Edit Demo Details</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => { setActionMenu(null); handleOpenRescheduleModal(demo); }}
                              className="w-full px-3 py-1.5 text-[#172B50] hover:bg-[#FFF5ED] flex items-center gap-2.5 font-bold cursor-pointer transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5 text-[#172B50]/70" />
                              <span>Reschedule Demo</span>
                            </button>

                            {demo.studentId || demo.convertedToStudent ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setActionMenu(null);
                                  if (demo.studentId && navigateToPersonRecord) {
                                    navigateToPersonRecord('student', demo.studentId);
                                  } else if (setCurrentView) {
                                    setCurrentView('students');
                                  }
                                }}
                                className="w-full px-3 py-1.5 text-[#172B50] hover:bg-[#FFF5ED] flex items-center gap-2.5 font-bold cursor-pointer transition-colors border-t border-[#172B5010] mt-1 pt-2"
                                title="View Kid Record under Kids"
                              >
                                <GraduationCap className="w-3.5 h-3.5 text-[#F4510B]" />
                                <span>View Kid</span>
                              </button>
                            ) : demo.status === 'Attended' ? (
                              <button
                                type="button"
                                onClick={() => { setActionMenu(null); handleOpenConvertModal(demo); }}
                                className="w-full px-3 py-1.5 text-[#F4510B] hover:bg-[#FFF5ED] flex items-center gap-2.5 font-bold cursor-pointer transition-colors border-t border-[#172B5010] mt-1 pt-2"
                                title="Convert into registered Kid under Kids"
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                                <span>Convert to Kid</span>
                              </button>
                            ) : null}
                          </div>,
                          document.body
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-[#172B5012] flex items-center justify-between">
            <button
              type="button"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 text-xs font-bold rounded-lg border border-[#172B5020] text-[#172B50] disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <div className="flex items-center gap-1">
              {Array.from({ length: totalPages }).map((_, i) => (
                <button
                  key={i + 1}
                  type="button"
                  onClick={() => setCurrentPage(i + 1)}
                  className={`w-7 h-7 rounded-lg text-xs font-bold cursor-pointer ${
                    currentPage === i + 1
                      ? 'bg-[#172B50] text-white'
                      : 'text-[#172B50] hover:bg-[#FFF4E8]'
                  }`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1 text-xs font-bold rounded-lg border border-[#172B5020] text-[#172B50] disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* MODAL 1: ADD / SCHEDULE NEW DEMO                                    */}
      {/* =================================================================== */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title={addForm.enquiryId ? `Book Demo for Lead: ${(enquiries.find((l) => l.id === addForm.enquiryId) || {}).code || addForm.enquiryId}` : 'Book New Demo Class'}
        subtitle="Schedule a trial sports session for a prospective kid"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveAddDemo} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Academy Location *</label>
              <AppSelect
                required
                value={addForm.location}
                onChange={(e) => setAddForm(withFittingProgram({ ...addForm, location: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] font-semibold bg-white"
              >
                <option value="">Select location</option>
                {activeLocations.map((loc) => (
                  <option key={loc.id} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </AppSelect>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Sports Program *</label>
              <AppSelect
                required
                value={addForm.program}
                onChange={(e) => setAddForm({ ...addForm, program: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] font-semibold bg-white"
              >
                <option value="">Select program</option>
                {programsOf(addForm).map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </AppSelect>
              {addAgeProblem && <p role="alert" className="mt-1 text-[11px] font-semibold text-red-600">{addAgeProblem}</p>}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#172B50] mb-1">Kid Name *</label>
            <input
              type="text"
              required
              value={addForm.childName}
              onChange={(e) => setAddForm({ ...addForm, childName: e.target.value })}
              placeholder="e.g. Aarav Sharma"
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Kid Date of Birth (DOB) *</label>
              <DateInput
                required
                max={todayYmd}
                value={addForm.dob}
                onChange={(e) => {
                  const newDob = e.target.value;
                  const autoAge = calculateAgeFromDob(newDob);
                  setAddForm(withFittingProgram({
                    ...addForm,
                    dob: newDob,
                    childAge: autoAge !== null ? String(autoAge) : '',
                  }));
                }}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] font-semibold bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Age</label>
              <input
                type="text"
                readOnly
                value={addForm.childAge ? `${addForm.childAge} yrs` : ''}
                placeholder="Auto-calculated from DOB"
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] bg-slate-50 text-[#172B50] font-bold cursor-not-allowed"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Gender</label>
              <AppSelect
                value={addForm.gender}
                onChange={(e) => setAddForm({ ...addForm, gender: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] font-semibold bg-white"
              >
                <option value="">Select gender</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </AppSelect>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Parent / Guardian Name *</label>
              <input
                type="text"
                required
                value={addForm.parentName}
                onChange={(e) => setAddForm({ ...addForm, parentName: e.target.value })}
                placeholder="e.g. Vikram Sharma"
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Parent Mobile Number *</label>
              <input
                type="tel"
                required
                value={addForm.phone}
                onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })}
                placeholder="e.g. +91 98401 23456"
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Demo Date *</label>
              <DateInput
                required
                value={addForm.demoDate}
                onChange={(e) => setAddForm({ ...addForm, demoDate: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Demo Time *</label>
              <TimeInput
                required
                value={addForm.demoTime}
                onChange={(e) => setAddForm({ ...addForm, demoTime: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#172B50] mb-1">Special Notes / Goals</label>
            <textarea
              rows={2}
              value={addForm.notes}
              onChange={(e) => setAddForm({ ...addForm, notes: e.target.value })}
              placeholder="e.g. Focus on balance beam safety, first time in gymnastics academy..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button
              type="button"
              onClick={() => setIsAddModalOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:brightness-110 active:scale-95 cursor-pointer shadow-sm"
            >
              Confirm Demo Booking
            </button>
          </div>
        </form>
      </Modal>

      {/* =================================================================== */}
      {/* MODAL 2: RESCHEDULE DEMO                                            */}
      {/* =================================================================== */}
      <Modal
        isOpen={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title={rescheduleTarget ? `Reschedule Demo: ${demoRef(rescheduleTarget)}` : 'Reschedule Demo'}
        subtitle={rescheduleTarget ? `${rescheduleTarget.childName} • Current: ${rescheduleTarget.demoDate} ${rescheduleTarget.demoTime}` : ''}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveReschedule} className="space-y-4">
          <div>
            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Academy Location *</label>
              <AppSelect
                required
                value={rescheduleForm.location}
                onChange={(e) =>
                  setRescheduleForm({ ...rescheduleForm, location: e.target.value })
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] font-semibold bg-white"
              >
                {activeLocations.map((loc) => (
                  <option key={loc.id} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </AppSelect>
            </div>

          </div>

          {/* The new day and time: any day ahead, any half-hour slot. */}
          <DemoSlotPicker
            date={rescheduleForm.demoDate}
            time={rescheduleForm.demoTime}
            onChange={({ demoDate, demoTime }) => setRescheduleForm((prev) => ({ ...prev, demoDate, demoTime }))}
            required
          />

          <div>
            <label className="block text-xs font-bold text-[#172B50] mb-1">Reason for Rescheduling *</label>
            <input
              type="text"
              required
              value={rescheduleForm.rescheduleReason}
              onChange={(e) =>
                setRescheduleForm({ ...rescheduleForm, rescheduleReason: e.target.value })
              }
              placeholder="e.g. Parent requested weekend morning session due to school exam"
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button
              type="button"
              onClick={() => setRescheduleTarget(null)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isRescheduling}
              className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:brightness-110 cursor-pointer shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isRescheduling ? 'Rescheduling...' : 'Confirm Reschedule'}
            </button>
          </div>
        </form>
      </Modal>

      {/* =================================================================== */}
      {/* MODAL 3: UPDATE DEMO STATUS                                         */}
      {/* =================================================================== */}
      <Modal
        isOpen={Boolean(statusChangeTarget)}
        onClose={() => setStatusChangeTarget(null)}
        title={statusChangeTarget ? `Update Status: ${demoRef(statusChangeTarget)}` : 'Update Status'}
        subtitle={statusChangeTarget ? `${statusChangeTarget.childName} • ${statusChangeTarget.program}` : ''}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveStatusChange} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#172B50] mb-1">Select New Status *</label>
            <AppSelect
              value={newStatusValue}
              onChange={(e) => setNewStatusValue(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] font-bold"
            >
              {SETTABLE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </AppSelect>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#172B50] mb-1">Audit Note / Outcome</label>
            <textarea
              rows={3}
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="e.g. Attended session on time. Coach notes high enthusiasm and motor readiness."
              className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
            <button
              type="button"
              onClick={() => setStatusChangeTarget(null)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:brightness-110 cursor-pointer shadow-sm"
            >
              Save Status
            </button>
          </div>
        </form>
      </Modal>

      {/* =================================================================== */}
      {/* MODAL 4: DEMO DETAILS & TIMELINE HISTORY                            */}
      {/* =================================================================== */}
      <Modal
        isOpen={Boolean(detailDemo)}
        onClose={() => setDetailDemo(null)}
        title={detailDemo ? `Demo Class Dossier: ${demoRef(detailDemo)}` : 'Demo Details'}
        subtitle={detailDemo ? `${detailDemo.childName} • ${detailDemo.location}` : ''}
        maxWidth="max-w-2xl"
      >
        {detailDemo && (
          <div className="space-y-5">
            {/* Summary Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-2xl bg-[#FFF4E8]/60 border border-[#172B5015]">
              <div>
                <span className="text-[10px] font-bold uppercase text-[#172B50] opacity-60">Status</span>
                <p className="text-xs font-extrabold text-[#172B50] mt-0.5">{detailDemo.status}</p>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-[#172B50] opacity-60">Date &amp; Time</span>
                <p className="text-xs font-extrabold text-[#172B50] mt-0.5">
                  {detailDemo.demoDate} • {detailDemo.demoTime}
                </p>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-[#172B50] opacity-60">Location</span>
                <p className="text-xs font-extrabold text-[#F4510B] mt-0.5">{detailDemo.location}</p>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-[#172B50] opacity-60">Coach</span>
                {detailDemo.status === 'Scheduled' ? (
                  <AppSelect
                    value={detailDemo.coachId || ''}
                    onChange={(e) => assignCoach(detailDemo, e.target.value)}
                    className="mt-0.5 w-full px-2 py-1 text-xs font-extrabold rounded-lg border border-[#172B5022] text-[#172B50] bg-white cursor-pointer"
                  >
                    <option value="">Unassigned</option>
                    {api.coaches.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName}
                      </option>
                    ))}
                  </AppSelect>
                ) : (
                  <p className="text-xs font-extrabold text-[#172B50] mt-0.5">
                    {detailDemo.coachName || 'Unassigned'}
                  </p>
                )}
              </div>
            </div>

            {/* Child & Parent Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-xl border border-[#172B5012] bg-white space-y-1.5">
                <span className="text-[10px] font-extrabold text-[#172B50] uppercase tracking-wider block">
                  Kid Details
                </span>
                <p className="text-sm font-extrabold text-[#172B50]">{detailDemo.childName}</p>
                <p className="text-xs text-[#172B50] opacity-75">
                  Age: {detailDemo.childAge || 'N/A'} yrs • Gender: {detailDemo.gender || 'N/A'}
                </p>
                <p className="text-xs text-[#172B50] opacity-75">Program: {detailDemo.program}</p>
              </div>

              <div className="p-3.5 rounded-xl border border-[#172B5012] bg-white space-y-1.5">
                <span className="text-[10px] font-extrabold text-[#172B50] uppercase tracking-wider block">
                  Parent / Guardian
                </span>
                <p className="text-sm font-extrabold text-[#172B50]">{detailDemo.parentName}</p>
                <p className="text-xs text-[#172B50] opacity-75">Phone: {detailDemo.phone}</p>
                {detailDemo.email && (
                  <p className="text-xs text-[#172B50] opacity-75">Email: {detailDemo.email}</p>
                )}
              </div>
            </div>

            {/* Notes */}
            {detailDemo.notes && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-[#172B50]">
                <span className="font-bold block mb-0.5">Notes &amp; Session Brief:</span>
                <p className="opacity-80">{detailDemo.notes}</p>
              </div>
            )}

            {/* Timeline Audit History */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#172B50] uppercase tracking-wider">
                <History className="w-4 h-4 text-[#F4510B]" />
                <span>Demo Audit History &amp; Transitions</span>
              </div>

              <div className="relative pl-6 space-y-4 border-l-2 border-[#172B5015] ml-2">
                {(detailDemo.history || []).map((h, idx) => (
                  <div key={h.id || idx} className="relative">
                    <span className="absolute -left-[31px] top-1 w-3 h-3 rounded-full bg-[#F4510B] ring-4 ring-white" />
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-[#172B50]">{h.action}</span>
                      <span className="text-[#172B50] opacity-50">
                        {h.timestamp ? new Date(h.timestamp).toLocaleString() : ''}
                      </span>
                    </div>
                    <p className="text-xs text-[#172B50] opacity-80 mt-0.5">{h.note}</p>
                    <div className="flex items-center gap-2 text-[10px] text-[#172B50] opacity-60 mt-1">
                      <span>Updated by: {h.updatedBy || 'Admin'}</span>
                      {h.coachName && <span>• Coach: {h.coachName}</span>}
                      {h.location && <span>• Location: {h.location}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex justify-between items-center pt-3 border-t border-[#172B5014]">
              <div className="flex items-center gap-2">
                {!detailDemo.convertedToStudent && detailDemo.status === 'Attended' && (
                  <button
                    type="button"
                    onClick={() => {
                      const tgt = detailDemo;
                      setDetailDemo(null);
                      handleOpenConvertModal(tgt);
                    }}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#F4510B] text-white hover:brightness-110 cursor-pointer shadow-sm"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Convert to Kid</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailDemo(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={Boolean(attendConfirm)} onClose={() => !attendBusy && setAttendConfirm(null)} title="Confirm attendance">
        {attendConfirm && (
          <div className="space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 shrink-0 rounded-2xl bg-gradient-to-br from-[#FFF1E8] to-[#FFE0CC] text-[#F4510B] flex items-center justify-center shadow-sm">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-base font-extrabold text-[#172B50] leading-snug">Did {attendConfirm.childName} attend the demo?</h4>
                <p className="text-xs text-[#172B50] opacity-60 mt-1 leading-relaxed">
                  A kid can be enrolled only after the demo. Confirm attendance and we will take you straight to enrolment.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[#172B5014] bg-[#F8FAFC] p-3.5 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#172B50] opacity-40">Demo</span>
                <span className="font-bold text-[#172B50]">{demoRef(attendConfirm)}</span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#172B50] opacity-40">Session</span>
                <span className="font-semibold text-[#172B50]">{attendConfirm.demoDate} • {attendConfirm.demoTime}</span>
              </div>
              <div className="col-span-2">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-[#172B50] opacity-40">Program</span>
                <span className="font-semibold text-[#172B50]">{attendConfirm.location} • {attendConfirm.program}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] font-bold">
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F4510B] text-white">
                <span className="w-4 h-4 rounded-full bg-white/25 flex items-center justify-center text-[10px]">1</span> Mark attended
              </span>
              <span className="h-px w-5 bg-[#172B5030]" />
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#172B500F] text-[#172B50] opacity-70">
                <span className="w-4 h-4 rounded-full bg-[#172B5018] flex items-center justify-center text-[10px]">2</span> Enrol kid
              </span>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={attendBusy}
                onClick={() => setAttendConfirm(null)}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-[#172B50] bg-white border border-[#172B5020] hover:bg-slate-50 cursor-pointer transition-colors disabled:opacity-50"
              >
                Not yet
              </button>
              <button
                type="button"
                disabled={attendBusy}
                onClick={confirmAttendAndConvert}
                className="flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-[#F4510B] to-[#FF7A33] text-white shadow-md shadow-[#F4510B]/25 hover:brightness-110 active:scale-[0.98] cursor-pointer transition-all disabled:opacity-60"
              >
                <Check className="w-4 h-4" />
                {attendBusy ? 'Saving...' : 'Yes, attended. Continue'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* =================================================================== */}
      {/* MODAL 5: CONVERT DEMO TO STUDENT                                    */}
      {/* =================================================================== */}
      <Modal
        isOpen={Boolean(convertTarget)}
        onClose={() => {
          setConvertTarget(null);
          setConvertResult(null);
          setPayOpen(false);
        }}
        title={!convertResult ? 'Convert Demo to Kid' : convertStep === 'pay' ? 'Kid Enrolled · Payment' : convertStep === 'activate' ? 'Activate the Pack' : 'Enrollment Confirmed!'}
        subtitle={
          convertTarget
            ? `Demo ${demoRef(convertTarget)} → Kid Record (${convertTarget.childName})`
            : ''
        }
        maxWidth="max-w-xl"
      >
        {convertResult && convertStep === 'pay' ? (
          <div key="pay" className="card-flip space-y-4 py-2">
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1">
              <div className="flex items-center gap-2 text-sm font-extrabold">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span>{convertResult.student.name} is enrolled ({convertResult.student.id})</span>
              </div>
              <p className="text-xs opacity-90">The seat in the batch is held. The pack starts once the payment is in and you activate it.</p>
            </div>
            <div className="text-center space-y-1 pt-1">
              <p className="text-sm font-extrabold text-[#172B50]">Is the parent paying now?</p>
              <p className="text-xs text-[#172B50]/65">Add the payment now, or later from the kid&apos;s profile or the Payments page.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPayOpen(true)}
                className="flex flex-col items-center gap-1.5 p-4 rounded-2xl border-2 border-[#F4510B] bg-[#FFF4E8] text-[#F4510B] hover:brightness-105 cursor-pointer"
              >
                <Plus className="w-5 h-5" />
                <span className="text-xs font-extrabold">Add Payment</span>
              </button>
              <button
                type="button"
                onClick={() => setConvertStep('done')}
                className="flex flex-col items-center gap-1.5 p-4 rounded-2xl border-2 border-[#172B5018] bg-white text-[#172B50] hover:border-[#172B5040] cursor-pointer"
              >
                <Clock className="w-5 h-5" />
                <span className="text-xs font-extrabold">Pay Later</span>
              </button>
            </div>
          </div>
        ) : convertResult && convertStep === 'activate' ? (
          <div key="activate" className="card-flip space-y-4 py-2">
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2 text-sm font-extrabold">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <span>Payment recorded for {convertResult.student.name}.</span>
            </div>
            <div className="text-center space-y-1">
              <p className="text-sm font-extrabold text-[#172B50]">Activate the kid&apos;s pack</p>
              <p className="text-xs text-[#172B50]/65">Once active, {convertResult.student.name} shows in the batch&apos;s classes and attendance.</p>
            </div>
            <div className="flex justify-center gap-2">
              <button type="button" onClick={() => setConvertStep('done')} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">
                Later
              </button>
              <button
                type="button"
                disabled={activating}
                onClick={activatePack}
                className="flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:brightness-110 disabled:opacity-50 cursor-pointer shadow-sm"
              >
                <PlayCircle className="w-4 h-4" />
                <span>{activating ? 'Activating...' : 'Activate Pack'}</span>
              </button>
            </div>
          </div>
        ) : convertResult ? (
          <div key="done" className="card-flip space-y-4 py-2">
            <div className={`p-3 rounded-xl border text-xs font-bold ${packActive ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
              {packActive
                ? 'Pack active: the kid is on the class lists.'
                : 'Pack pending: add the payment and activate it from the kid’s profile or the Payments page. The seat stays held.'}
            </div>
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-2">
              <div className="flex items-center gap-2 text-sm font-extrabold">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span>Kid Successfully Enrolled!</span>
              </div>
              <p className="text-xs opacity-90">
                Created kid record for <strong>{convertResult.student.name}</strong> (
                {convertResult.student.id}) at <strong>{convertResult.student.center}</strong>.
              </p>
              <p className="text-xs opacity-90">
                Linked to Parent <strong>{convertResult.parent.name}</strong> (
                {convertResult.parent.id}).
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs p-3 rounded-xl bg-[#FFF4E8]/60 border border-[#172B5014]">
              <div>
                <span className="font-bold text-[#172B50] opacity-60 block text-[10px] uppercase">
                  Kid ID
                </span>
                <span className="font-extrabold text-[#172B50] text-sm">
                  {convertResult.student.id}
                </span>
              </div>
              <div>
                <span className="font-bold text-[#172B50] opacity-60 block text-[10px] uppercase">
                  Parent ID
                </span>
                <span className="font-extrabold text-[#172B50] text-sm">
                  {convertResult.parent.id}
                </span>
              </div>
              <div>
                <span className="font-bold text-[#172B50] opacity-60 block text-[10px] uppercase">
                  Location
                </span>
                <span className="font-extrabold text-[#F4510B]">
                  {convertResult.student.center}
                </span>
              </div>
              <div>
                <span className="font-bold text-[#172B50] opacity-60 block text-[10px] uppercase">
                  Program
                </span>
                <span className="font-bold text-[#172B50]">
                  {convertResult.student.program}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setConvertTarget(null);
                  setConvertResult(null);
                  if (setCurrentView) setCurrentView('students');
                }}
                className="px-4 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:brightness-110 cursor-pointer shadow-xs flex items-center gap-1.5"
              >
                <GraduationCap className="w-4 h-4" />
                <span>View in Kids Directory</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setConvertTarget(null);
                  setConvertResult(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] bg-slate-100 hover:bg-slate-200 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          convertTarget && (
            <div className="space-y-4">
              {conversionError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block">Enrollment Error</span>
                    <span className="opacity-90">{conversionError}</span>
                  </div>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs">
                <span className="font-bold block mb-0.5">Automated Pre-population:</span>
                Kid and parent information, selected academy location (
                <strong>{convertTarget.location}</strong>), and sport program (
                <strong>{convertTarget.program}</strong>) will be transferred automatically into
                Kids.
              </div>

              {/* Readonly Summary */}
              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[#FFF4E8]/50 border border-[#172B5014] text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#172B50] opacity-60 block">
                    Kid Name
                  </span>
                  <span className="font-extrabold text-[#172B50]">{convertTarget.childName}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#172B50] opacity-60 block">
                    Parent / Guardian
                  </span>
                  <span className="font-extrabold text-[#172B50]">{convertTarget.parentName}</span>
                </div>
              </div>

              {/* Location and program: from the demo, can be changed */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#172B50] mb-1">Academy Location</label>
                  <AppSelect
                    value={convertOverrides.location}
                    onChange={(e) => setConvertOverrides({ ...convertOverrides, location: e.target.value, program: '', preferredBatchId: '' })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white"
                  >
                    {activeLocations.map((loc) => (
                      <option key={loc.id} value={loc.name}>{loc.name}</option>
                    ))}
                  </AppSelect>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#172B50] mb-1">Sports Program</label>
                  <AppSelect
                    value={convertOverrides.program}
                    onChange={(e) => setConvertOverrides({ ...convertOverrides, program: e.target.value, preferredBatchId: '' })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white"
                  >
                    <option value="">All programs here</option>
                    {convertPrograms.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </AppSelect>
                </div>
              </div>

              {/* Assign Batch, and the child's date of birth from the enquiry (can be corrected) */}
              <div className="grid grid-cols-2 gap-3 items-start">
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">
                  Assign Training Batch *
                </label>
                {matchingBatchesForConvert.length > 0 ? (
                  <AppSelect
                    value={convertOverrides.preferredBatchId}
                    onChange={(e) =>
                      setConvertOverrides({
                        ...convertOverrides,
                        preferredBatchId: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
                  >
                    <option value="">Select a batch</option>
                    {matchingBatchesForConvert.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.schedule || 'Regular'}) • Cap {b.capacity}
                      </option>
                    ))}
                  </AppSelect>
                ) : (
                  <p className="text-[11px] text-[#172B50] opacity-60 italic">
                    No active batches found at {convertOverrides.location}{convertOverrides.program ? ` for ${convertOverrides.program}` : ''}.
                    Create a batch for this centre and program under Programs &amp; Batches first.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Kid Date of Birth{convertTarget.dob ? '' : ' *'}</label>
                <DateInput
                  value={convertOverrides.dob}
                  max={todayYmd}
                  onChange={(e) => setConvertOverrides({ ...convertOverrides, dob: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
                />
                {convertAge ? (
                  <p className={`mt-0.5 text-[10px] font-semibold ${convertAge.outside ? 'text-rose-600' : 'text-emerald-700'}`}>
                    Age {ageLabel(convertAge.months)}. {convertAge.batch.program} is for {ageLabel(convertAge.batch.minAgeMonths)} to {ageLabel(convertAge.batch.maxAgeMonths)}.
                    {convertAge.outside ? ' Check the date of birth or pick another program.' : ''}
                  </p>
                ) : convertTarget.dob && convertOverrides.dob === convertTarget.dob ? (
                  <p className="mt-0.5 text-[10px] text-[#172B50]/55">From the enquiry. Change it if it is wrong.</p>
                ) : null}
              </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#172B50] mb-1">Start Date</label>
                  <DateInput
                    value={convertOverrides.startDate}
                    onChange={(e) => setConvertOverrides({ ...convertOverrides, startDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
                  />
                </div>
                {/* UNIQ: a child with special needs */}
                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#F8FAFC] border border-[#172B5014] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={convertOverrides.specialNeeds}
                    onChange={(e) => setConvertOverrides({ ...convertOverrides, specialNeeds: e.target.checked })}
                    className="mt-0.5 w-4 h-4 accent-[#F4510B] cursor-pointer"
                  />
                  <span>
                    <span className="flex items-center gap-1 text-xs font-extrabold text-[#172B50]">
                      UNIQ <Info className="w-3 h-3 text-[#172B50]/50" />
                    </span>
                    <span className="block text-[11px] text-[#172B50]/65 leading-snug">Mark if the kid is a special needs kid (UNIQ program).</span>
                  </span>
                </label>
              </div>

              <PlanPicker
                program={convertProgram}
                value={convertOverrides.planId}
                onChange={setConvertPlan}
                batchId={convertOverrides.preferredBatchId}
                startDate={convertOverrides.startDate}
                dob={convertOverrides.dob}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] bg-white"
              />

              {/* Notes: kept as the kid's medical note */}
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">
                  Admission Notes / Medical Record
                </label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={convertOverrides.notes}
                  onChange={(e) => setConvertOverrides({ ...convertOverrides, notes: e.target.value })}
                  placeholder="e.g. Allergic to peanuts, mild asthma, prefers the left hand..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] resize-none focus:outline-none focus:border-[#F4510B]"
                />
              </div>

              <WhatsAppConsentFields
                utility={convertOverrides.whatsappConsent}
                marketing={convertOverrides.whatsappMarketingConsent}
                onChange={(c) => setConvertOverrides({ ...convertOverrides, whatsappConsent: c.utility, whatsappMarketingConsent: c.marketing })}
              />

              <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
                <button
                  type="button"
                  onClick={() => setConvertTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isConverting || Boolean(convertAge?.outside)}
                  onClick={handleExecuteConversion}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:brightness-110 active:scale-95 disabled:opacity-50 cursor-pointer shadow-sm"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{isConverting ? 'Enrolling...' : 'Confirm Kid Enrollment'}</span>
                </button>
              </div>
            </div>
          )
        )}
      </Modal>

      {/* The payment form, opened from the convert card */}
      <AddPaymentModal
        isOpen={payOpen && Boolean(convertResult?.kid)}
        onClose={() => setPayOpen(false)}
        onSave={savePayment}
        kid={convertResult?.kid ? { id: convertResult.kid.id, code: convertResult.kid.code, name: convertResult.student.name, ...(convertResult.kid.enrolments?.[0] ? packPayment(convertResult.kid.enrolments[0]) : {}) } : null}
        month={(convertResult?.kid?.enrolments?.[0]?.startDate || '').slice(0, 7)}
      />

      {/* =================================================================== */}
      {/* MODAL 6: EDIT DEMO DETAILS                                          */}
      {/* =================================================================== */}
      <Modal
        isOpen={Boolean(editingDemo)}
        onClose={() => setEditingDemo(null)}
        title={editingDemo ? `Edit Demo: ${editingDemo.unifiedJourneyId || editingDemo.id}` : 'Edit Demo'}
        subtitle="Modify kid details, demo date, location and contact info"
        maxWidth="max-w-xl"
      >
        {editingDemo && (
          <form onSubmit={handleSaveEditDemo} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Academy Location *</label>
                <AppSelect
                  required
                  value={editDemoForm.location}
                  onChange={(e) => setEditDemoForm(withFittingProgram({ ...editDemoForm, location: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] font-semibold bg-white"
                >
                  {activeLocations.map((loc) => (
                    <option key={loc.id} value={loc.name}>
                      {loc.name}
                    </option>
                  ))}
                </AppSelect>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Sports Program *</label>
                <AppSelect
                  required
                  value={editDemoForm.program}
                  onChange={(e) => setEditDemoForm({ ...editDemoForm, program: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] font-semibold bg-white"
                >
                  <option value="">Select program</option>
                  {programsOf(editDemoForm).map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </AppSelect>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Kid Name *</label>
              <input
                type="text"
                required
                value={editDemoForm.childName}
                onChange={(e) => setEditDemoForm({ ...editDemoForm, childName: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Kid Date of Birth (DOB)</label>
                <DateInput
                  max={todayYmd}
                  value={editDemoForm.dob}
                  onChange={(e) => {
                    const newDob = e.target.value;
                    const autoAge = calculateAgeFromDob(newDob);
                    setEditDemoForm(withFittingProgram({
                      ...editDemoForm,
                      dob: newDob,
                      childAge: autoAge !== null ? String(autoAge) : editDemoForm.childAge,
                    }));
                  }}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] font-semibold bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Age</label>
                <input
                  type="text"
                  readOnly
                  value={editDemoForm.childAge ? `${editDemoForm.childAge} yrs` : ''}
                  placeholder="Auto-calculated"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] bg-slate-50 text-[#172B50] font-bold cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Gender</label>
                <AppSelect
                  value={editDemoForm.gender}
                  onChange={(e) => setEditDemoForm({ ...editDemoForm, gender: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50] font-semibold bg-white"
                >
                  <option value="">Select gender</option>
                <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </AppSelect>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Parent / Guardian Name *</label>
                <input
                  type="text"
                  required
                  value={editDemoForm.parentName}
                  onChange={(e) => setEditDemoForm({ ...editDemoForm, parentName: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Parent Mobile Number *</label>
                <input
                  type="tel"
                  required
                  value={editDemoForm.phone}
                  onChange={(e) => setEditDemoForm({ ...editDemoForm, phone: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Parent Email (Optional)</label>
              <input
                type="email"
                value={editDemoForm.email}
                onChange={(e) => setEditDemoForm({ ...editDemoForm, email: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Demo Date *</label>
                <DateInput
                  required
                  value={editDemoForm.demoDate}
                  onChange={(e) => setEditDemoForm({ ...editDemoForm, demoDate: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1">Demo Time *</label>
                <TimeInput
                  required
                  value={editDemoForm.demoTime}
                  onChange={(e) => setEditDemoForm({ ...editDemoForm, demoTime: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B50] mb-1">Special Notes / Goals</label>
              <textarea
                rows={2}
                value={editDemoForm.notes}
                onChange={(e) => setEditDemoForm({ ...editDemoForm, notes: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-[#172B5022] text-[#172B50]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#172B5014]">
              <button
                type="button"
                onClick={() => setEditingDemo(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:brightness-110 active:scale-95 disabled:opacity-50 cursor-pointer shadow-sm"
              >
                {isSavingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
