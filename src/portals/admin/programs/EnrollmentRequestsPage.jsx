import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  XCircle,
  Eye,
  Search,
  Filter,
  Users,
  MapPin,
  Calendar,
  Clock,
  ArrowRightLeft,
  ClipboardList,
  AlertCircle,
  Phone,
  Mail,
  X,
  FileText,
} from 'lucide-react';
import { useCrm } from '../../../context/CrmContext';
import {
  ENROLLMENT_REQUEST_STATUSES,
  getBatchMetrics,
  normalizeLoc,
  normalizeName,
} from '../../../services/programCatalogService';
import AppSelect from '../../../components/common/AppSelect';

const REQUEST_STATUS_STYLES = {
  [ENROLLMENT_REQUEST_STATUSES.PENDING]: 'bg-amber-50 text-amber-700 border-amber-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  [ENROLLMENT_REQUEST_STATUSES.APPROVED]: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  [ENROLLMENT_REQUEST_STATUSES.REJECTED]: 'bg-rose-50 text-rose-700 border-rose-200',
};

const isPendingReq = (req) =>
  req?.status === ENROLLMENT_REQUEST_STATUSES.PENDING || req?.status === 'Pending';

const CONFIRMED_STATUS_STYLES = {
  Enrolled: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Completed: 'bg-blue-50 text-blue-700 border-blue-200',
  Inactive: 'bg-slate-100 text-slate-600 border-slate-200',
};

const EnrollmentRequestsPage = ({ onNavigateModule }) => {
  const {
    data,
    approveProgramEnrollmentRequest,
    rejectProgramEnrollmentRequest,
    updateConfirmedEnrollmentBatch,
  } = useCrm();

  const [sectionTab, setSectionTab] = useState('requests'); // 'requests' | 'confirmed'
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [locationFilter, setLocationFilter] = useState('All');
  const [programFilter, setProgramFilter] = useState('All');
  const [feedback, setFeedback] = useState(null);

  // Modal state
  const [inspectRequest, setInspectRequest] = useState(null);
  const [actionModal, setActionModal] = useState(null); // { type: 'approve' | 'reject' | 'change_batch', record }
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [modalError, setModalError] = useState('');

  const requests = data.programEnrollmentRequests || [];
  const confirmedEnrollments = data.programEnrollments || [];
  const programs = data.programs || [];
  const locations = data.locations || [];
  const batches = data.classes || [];
  const parents = data.parents || [];
  const students = data.students || [];

  const getParentInfo = (record) => {
    const p = parents.find((item) => item.id === record.parentId);
    return {
      name: record.parentName || p?.name || 'Parent',
      phone: record.parentContact || record.parentPhone || p?.phone || '—',
      email: record.parentEmail || p?.email || '—',
    };
  };

  const getChildInfo = (record) => {
    const s = students.find((item) => item.id === record.childId);
    return {
      name: record.childName || s?.name || 'Kid',
      age: record.childAge ?? s?.age ?? '—',
      kidId: s?.id || record.childId || '—',
    };
  };

  const getMatchingBatches = (programId, programName, locationName) => {
    return batches.filter((b) => {
      if ((b.status || 'Active') !== 'Active') return false;
      const progMatch = programId
        ? b.programId === programId || normalizeName(b.program) === normalizeName(programName)
        : normalizeName(b.program) === normalizeName(programName);
      const locMatch = !locationName || normalizeLoc(b.location) === normalizeLoc(locationName);
      return progMatch && locMatch;
    });
  };

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests
      .filter((req) => {
        if (statusFilter !== 'All' && req.status !== statusFilter) return false;
        if (locationFilter !== 'All' && normalizeLoc(req.locationName) !== normalizeLoc(locationFilter)) return false;
        if (
          programFilter !== 'All' &&
          req.programId !== programFilter &&
          normalizeName(req.programName) !== normalizeName(programFilter)
        ) {
          return false;
        }
        if (q) {
          const parentInfo = getParentInfo(req);
          const childInfo = getChildInfo(req);
          const haystack = [
            req.id,
            req.programName,
            req.locationName,
            req.preferredBatchName,
            req.preferredBatchId,
            req.batchName,
            req.batchId,
            parentInfo.name,
            parentInfo.phone,
            parentInfo.email,
            childInfo.name,
            childInfo.kidId,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => String(b.createdAt || b.requestDate || '').localeCompare(String(a.createdAt || a.requestDate || '')));
  }, [requests, statusFilter, locationFilter, programFilter, searchQuery, parents, students]);

  const filteredConfirmed = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return confirmedEnrollments
      .filter((enr) => {
        if (statusFilter !== 'All' && enr.status !== statusFilter) return false;
        if (locationFilter !== 'All' && normalizeLoc(enr.locationName) !== normalizeLoc(locationFilter)) return false;
        if (
          programFilter !== 'All' &&
          enr.programId !== programFilter &&
          normalizeName(enr.programName) !== normalizeName(programFilter)
        ) {
          return false;
        }
        if (q) {
          const parentInfo = getParentInfo(enr);
          const childInfo = getChildInfo(enr);
          const haystack = [
            enr.id,
            enr.programName,
            enr.locationName,
            enr.batchName,
            enr.batchId,
            parentInfo.name,
            childInfo.name,
            childInfo.kidId,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => String(b.confirmationDate || b.enrollmentDate || '').localeCompare(String(a.confirmationDate || a.enrollmentDate || '')));
  }, [confirmedEnrollments, statusFilter, locationFilter, programFilter, searchQuery, parents, students]);

  const stats = useMemo(() => {
    return {
      totalRequests: requests.length,
      pendingRequests: requests.filter((r) => isPendingReq(r)).length,
      approvedRequests: requests.filter((r) => r.status === ENROLLMENT_REQUEST_STATUSES.APPROVED).length,
      rejectedRequests: requests.filter((r) => r.status === ENROLLMENT_REQUEST_STATUSES.REJECTED).length,
      confirmedCount: confirmedEnrollments.filter((e) => e.status === 'Enrolled').length,
    };
  }, [requests, confirmedEnrollments]);

  const showToast = (type, message) => {
    setFeedback({ type, message });
    setTimeout(() => {
      setFeedback((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  };

  const openApproveModal = (req) => {
    setModalError('');
    setSelectedBatchId(req.preferredBatchId || req.batchId || '');
    setAdminNotes(req.adminNotes || '');
    setActionModal({ type: 'approve', record: req });
  };

  const openRejectModal = (req) => {
    setModalError('');
    setRejectionReason(req.rejectionReason || '');
    setAdminNotes(req.adminNotes || '');
    setActionModal({ type: 'reject', record: req });
  };

  const openChangeBatchModal = (enrollment) => {
    setModalError('');
    setSelectedBatchId(enrollment.batchId || '');
    setAdminNotes(enrollment.adminNotes || '');
    setActionModal({ type: 'change_batch', record: enrollment });
  };

  const handleConfirmModal = (e) => {
    e.preventDefault();
    if (!actionModal) return;
    setModalError('');

    if (actionModal.type === 'approve') {
      if (!selectedBatchId) {
        setModalError('Please select a training batch before approving enrollment.');
        return;
      }
      const res = approveProgramEnrollmentRequest({
        requestId: actionModal.record.id,
        batchId: selectedBatchId,
        adminNotes,
      });
      if (!res?.success) {
        setModalError(res?.error || 'Could not approve enrollment request.');
        return;
      }
      showToast('success', `Enrollment approved for ${actionModal.record.childName}. Kid has been added to ${selectedBatchId}.`);
      setActionModal(null);
      setInspectRequest(null);
    } else if (actionModal.type === 'reject') {
      if (!rejectionReason.trim()) {
        setModalError('Please provide a clear rejection reason for the parent.');
        return;
      }
      const res = rejectProgramEnrollmentRequest({
        requestId: actionModal.record.id,
        rejectionReason: rejectionReason.trim(),
        adminNotes,
      });
      if (!res?.success) {
        setModalError(res?.error || 'Could not reject enrollment request.');
        return;
      }
      showToast('info', `Enrollment request ${actionModal.record.id} has been rejected.`);
      setActionModal(null);
      setInspectRequest(null);
    } else if (actionModal.type === 'change_batch') {
      if (!selectedBatchId) {
        setModalError('Please choose a target batch.');
        return;
      }
      const res = updateConfirmedEnrollmentBatch({
        enrollmentId: actionModal.record.id,
        newBatchId: selectedBatchId,
        adminNotes,
      });
      if (!res?.success) {
        setModalError(res?.error || 'Could not update batch assignment.');
        return;
      }
      showToast('success', `Updated batch assignment for ${actionModal.record.childName} to ${selectedBatchId}.`);
      setActionModal(null);
    }
  };

  const handleSwitchSection = (nextSection) => {
    setSectionTab(nextSection);
    setStatusFilter('All');
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary Strip */}
      <div className="bg-white rounded-2xl border border-[#F5D5B8] p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FFF4E8] text-[#F4510B] text-xs font-bold mb-2">
              <ClipboardList className="w-3.5 h-3.5" /> Admin Enrollment Control
            </div>
            <h2 className="text-xl font-extrabold text-[#172B50]">Enrollment Requests & Confirmed Roster</h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Review Parent Portal inquiries, verify batch capacity and age eligibility, approve into training batches, or reassign existing enrollments.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSwitchSection('requests')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                sectionTab === 'requests'
                  ? 'bg-[#F4510B] text-white border-[#F4510B] shadow-xs'
                  : 'bg-[#FFF4E8] text-[#172B50] border-[#F5D5B8] hover:bg-orange-100'
              }`}
            >
              Enrollment Queue ({stats.totalRequests})
              {stats.pendingRequests > 0 && (
                <span className="ml-2 px-1.5 py-0.5 rounded-full bg-white text-[#F4510B] text-[10px] font-extrabold">
                  {stats.pendingRequests} Pending
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleSwitchSection('confirmed')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                sectionTab === 'confirmed'
                  ? 'bg-[#172B50] text-white border-[#172B50] shadow-xs'
                  : 'bg-white text-[#172B50] border-slate-200 hover:bg-slate-50'
              }`}
            >
              Confirmed Enrollments ({confirmedEnrollments.length})
            </button>
            {onNavigateModule && (
              <button
                type="button"
                onClick={() => onNavigateModule('batches')}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white text-[#172B50] border border-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                Manage Batches
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-100">
          <div className="bg-[#FFF4E8] border border-[#F5D5B8] rounded-2xl p-4 h-[98px] overflow-hidden">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Pending Requests</p>
            <p className="text-2xl font-black text-[#F4510B] mt-0.5">{stats.pendingRequests}</p>
          </div>
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 h-[98px] overflow-hidden">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Approved Requests</p>
            <p className="text-2xl font-black text-emerald-700 mt-0.5">{stats.approvedRequests}</p>
          </div>
          <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-4 h-[98px] overflow-hidden">
            <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700">Rejected Requests</p>
            <p className="text-2xl font-black text-rose-700 mt-0.5">{stats.rejectedRequests}</p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 h-[98px] overflow-hidden">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Active Confirmed</p>
            <p className="text-2xl font-black text-[#172B50] mt-0.5">{stats.confirmedCount}</p>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm font-semibold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-800'
          }`}
        >
          <span>{feedback.message}</span>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 rounded-lg hover:bg-white/60 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filters Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Request ID, parent name, kid name, or batch..."
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#F4510B]"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <AppSelect
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className="px-3 py-2.5 text-xs font-bold rounded-xl border border-slate-200 bg-white text-[#172B50] focus:outline-none focus:border-[#F4510B]"
          >
            <option value="All">All Locations</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.name}>
                {loc.name}
              </option>
            ))}
          </AppSelect>

          <AppSelect
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value)}
            className="px-3 py-2.5 text-xs font-bold rounded-xl border border-slate-200 bg-white text-[#172B50] focus:outline-none focus:border-[#F4510B]"
          >
            <option value="All">All Programs</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </AppSelect>

          <AppSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2.5 text-xs font-bold rounded-xl border border-slate-200 bg-white text-[#172B50] focus:outline-none focus:border-[#F4510B]"
          >
            <option value="All">All Statuses</option>
            {sectionTab === 'requests' ? (
              <>
                <option value={ENROLLMENT_REQUEST_STATUSES.PENDING}>Pending Admin Approval</option>
                <option value={ENROLLMENT_REQUEST_STATUSES.APPROVED}>Approved</option>
                <option value={ENROLLMENT_REQUEST_STATUSES.REJECTED}>Rejected</option>
              </>
            ) : (
              <>
                <option value="Enrolled">Enrolled</option>
                <option value="Pending">Pending</option>
                <option value="Completed">Completed</option>
                <option value="Inactive">Inactive</option>
              </>
            )}
          </AppSelect>
        </div>
      </div>

      {/* SECTION 1: ENROLLMENT REQUESTS TABLE */}
      {sectionTab === 'requests' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          {filteredRequests.length === 0 ? (
            <div className="py-16 px-6 text-center">
              <ClipboardList className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-base font-bold text-[#172B50]">No enrollment requests match these filters</p>
              <p className="text-xs text-slate-500 mt-1">
                Requests submitted by parents from Parent Portal → Explore All Programs will appear here for review.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FFF4E8] border-b border-[#F5D5B8] text-[11px] font-extrabold uppercase tracking-wider text-[#172B50]">
                    <th className="py-3.5 px-4">Request ID</th>
                    <th className="py-3.5 px-4">Parent & Contact</th>
                    <th className="py-3.5 px-4">Kid</th>
                    <th className="py-3.5 px-4">Program & Location</th>
                    <th className="py-3.5 px-4">Preferred Batch</th>
                    <th className="py-3.5 px-4">Request Date</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredRequests.map((req) => {
                    const parentInfo = getParentInfo(req);
                    const childInfo = getChildInfo(req);
                    const reqBatchId = req.assignedBatchId || req.preferredBatchId || req.batchId;
                    const reqBatchName = req.assignedBatchName || req.preferredBatchName || req.batchName;
                    const targetBatch = batches.find((b) => b.id === reqBatchId);
                    const batchMetrics = targetBatch
                      ? getBatchMetrics(targetBatch, { confirmedEnrollments, students })
                      : null;

                    return (
                      <tr key={req.id} className="hover:bg-orange-50/30 transition-colors">
                        <td className="py-3.5 px-4 text-xs font-bold text-[#172B50] whitespace-nowrap">
                          {req.id}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#172B50]">{parentInfo.name}</div>
                          <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3 text-slate-400" /> {parentInfo.phone}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#172B50]">{childInfo.name}</div>
                          <div className="text-xs text-slate-500">
                            {childInfo.kidId} {childInfo.age !== '—' ? `• Age ${childInfo.age}` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#172B50]">{req.programName}</div>
                          <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3 text-[#F4510B]" /> {req.locationName}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#172B50]">
                            {reqBatchName || targetBatch?.name || reqBatchId || 'Not specified'}
                          </div>
                          {batchMetrics && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {targetBatch?.schedule || targetBatch?.timing || '—'} •{' '}
                              <span
                                className={
                                  batchMetrics.availableSeats > 0 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'
                                }
                              >
                                {batchMetrics.availableSeats} seats left
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-medium text-slate-600 whitespace-nowrap">
                          {req.requestDate || '—'}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${
                              REQUEST_STATUS_STYLES[req.status] || 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {req.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setInspectRequest(req)}
                              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-[#172B50] cursor-pointer"
                              title="View Request Details"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {isPendingReq(req) && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openApproveModal(req)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                                  title="Approve & Assign Batch"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openRejectModal(req)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer"
                                  title="Reject Request"
                                >
                                  <XCircle className="w-3.5 h-3.5" /> Reject
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: CONFIRMED CHILD ENROLLMENTS */}
      {sectionTab === 'confirmed' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          {filteredConfirmed.length === 0 ? (
            <div className="py-16 px-6 text-center">
              <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <p className="text-base font-bold text-[#172B50]">No confirmed program enrollments found</p>
              <p className="text-xs text-slate-500 mt-1">
                Confirmed enrollments are created automatically when Admin approves a parent request or assigns a kid to a batch.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FFF4E8] border-b border-[#F5D5B8] text-[11px] font-extrabold uppercase tracking-wider text-[#172B50]">
                    <th className="py-3.5 px-4">Enrollment ID</th>
                    <th className="py-3.5 px-4">Kid</th>
                    <th className="py-3.5 px-4">Parent</th>
                    <th className="py-3.5 px-4">Program & Location</th>
                    <th className="py-3.5 px-4">Assigned Batch</th>
                    <th className="py-3.5 px-4">Confirmed Date</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredConfirmed.map((enr) => {
                    const parentInfo = getParentInfo(enr);
                    const childInfo = getChildInfo(enr);
                    return (
                      <tr key={enr.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 text-xs font-bold text-[#172B50] whitespace-nowrap">
                          {enr.id}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#172B50]">{childInfo.name}</div>
                          <div className="text-xs text-slate-500">{childInfo.kidId}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#172B50]">{parentInfo.name}</div>
                          <div className="text-xs text-slate-500">{parentInfo.phone}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#172B50]">{enr.programName}</div>
                          <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3 text-[#F4510B]" /> {enr.locationName}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#172B50]">{enr.batchName || enr.batchId}</div>
                          <div className="text-[11px] text-slate-400">{enr.batchId}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {enr.confirmationDate || enr.enrollmentDate || '—'}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${
                              CONFIRMED_STATUS_STYLES[enr.status] || 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {enr.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openChangeBatchModal(enr)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#F5D5B8] bg-[#FFF4E8] text-[#172B50] hover:bg-orange-100 text-xs font-bold cursor-pointer"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5 text-[#F4510B]" /> Change Batch
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* VIEW REQUEST DETAIL MODAL */}
      {inspectRequest && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-md p-4">
          <div className="bg-white rounded-2xl border border-[#F5D5B8] max-w-xl w-full shadow-2xl overflow-hidden">
            <div className="bg-[#172B50] text-white px-6 py-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-orange-300">Enrollment Request</p>
                <h3 className="text-lg font-extrabold">{inspectRequest.id}</h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectRequest(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm max-h-[75vh] overflow-y-auto">
              {(() => {
                const parentInfo = getParentInfo(inspectRequest);
                const childInfo = getChildInfo(inspectRequest);
                return (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="bg-[#FFF4E8] rounded-xl p-3.5 border border-[#F5D5B8]">
                        <p className="text-[11px] font-bold uppercase text-slate-500 mb-1">Parent Details</p>
                        <p className="font-bold text-[#172B50]">{parentInfo.name}</p>
                        <p className="text-xs text-slate-600 flex items-center gap-1.5 mt-1">
                          <Phone className="w-3.5 h-3.5 text-[#F4510B]" /> {parentInfo.phone}
                        </p>
                        <p className="text-xs text-slate-600 flex items-center gap-1.5 mt-1">
                          <Mail className="w-3.5 h-3.5 text-[#F4510B]" /> {parentInfo.email}
                        </p>
                      </div>
                      <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200">
                        <p className="text-[11px] font-bold uppercase text-slate-500 mb-1">Kid Details</p>
                        <p className="font-bold text-[#172B50]">{childInfo.name}</p>
                        <p className="text-xs text-slate-600 mt-1">Kid ID: {childInfo.kidId}</p>
                        <p className="text-xs text-slate-600 mt-1">Age: {childInfo.age} yrs</p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase text-slate-500">Program Selection</span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                            REQUEST_STATUS_STYLES[inspectRequest.status] || 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {inspectRequest.status}
                        </span>
                      </div>
                      <p className="font-extrabold text-[#172B50] text-base">{inspectRequest.programName}</p>
                      <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-[#F4510B]" /> {inspectRequest.locationName}
                        </span>
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-[#F4510B]" /> Batch: {inspectRequest.assignedBatchName || inspectRequest.preferredBatchName || inspectRequest.preferredBatchId || inspectRequest.batchName || inspectRequest.batchId}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-[#F4510B]" /> Requested: {inspectRequest.requestDate}
                        </span>
                      </div>
                    </div>

                    {inspectRequest.notes && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                        <p className="text-[11px] font-bold uppercase text-slate-500 mb-1 flex items-center gap-1">
                          <FileText className="w-3.5 h-3.5" /> Parent Notes
                        </p>
                        <p className="text-xs text-slate-700">{inspectRequest.notes}</p>
                      </div>
                    )}

                    {inspectRequest.adminNotes && (
                      <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5">
                        <p className="text-[11px] font-bold uppercase text-blue-700 mb-1">Admin Internal Notes</p>
                        <p className="text-xs text-slate-700">{inspectRequest.adminNotes}</p>
                      </div>
                    )}

                    {inspectRequest.rejectionReason && (
                      <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
                        <p className="text-[11px] font-bold uppercase text-rose-700 mb-1">Rejection Reason</p>
                        <p className="text-xs text-rose-800">{inspectRequest.rejectionReason}</p>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              {isPendingReq(inspectRequest) && (
                <>
                  <button
                    type="button"
                    onClick={() => openRejectModal(inspectRequest)}
                    className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer"
                  >
                    Reject Request
                  </button>
                  <button
                    type="button"
                    onClick={() => openApproveModal(inspectRequest)}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Approve & Assign Batch
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setInspectRequest(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* APPROVE / REJECT / CHANGE BATCH ACTION MODAL */}
      {actionModal && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-md p-4">
          <form
            onSubmit={handleConfirmModal}
            className="bg-white rounded-2xl border border-[#F5D5B8] max-w-lg w-full shadow-2xl overflow-hidden"
          >
            <div className="bg-[#172B50] text-white px-6 py-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-orange-300">
                  {actionModal.type === 'approve'
                    ? 'Approve Enrollment'
                    : actionModal.type === 'reject'
                    ? 'Reject Enrollment'
                    : 'Reassign Training Batch'}
                </p>
                <h3 className="text-lg font-extrabold">{actionModal.record.childName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {modalError && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="bg-[#FFF4E8] rounded-xl p-3.5 border border-[#F5D5B8] text-xs space-y-1">
                <p className="font-bold text-[#172B50]">{actionModal.record.programName}</p>
                <p className="text-slate-600">Academy Location: {actionModal.record.locationName}</p>
              </div>

              {(actionModal.type === 'approve' || actionModal.type === 'change_batch') && (
                <div>
                  <label className="block text-xs font-bold text-[#172B50] mb-1.5">
                    Assign Training Batch *
                  </label>
                  <AppSelect
                    value={selectedBatchId}
                    onChange={(e) => setSelectedBatchId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#F4510B]"
                    required
                  >
                    <option value="">Select active batch...</option>
                    {getMatchingBatches(
                      actionModal.record.programId,
                      actionModal.record.programName,
                      actionModal.record.locationName
                    ).map((b) => {
                      const m = getBatchMetrics(b, { confirmedEnrollments, students });
                      return (
                        <option key={b.id} value={b.id} disabled={m.availableSeats <= 0 && b.id !== actionModal.record.batchId}>
                          {b.name} ({b.id}) — {b.timing || 'Schedule TBD'} [{m.availableSeats} seats left]
                        </option>
                      );
                    })}
                  </AppSelect>
                </div>
              )}

              {actionModal.type === 'reject' && (
                <div>
                  <label className="block text-xs font-bold text-[#172B50] mb-1.5">
                    Rejection Reason *
                  </label>
                  <textarea
                    rows={3}
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Explain clearly why this request cannot be approved (e.g., batch full, age group mismatch)..."
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#F4510B]"
                    required
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#172B50] mb-1.5">
                  Internal Admin Notes (Optional — never exposed to parents)
                </label>
                <textarea
                  rows={2}
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  placeholder="Add internal review notes for academy operations..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:border-[#F4510B]"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer ${
                  actionModal.type === 'reject'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#F4510B] hover:bg-orange-600'
                }`}
              >
                {actionModal.type === 'approve'
                  ? 'Confirm Approval & Enroll'
                  : actionModal.type === 'reject'
                  ? 'Confirm Rejection'
                  : 'Save Batch Assignment'}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}
    </div>
  );
};

export default EnrollmentRequestsPage;
