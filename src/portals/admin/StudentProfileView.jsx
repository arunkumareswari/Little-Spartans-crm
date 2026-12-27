import React, { useCallback, useState } from 'react';
import { ArrowLeft, Award, CalendarCheck, CreditCard, GraduationCap, History, Plus, User } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { useKidProfileApi } from '../../features/people/useKidProfileApi';
import { rupees } from '../../features/plans/useMembershipPlansApi';
import { periodLabel, usePaymentsApi } from '../../features/plans/usePaymentsApi';
import AddPaymentModal from './AddPaymentModal';
import EnrolmentClasses from './EnrolmentClasses';
import PackFlow from './PackFlow';
import { activateEnrolment, withdrawEnrolment } from '../../services/kids';
import { useQueryClient } from '@tanstack/react-query';
import { PaymentsTable, VoidPaymentModal } from './PaymentsTab';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import KidAvatar from '../../components/common/KidAvatar';
import PageHeader from '../../components/common/PageHeader';

// Program tab: enrolments that are over, how a date reads, and the status colours.
const PAST_STATUSES = ['Ended', 'Withdrawn'];
const longDate = (ymd) => (ymd ? new Date(`${ymd}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const STATUS_TONE = {
  Active: 'bg-emerald-50 text-emerald-700',
  Upcoming: 'bg-blue-50 text-blue-700',
  Ended: 'bg-slate-100 text-slate-600',
  Withdrawn: 'bg-rose-50 text-rose-700',
  'Pending Payment': 'bg-amber-50 text-amber-700',
};

const PROFILE_TABS = [
  { id: 'overview', label: 'Overview', icon: User },
  { id: 'program', label: 'Program', icon: GraduationCap },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'performance', label: 'Performance', icon: Award },
];

const Card = ({ icon: Icon, title, children }) => (
  <section className="bg-white rounded-2xl border border-[#172B5014] shadow-xs p-5">
    <h2 className="text-base font-extrabold text-[#172B50] flex items-center gap-2 mb-4">
      <Icon className="w-[18px] h-[18px] text-[#F4510B]" />
      <span>{title}</span>
    </h2>
    {children}
  </section>
);
/** One "label: value" line of a card. */
const Row = ({ label, children }) => (
  <div className="flex items-start justify-between gap-6 py-2.5 border-t border-[#172B500C] text-[13px]">
    <dt className="text-[#172B50]/65 shrink-0">{label}</dt>
    <dd className="font-semibold text-[#172B50] text-right min-w-0 break-words">{children}</dd>
  </div>
);

/** The kid's journey, oldest first: enquiry, demo, payments, joining, renewals, plan ends and leaving. */
export function historyOf({ enquiry = null, enrollments, payments }, today) {
  const rows = [];
  const add = (id, date, title, about, tone = 'bg-[#F4510B]') => rows.push({ id, date, title, about, tone });
  if (enquiry) {
    add('enquiry', enquiry.date, 'Enquiry', enquiry.code);
    enquiry.demos.forEach((d, i) => {
      add(`demo-${d.id}`, d.bookedOn, i === 0 ? 'Moved to demo' : 'Demo booked again', `Demo on ${longDate(d.date)}, ${d.time} · ${d.place}`);
      if (d.status === 'ATTENDED') add(`attended-${d.id}`, d.date, 'Demo attended', `${d.program} · ${d.place}`, 'bg-emerald-600');
      if (d.status === 'NO_SHOW') add(`missed-${d.id}`, d.date, 'Demo missed', `${d.program} · ${d.place}`, 'bg-rose-600');
    });
  }
  payments.forEach((p) =>
    p.status === 'PAID'
      ? add(p.id, p.paidOn, `Payment received: ${rupees(p.amountInr)}`, periodLabel(p), 'bg-emerald-600')
      : add(p.id, p.paidOn, `Payment cancelled: ${rupees(p.amountInr)}`, periodLabel(p), 'bg-slate-400'));
  enrollments
    .filter((e) => e.status !== 'Pending Payment')
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .forEach((e) => {
      const about = [e.program, e.plan].filter(Boolean).join(' · ');
      if (e.termNo > 1) add(`start-${e.id}`, e.activatedOn, 'Plan renewed', about);
      else add(`start-${e.id}`, e.activatedOn < e.startDate ? e.activatedOn : e.startDate, 'Joined', about); // an older kid entered later joined on the start date
      if (e.withdrawnOn) add(`left-${e.id}`, e.withdrawnOn, 'Withdrawn', about, 'bg-rose-600');
      else if (e.endDate < today) add(`end-${e.id}`, e.endDate, 'Plan completed', about, 'bg-slate-400'); // its last day is still a class day
    });
  return rows.filter((x) => x.date <= today).sort((a, b) => a.date.localeCompare(b.date)); // same day: the order above
}

export default function StudentProfileView({ student, onBack }) {
  const { addToast } = useCrm();
  const profile = useKidProfileApi(student.uuid);
  const [activeTab, setActiveTab] = useState('overview');

  const presentCount = profile.attendance.filter((r) => r.status === 'Present').length;
  const absentCount = profile.attendance.filter((r) => r.status === 'Absent').length;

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

  // The plans the kid is on now; when there is none, the last one.
  const livePlans = studentEnrollments.filter((e) => !PAST_STATUSES.includes(e.status));
  const latest = [...studentEnrollments].sort((a, b) => b.startDate.localeCompare(a.startDate));
  const shownPlans = livePlans.length > 0 ? livePlans : latest.slice(0, 1);
  const history = historyOf({ enquiry: profile.enquiry, enrollments: studentEnrollments, payments: paymentsApi.payments }, todayLocalIso());

  return (
    <div className="space-y-5">
      {profile.loadError && (
        <div className="px-4 py-3 rounded-xl border text-xs font-bold bg-rose-50 border-rose-200 text-rose-800">
          Could not load: {profile.loadError.message}
        </div>
      )}

      <PageHeader title={student.name} />

      {/* Back to the list, and the tabs */}
      <div className="flex items-center gap-2 border-b border-[#172B5014]">
        <button type="button" onClick={onBack} aria-label="Back to Kids" title="Back to Kids" className="w-9 h-9 mb-1.5 rounded-xl bg-[#FFF4E8] text-[#F4510B] flex items-center justify-center hover:bg-[#F4510B] hover:text-white transition-colors cursor-pointer shrink-0">
          <ArrowLeft className="w-[18px] h-[18px]" />
        </button>
        <div className="flex items-center gap-1 overflow-x-auto overflow-y-hidden no-scrollbar">
          {PROFILE_TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={activeTab === id ? 'true' : undefined}
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-bold whitespace-nowrap transition-colors cursor-pointer border-b-2 ${
                activeTab === id ? 'border-[#F4510B] text-[#F4510B]' : 'border-transparent text-[#172B50]/70 hover:text-[#172B50]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card icon={User} title="Kid Details">
            <div className="flex items-center gap-3 pb-4">
              <KidAvatar student={student} size="w-12 h-12" />
              <div className="min-w-0">
                <p className="text-[15px] font-extrabold text-[#F4510B]">{student.id}</p>
                <span className={`inline-block mt-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${STATUS_TONE[student.status] || 'bg-slate-100 text-slate-600'}`}>{student.status}</span>
              </div>
            </div>
            <dl>
              <Row label="Age">{student.age} yrs</Row>
              <Row label="Date of Birth">{longDate(student.dob)}</Row>
              <Row label="Gender">{student.gender || '—'}</Row>
              <Row label="Parent">{student.parentName || '—'}</Row>
              <Row label="Phone">{student.parentPhone ? <a href={`tel:${student.parentPhone}`} className="text-[#F4510B] hover:underline">{student.parentPhone}</a> : '—'}</Row>
              <Row label="Email">{student.parentEmail ? <a href={`mailto:${student.parentEmail}`} className="text-[#F4510B] hover:underline">{student.parentEmail}</a> : '—'}</Row>
              <Row label="Medical Notes">
                {student.medicalLocked === undefined ? 'Loading...' : student.medicalLocked ? 'Needs medical access' : student.medicalNote ? <span className="text-rose-700 whitespace-pre-line">{student.medicalNote}</span> : '—'}
              </Row>
            </dl>
          </Card>

          <Card icon={CalendarCheck} title={livePlans.length > 0 || shownPlans.length === 0 ? 'Current Plan' : 'Last Plan'}>
            {shownPlans.length === 0 && <p className="text-[13px] text-[#172B50]/65 pb-4">{profile.loading ? 'Loading...' : 'No plan yet.'}</p>}
            {shownPlans.map((enr) => (
              <div key={enr.id} className={shownPlans.length > 1 ? 'pb-5' : ''}>
                <div className="flex items-start justify-between gap-3 pb-3">
                  <div>
                    <p className="text-[15px] font-extrabold text-[#172B50]">{enr.program}</p>
                    {enr.plan && <p className="text-[13px] text-[#172B50]/65 mt-0.5">{enr.plan}</p>}
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${STATUS_TONE[enr.status] || STATUS_TONE.Active}`}>{enr.status}</span>
                </div>
                <dl>
                  <Row label="Batch">{enr.batch}</Row>
                  {enr.days && <Row label="Days">{enr.days}</Row>}
                  {enr.time && <Row label="Time">{enr.time}</Row>}
                  <Row label="Location">{enr.center}</Row>
                  {enr.coaches.length > 0 && <Row label="Coach">{enr.coaches.join(', ')}</Row>}
                  {enr.sessionsLeft !== null && <Row label="Classes Left">{enr.sessionsLeft} of {enr.totalSessions}</Row>}
                  <Row label="Due Date"><span className={enr.status === 'Ended' ? 'text-rose-700' : undefined}>{longDate(enr.endDate)}</span></Row>
                </dl>
              </div>
            ))}
            <dl>
              <Row label="Attendance"><span className="text-emerald-700">{presentCount} Present</span> · <span className="text-rose-700">{absentCount} Absent</span></Row>
              <Row label="Compensation Classes">{profile.compensationsLeft} available</Row>
            </dl>
          </Card>

          <Card icon={History} title="History">
            {history.length === 0 && <p className="text-[13px] text-[#172B50]/65">Nothing yet.</p>}
            <ol className="max-h-[440px] overflow-y-auto">
              {history.map((h, i) => (
                <li key={h.id} className="relative pl-6 pb-5 last:pb-0">
                  {i < history.length - 1 && <span aria-hidden="true" className="absolute left-[5px] top-3 -bottom-1.5 w-0.5 bg-[#172B5014]" />}
                  <span aria-hidden="true" className={`absolute left-0 top-1 w-3 h-3 rounded-full ${h.tone}`} />
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-[13px] font-bold text-[#172B50]">{h.title}</p>
                    <span className="text-xs font-semibold text-[#172B50]/70 whitespace-nowrap">{longDate(h.date)}</span>
                  </div>
                  <p className="text-xs text-[#172B50]/65 mt-0.5">{h.about}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      )}

      {/* TAB 2: PROGRAM */}
      {activeTab === 'program' && (
        <div className="space-y-4">
          {[
            {
              title: 'Current Plan',
              items: studentEnrollments.filter((e) => !PAST_STATUSES.includes(e.status)),
            },
            {
              title: 'Past Plans',
              items: studentEnrollments.filter((e) => PAST_STATUSES.includes(e.status)),
            },
          ].map((group) => (
            <div key={group.title} className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-xs overflow-x-auto space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-[#172B50]">{group.title}</h2>
              </div>
              {group.items.length === 0 ? (
                <div className="py-2 text-[13px] text-[#172B50]/65">No {group.title.toLowerCase()}.</div>
              ) : (
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#172B5012] text-xs text-[#172B50]/60">
                      <th className="py-2 pr-3">Program</th>
                      <th className="py-2 pr-3">Start – Due Date</th>
                      <th className="py-2 pr-3">Batch</th>
                      <th className="py-2 pr-3">Classes Done</th>
                      <th className="py-2 pr-3">Classes Left</th>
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
                            {enr.plan && <span className="block text-xs font-medium text-[#172B50]/70">{enr.plan}</span>}
                          </td>
                          <td className="py-2.5 pr-3 text-[#172B50]/80 whitespace-nowrap">
                            {longDate(enr.startDate)}{enr.endDate ? ` – ${longDate(enr.endDate)}` : ''}
                          </td>
                          <td className="py-2.5 pr-3 text-[#172B50]/80">
                            <span className="block font-bold text-[#172B50]">{[enr.batch, enr.days].filter(Boolean).join(' ')}</span>
                            <span className="block text-xs">{[enr.time, enr.center].filter(Boolean).join(' · ')}</span>
                            {enr.coaches?.length > 0 && <span className="block text-xs">Coach: {enr.coaches.join(', ')}</span>}
                          </td>
                          <td className="py-2.5 pr-3 min-w-[140px]">
                            {done === null ? (
                              <span className="text-[#172B50]/60">—</span>
                            ) : (
                              <>
                                <div className="flex items-center justify-between text-xs font-bold text-[#172B50] mb-1">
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
                            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${STATUS_TONE[enr.status] || STATUS_TONE.Active}`}>
                              {enr.status || 'Active'}
                            </span>
                            {enr.canRenew && (
                              <button type="button" onClick={() => setPackTarget({ kidId: student.uuid, renew: enr.id })} className="block mt-1.5 px-2 py-1 rounded-lg text-xs font-bold border border-[#F4510B] text-[#F4510B] hover:bg-[#FFF4E8] cursor-pointer whitespace-nowrap">
                                Renew Plan
                              </button>
                            )}
                            {enr.status === 'Pending Payment' && (
                              <div className="flex gap-1.5 mt-1.5">
                                <button type="button" onClick={() => setAddingPayment(true)} className="px-2 py-1 rounded-lg text-xs font-bold border border-[#F4510B] text-[#F4510B] hover:bg-[#FFF4E8] cursor-pointer whitespace-nowrap">
                                  Add Payment
                                </button>
                                <button type="button" disabled={activatingId === enr.id} onClick={() => activatePack(enr)} className="px-2 py-1 rounded-lg text-xs font-bold bg-[#F4510B] text-white hover:brightness-110 disabled:opacity-50 cursor-pointer whitespace-nowrap">
                                  {activatingId === enr.id ? 'Activating...' : 'Activate Pack'}
                                </button>
                                <button type="button" disabled={activatingId === enr.id} onClick={() => cancelPack(enr)} className="px-2 py-1 rounded-lg text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50 cursor-pointer whitespace-nowrap">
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
              {group.items
                .filter((enr) => enr.status !== 'Pending Payment')
                .map((enr) => (
                  <EnrolmentClasses key={`classes-${enr.id}`} enrolmentId={enr.id} title={[enr.program, enr.days].filter(Boolean).join(' · ')} startOpen={!PAST_STATUSES.includes(enr.status)} />
                ))}
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: PAYMENTS */}
      {activeTab === 'payments' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs overflow-hidden">
          <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-[#172B5010]">
            <div>
              <h2 className="text-base font-extrabold text-[#172B50]">Payment History</h2>
              <p className="text-[13px] text-[#172B50]/65">Collected so far: {rupees(paymentsApi.collectedInr)}</p>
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

      {/* TAB 4: PERFORMANCE: the quarterly evaluations the coach has sent in */}
      {activeTab === 'performance' && (
        <div className="space-y-5">
          {profile.evaluations.length === 0 && (
            <div className="bg-white rounded-2xl border border-[#172B5014] p-8 text-center text-[13px] text-[#172B50]/65 shadow-xs">No evaluations for {student.name} yet.</div>
          )}
          {profile.evaluations.map((ev) => (
            <Card key={ev.id} icon={Award} title={`${ev.period} · ${ev.program}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 text-[13px]">
                <span className="text-[#172B50]/65">Coach: <strong className="text-[#172B50]">{ev.coach}</strong></span>
                {ev.confirmed ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">{ev.overall !== null ? `Overall ${ev.overall} / 5` : 'Confirmed'}</span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 font-bold">Waiting for Super Coach</span>
                )}
              </div>
              <dl className="grid grid-cols-1 md:grid-cols-2 md:gap-x-10">
                {ev.scores.map((sc) => <Row key={sc.id} label={sc.skill}>{sc.rating ? `${sc.rating} / 5` : '—'}</Row>)}
              </dl>
              {ev.notes.map(([label, text]) => (
                <p key={label} className="pt-3 text-[13px] text-[#172B50] whitespace-pre-line"><strong>{label}:</strong> {text}</p>
              ))}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
