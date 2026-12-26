import React, { useCallback, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Calendar,
  ClipboardCheck,
  CreditCard,
  FileText,
  GraduationCap,
  History,
  Mail,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  Plus,
  Send,
  User,
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { useKidProfileApi } from '../../features/people/useKidProfileApi';
import { rupees } from '../../features/plans/useMembershipPlansApi';
import { periodLabel, usePaymentsApi } from '../../features/plans/usePaymentsApi';
import AddPaymentModal from './AddPaymentModal';
import PackFlow from './PackFlow';
import { activateEnrolment, withdrawEnrolment } from '../../services/kids';
import { useQueryClient } from '@tanstack/react-query';
import { PaymentsTable, VoidPaymentModal } from './PaymentsTab';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import { ATTENDANCE_APPROVAL_STATUSES, ATTENDANCE_STATUSES } from '../../services/attendanceService';

// Program tab: enrolments that are over, how a date reads, and the status colours.
const PAST_STATUSES = ['Ended', 'Withdrawn'];
const longDate = (ymd) => (ymd ? new Date(`${ymd}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const dayDate = (ymd) => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const STATUS_TONE = {
  Active: 'bg-emerald-50 text-emerald-700',
  Upcoming: 'bg-blue-50 text-blue-700',
  Ended: 'bg-slate-100 text-slate-600',
  Withdrawn: 'bg-rose-50 text-rose-700',
  'Pending Payment': 'bg-amber-50 text-amber-700',
};

const PROFILE_TABS = [
  { id: 'overview', label: 'Overview', icon: User },
  { id: 'info', label: 'Info', icon: FileText },
  { id: 'item', label: 'Item', icon: Package },
  { id: 'program', label: 'Program', icon: GraduationCap },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
  { id: 'performance', label: 'Performance', icon: Award },
];

export default function StudentProfileView({ student, onBack }) {
  const { addToast } = useCrm();
  const profile = useKidProfileApi(student.uuid);
  const [activeTab, setActiveTab] = useState('overview');
  const [commentText, setCommentText] = useState('');
  const { comments } = profile;

  const studentAttendance = profile.attendance;

  const approvedAttendance = useMemo(
    () => studentAttendance.filter((r) => r.approvalStatus === ATTENDANCE_APPROVAL_STATUSES.APPROVED),
    [studentAttendance]
  );

  const presentCount = approvedAttendance.filter((r) => r.status === ATTENDANCE_STATUSES.PRESENT).length;
  const absentCount = approvedAttendance.filter((r) => r.status === ATTENDANCE_STATUSES.ABSENT).length;
  const totalMarked = presentCount + absentCount;
  const attendancePct = totalMarked > 0 ? Math.round((presentCount / totalMarked) * 100) : 0;

  const studentCompensations = profile.compensations;

  const paymentsApi = usePaymentsApi({ childId: student.uuid, limit: 100 });
  const [addingPayment, setAddingPayment] = useState(false);
  const [activatingId, setActivatingId] = useState(null);
  const queryClient = useQueryClient();
  // A pending pack (enrolled, waiting for payment) joins the classes once a payment is recorded.
  const activatePack = async (enr) => {
    setActivatingId(enr.id);
    try {
      await activateEnrolment(enr.id);
      await queryClient.invalidateQueries({ queryKey: ['kids'] });
      addToast('Pack activated. The kid now shows in the classes.', 'success');
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setActivatingId(null);
    }
  };
  /** A pack entered by mistake, or a parent who changed their mind, before any payment. */
  const cancelPack = async (enr) => {
    if (!window.confirm(`Cancel ${enr.plan || 'this pack'} for ${student.name}? It has not started.`)) return;
    setActivatingId(enr.id);
    try {
      await withdrawEnrolment(enr.id, { confirm: true, reason: 'Cancelled before payment', effectiveDate: todayLocalIso(), version: enr.version });
      await queryClient.invalidateQueries({ queryKey: ['kids'] });
      addToast('Pack cancelled.', 'success');
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setActivatingId(null);
    }
  };
  const [packTarget, setPackTarget] = useState(null);
  const closePack = useCallback(() => setPackTarget(null), []);
  const pendingPack = profile.enrollments.find((e) => e.status === 'Pending Payment') || null;
  const payFor = pendingPack || profile.enrollments[0] || null;
  const [voidingPayment, setVoidingPayment] = useState(null);
  const [editingPayment, setEditingPayment] = useState(null);

  const studentEnrollments = profile.enrollments;

  // Performance evaluations have no backend.
  const studentEvaluations = [];

  const handleAddComment = async (e) => {
    e.preventDefault();
    const text = commentText.trim();
    if (!text) return;
    try {
      await profile.addComment(text);
      setCommentText('');
      addToast('Comment saved.', 'success');
    } catch (error) {
      addToast(error.message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      {profile.loadError && (
        <div className="px-4 py-3 rounded-xl border text-xs font-bold bg-rose-50 border-rose-200 text-rose-800">
          Could not load: {profile.loadError.message}
        </div>
      )}

      {/* Profile Header */}
      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="w-9 h-9 rounded-xl bg-[#FFF4E8] text-[#F4510B] flex items-center justify-center hover:bg-[#F4510B] hover:text-white transition-colors cursor-pointer shrink-0"
            title="Back to Kid Directory"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black text-[#172B50] tracking-tight">
                {student.name}
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-[#FFF4E8] text-[#F4510B] text-[10.5px] font-bold">
                {student.id}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10.5px] font-bold">
                {student.status || 'Active'}
              </span>
            </div>
            <p className="text-xs text-[#172B50]/65 font-medium mt-0.5">
              {student.program || 'Program'} • {student.center || 'Center'} • Parent: {student.parentName || '—'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {student.parentPhone && (
            <a
              href={`tel:${student.parentPhone}`}
              className="px-3 py-1.5 rounded-xl bg-[#FFF4E8] text-[#172B50] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#FFE8D6]"
            >
              <Phone className="w-3.5 h-3.5 text-[#F4510B]" />
              <span>{student.parentPhone}</span>
            </a>
          )}
          {student.parentEmail && (
            <a
              href={`mailto:${student.parentEmail}`}
              className="w-9 h-9 rounded-xl bg-white border border-[#172B5018] flex items-center justify-center text-[#172B50] hover:bg-[#FFF4E8]"
              title={student.parentEmail}
            >
              <Mail className="w-4 h-4" />
            </a>
          )}
        </div>
      </div>

      {/* 8 Profile Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar border-b border-[#172B5012]">
        {PROFILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-t-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer border-b-2 ${
                isActive
                  ? 'border-[#F4510B] text-[#F4510B] bg-[#FFF4E8]/50'
                  : 'border-transparent text-[#172B50]/70 hover:text-[#172B50] hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Left: Student Card */}
          <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[#FFF4E8] text-[#F4510B] flex items-center justify-center font-black text-lg">
                {(student.name || 'S').charAt(0).toUpperCase()}
              </div>
              <div>
                <h3 className="text-sm font-black text-[#172B50]">{student.name}</h3>
                <p className="text-xs text-[#172B50]/65">
                  {student.gender || 'Kid'} • Age {student.age || '—'}
                </p>
              </div>
            </div>
            <div className="space-y-2 pt-2 border-t border-[#172B500C] text-xs">
              <div className="flex justify-between">
                <span className="text-[#172B50]/60">Active Program</span>
                <strong className="text-[#172B50]">{student.program || '—'}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#172B50]/60">Location</span>
                <strong className="text-[#172B50]">{student.center || '—'}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#172B50]/60">Approved Attendance</span>
                <strong className="text-emerald-700">
                  {presentCount} P | {absentCount} A ({attendancePct}%)
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#172B50]/60">Compensations</span>
                <strong className="text-[#F4510B]">{studentCompensations.length}</strong>
              </div>
            </div>
          </div>

          {/* Middle: Internal Comments */}
          <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs flex flex-col justify-between space-y-3">
            <div>
              <h3 className="text-sm font-black text-[#172B50] flex items-center gap-1.5 mb-3">
                <MessageSquare className="w-4 h-4 text-[#F4510B]" />
                <span>Comments</span>
              </h3>
              {comments.length === 0 ? (
                <p className="text-xs text-[#172B50]/55 py-6 text-center">No comments recorded yet.</p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {comments.map((c) => (
                    <div key={c.id} className="p-2.5 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/15 text-xs">
                      <p className="text-[#172B50] font-medium">{c.text}</p>
                      <p className="text-[10px] text-[#172B50]/55 mt-1">{c.author} • {c.timestamp}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <form onSubmit={handleAddComment} className="flex items-center gap-2 pt-2 border-t border-[#172B500C]">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Add internal comment..."
                className="flex-1 px-3 py-1.5 rounded-xl border border-[#172B5018] text-xs outline-none focus:border-[#F4510B]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl bg-[#F4510B] text-white text-xs font-bold hover:bg-[#d94406] cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>

          {/* Right: Activity & History */}
          <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs space-y-3">
            <h3 className="text-sm font-black text-[#172B50] flex items-center gap-1.5">
              <History className="w-4 h-4 text-[#F4510B]" />
              <span>History</span>
            </h3>
            <div className="space-y-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <p className="font-bold text-[#172B50]">Kid Enrolled</p>
                <p className="text-[11px] text-[#172B50]/60">{student.program || 'Program'} • {student.enrollmentDate || student.createdAt || 'Active'}</p>
              </div>
              {paymentsApi.payments.slice(0, 3).map((p) => (
                <div key={p.id} className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-100">
                  <p className="font-bold text-[#172B50]">Payment {p.status === 'PAID' ? 'received' : 'void'}: {rupees(p.amountInr)}</p>
                  <p className="text-[11px] text-[#172B50]/60">{periodLabel(p)} • {p.paidOn}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INFO */}
      {activeTab === 'info' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {[
            ['Full Name', student.name],
            ['Gender', student.gender || '—'],
            ['Age / DOB', student.dob || student.age || '—'],
            ['Parent Name', student.parentName || '—'],
            ['Parent Mobile', student.parentPhone || '—'],
            ['Parent Email', student.parentEmail || '—'],
            ['Academy Location', student.center || '—'],
            ['Address', student.address || '—'],
            ['School Name', student.schoolName || '—'],
          ].map(([label, val]) => (
            <div key={label} className="p-3 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/10">
              <span className="text-[10.5px] font-bold text-[#172B50]/60 block">{label}</span>
              <strong className="text-xs font-bold text-[#172B50] mt-0.5 block">{val}</strong>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: ITEM */}
      {activeTab === 'item' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-8 text-center text-xs text-[#172B50]/60 shadow-xs">
          No academy items or equipment purchases recorded for {student.name}.
        </div>
      )}

      {/* TAB 4: PROGRAM */}
      {activeTab === 'program' && (
        <div className="space-y-4">
          {[
            {
              title: 'Current Subscriptions',
              items: studentEnrollments.filter((e) => !PAST_STATUSES.includes(e.status)),
            },
            {
              title: 'Past Subscriptions',
              items: studentEnrollments.filter((e) => PAST_STATUSES.includes(e.status)),
            },
          ].map((group) => (
            <div key={group.title} className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs overflow-x-auto space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#172B50]">{group.title}</h3>
                <span className="text-[11px] font-bold text-[#172B50]/60">{group.items.length}</span>
              </div>
              {group.items.length === 0 ? (
                <div className="py-4 text-center text-xs text-[#172B50]/60">No {group.title.toLowerCase()} for {student.name}.</div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#172B5012] text-[10.5px] uppercase text-[#172B50]/60">
                      <th className="py-2 pr-3">Program</th>
                      <th className="py-2 pr-3">Validity</th>
                      <th className="py-2 pr-3">Assigned Class</th>
                      <th className="py-2 pr-3">Sessions &amp; Usage</th>
                      <th className="py-2 pr-3">Remaining</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#172B500C]">
                    {group.items.map((enr) => {
                      const total = Number(enr.totalSessions || 0);
                      const done = enr.completedSessions; // null when withdrawn: no count to show
                      const pct = total > 0 && done !== null ? Math.min(100, Math.round((done / total) * 100)) : 0;
                      return (
                        <tr key={enr.id} className="hover:bg-[#FFF9F2]">
                          <td className="py-2.5 pr-3 font-bold text-[#172B50]">
                            {enr.program}
                            {enr.plan && <span className="block text-[11px] font-medium text-[#172B50]/70">{enr.plan}</span>}
                          </td>
                          <td className="py-2.5 pr-3 text-[#172B50]/80 whitespace-nowrap">
                            {longDate(enr.startDate)}{enr.endDate ? ` – ${longDate(enr.endDate)}` : ''}
                          </td>
                          <td className="py-2.5 pr-3 text-[#172B50]/80">
                            <span className="block font-bold text-[#172B50]">{enr.batch || enr.batchName || '—'}</span>
                            <span className="block text-[11px]">{[enr.center, enr.schedule].filter(Boolean).join(' · ')}</span>
                            {enr.coaches?.length > 0 && <span className="block text-[11px]">Coach: {enr.coaches.join(', ')}</span>}
                          </td>
                          <td className="py-2.5 pr-3 min-w-[140px]">
                            {done === null ? (
                              <span className="text-[#172B50]/60">—</span>
                            ) : (
                              <>
                                <div className="flex items-center justify-between text-[11px] font-bold text-[#172B50] mb-1">
                                  <span>{done} / {total}</span>
                                  <span className="text-[#F4510B]">{pct}%</span>
                                </div>
                                <div className="w-full h-1.5 rounded-full bg-[#172B5012] overflow-hidden">
                                  <div className="h-full rounded-full bg-[#F4510B]" style={{ width: `${pct}%` }} />
                                </div>
                              </>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 font-bold text-[#172B50]">{enr.sessionsLeft ?? '—'}</td>
                          <td className="py-2.5">
                            <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${STATUS_TONE[enr.status] || STATUS_TONE.Active}`}>
                              {enr.status || 'Active'}
                            </span>
                            {enr.canRenew && (
                              <button type="button" onClick={() => setPackTarget({ kidId: student.uuid, renew: enr.id })} className="block mt-1.5 px-2 py-1 rounded-lg text-[10px] font-bold border border-[#F4510B] text-[#F4510B] hover:bg-[#FFF4E8] cursor-pointer whitespace-nowrap">
                                Renew Plan
                              </button>
                            )}
                            {enr.status === 'Pending Payment' && (
                              <div className="flex gap-1.5 mt-1.5">
                                <button type="button" onClick={() => setAddingPayment(true)} className="px-2 py-1 rounded-lg text-[10px] font-bold border border-[#F4510B] text-[#F4510B] hover:bg-[#FFF4E8] cursor-pointer whitespace-nowrap">
                                  Add Payment
                                </button>
                                <button type="button" disabled={activatingId === enr.id} onClick={() => activatePack(enr)} className="px-2 py-1 rounded-lg text-[10px] font-bold bg-[#F4510B] text-white hover:brightness-110 disabled:opacity-50 cursor-pointer whitespace-nowrap">
                                  {activatingId === enr.id ? 'Activating...' : 'Activate Pack'}
                                </button>
                                <button type="button" disabled={activatingId === enr.id} onClick={() => cancelPack(enr)} className="px-2 py-1 rounded-lg text-[10px] font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50 cursor-pointer whitespace-nowrap">
                                  Cancel
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {group.title === 'Current Subscriptions' &&
                group.items
                  .filter((enr) => enr.nextClasses?.length > 0)
                  .map((enr) => (
                    <div key={`next-${enr.id}`} className="pt-3 border-t border-[#172B5012]">
                      <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-[#172B50]/70 mb-2">
                        Next classes · {enr.program} – {enr.batch}
                      </h4>
                      <table className="w-full text-left text-xs">
                        <tbody className="divide-y divide-[#172B500C]">
                          {enr.nextClasses.map((c) => (
                            <tr key={c.id}>
                              <td className="py-2 pr-3 font-bold text-[#172B50] whitespace-nowrap">{dayDate(c.date)}</td>
                              <td className="py-2 pr-3 text-[#172B50]/80 whitespace-nowrap">{c.time}</td>
                              <td className="py-2 pr-3 text-[#172B50]/80">{c.coaches.length ? c.coaches.join(', ') : 'Coach not assigned'}</td>
                              <td className="py-2 text-right">
                                {c.status !== 'Scheduled' && (
                                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[10.5px] font-bold">{c.status}</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
            </div>
          ))}
        </div>
      )}

      {/* TAB 5: PAYMENTS */}
      {activeTab === 'payments' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs overflow-hidden">
          <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-[#172B5010]">
            <div>
              <h3 className="text-sm font-black text-[#172B50]">Payment History</h3>
              <p className="text-[11px] text-[#172B50]/60 font-medium">Collected so far: {rupees(paymentsApi.collectedInr)}</p>
            </div>
            <button
              type="button"
              onClick={() => setAddingPayment(true)}
              className="px-3.5 py-2 rounded-xl bg-[#F4510B] text-white text-xs font-extrabold flex items-center gap-1.5 hover:brightness-110 cursor-pointer shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Payment</span>
            </button>
          </div>
          {paymentsApi.isLoading ? <p className="px-4 py-6 text-xs text-[#172B50]/60">Loading payments...</p> : <PaymentsTable payments={paymentsApi.payments} showKid={false} onEdit={setEditingPayment} />}
        </div>
      )}

      <AddPaymentModal
        isOpen={addingPayment}
        onClose={() => setAddingPayment(false)}
        onSave={paymentsApi.record}
        kid={{ id: student.uuid, code: student.id, name: student.name, programId: payFor?.programId || '', planId: payFor?.planId || '', ...(pendingPack ? { periodFrom: pendingPack.startDate.slice(0, 7), periodTo: pendingPack.endDate.slice(0, 7) } : {}) }}
        month={pendingPack ? pendingPack.startDate.slice(0, 7) : ''}
      />
      <AddPaymentModal isOpen={Boolean(editingPayment)} onClose={() => setEditingPayment(null)} payment={editingPayment} onSave={(body) => paymentsApi.edit(editingPayment.id, body)} onVoid={(p) => { setEditingPayment(null); setVoidingPayment(p); }} />
      <PackFlow target={packTarget} onClose={closePack} />
      <VoidPaymentModal payment={voidingPayment} onClose={() => setVoidingPayment(null)} onConfirm={paymentsApi.voidIt} />

      {/* TAB 7: ATTENDANCE (Connected to Attendance Management) */}
      {activeTab === 'attendance' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-black text-[#172B50]">Approved Attendance History</h3>
            <div className="flex items-center gap-3 text-xs font-bold">
              <span className="text-emerald-700">{presentCount} Present</span>
              <span className="text-rose-700">{absentCount} Absent</span>
              <span className="text-sky-700">{studentCompensations.length} Makeup</span>
            </div>
          </div>
          {studentAttendance.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#172B50]/60">No attendance records found for {student.name}.</div>
          ) : (
            <div className="space-y-2">
              {studentAttendance.map((rec) => (
                <div key={rec.id} className="p-3 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/15 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-bold text-[#172B50]">{rec.batchName || rec.program || 'Class'} • {rec.location || student.center}</p>
                    <p className="text-[11px] text-[#172B50]/60">{rec.date} • Approval: {rec.approvalStatus || 'Pending'}</p>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-[10.5px] font-extrabold ${
                    rec.status === ATTENDANCE_STATUSES.PRESENT ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                  }`}>
                    {rec.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 8: PERFORMANCE */}
      {activeTab === 'performance' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs">
          {studentEvaluations.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#172B50]/60">No performance evaluations recorded for {student.name}.</div>
          ) : (
            <div className="space-y-2.5">
              {studentEvaluations.map((ev) => (
                <div key={ev.id} className="p-3 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/15 text-xs">
                  <div className="flex justify-between font-bold text-[#172B50]">
                    <span>{ev.program || student.program}</span>
                    <span className="text-[#F4510B]">Score: {ev.score ?? ev.overallScore ?? '—'}</span>
                  </div>
                  <p className="text-[#172B50]/70 mt-1">{ev.notes || ev.feedback || '—'}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
