import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Award, Briefcase, CalendarCheck, CalendarDays, CreditCard, Edit3, Eye, EyeOff, History, User } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import { coachRegister } from '../../services/coachAttendance';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';

const shift = (days) => {
  const d = new Date(`${todayLocalIso()}T00:00:00`);
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
};
/** "30-12-2026" */
const numberDate = (ymd) => (ymd ? ymd.slice(0, 10).split('-').reverse().join('-') : 'None');
/** The street and locality of a check-in; the full address stays on hover. */
const shortArea = (place) => place.split(',').slice(0, 2).join(',').trim();
const time = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : 'None');

const STATUS = {
  PRESENT: ['Present', 'bg-emerald-50 text-emerald-700'],
  LATE: ['Late', 'bg-amber-50 text-amber-700'],
  MISSED: ['Missed', 'bg-rose-50 text-rose-700'],
  UPCOMING: ['Upcoming', 'bg-blue-50 text-blue-700'],
};

const Card = ({ icon: Icon, title, children }) => (
  <section className="bg-white rounded-2xl border border-[#172B5014] shadow-xs p-5">
    <h2 className="text-base font-extrabold text-[#172B50] flex items-center gap-2 mb-4">
      <Icon className="w-[18px] h-[18px] text-[#F4510B]" />
      <span>{title}</span>
    </h2>
    {children}
  </section>
);
const Row = ({ label, children }) => (
  <div className="flex items-start justify-between gap-6 py-2.5 border-t border-[#172B500C] text-[13px]">
    <dt className="text-[#172B50]/65 shrink-0">{label}</dt>
    <dd className="font-semibold text-[#172B50] text-right min-w-0 break-words">{children || 'None'}</dd>
  </div>
);
const Table = ({ head, rows, empty }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-left text-[13px]">
      <thead>
        <tr className="text-[11px] uppercase tracking-wider text-[#172B50]/60">
          {head.map((h) => <th key={h} className="py-2 pr-4 font-extrabold">{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 && <tr><td colSpan={head.length} className="py-8 text-center text-[#172B50]/60">{empty}</td></tr>}
        {rows.map(({ key, cells }) => (
          <tr key={key} className="border-t border-[#172B500C] text-[#172B50] font-semibold">
            {cells.map((cell, i) => <td key={head[i]} className="py-2.5 pr-4">{cell}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
const Badge = ({ status }) => {
  const [label, tone] = STATUS[status] || [status, 'bg-slate-100 text-slate-600'];
  return <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${tone}`}>{label}</span>;
};

const outline = 'px-4 py-2 rounded-xl text-[13px] font-bold border border-[#F4510B] text-[#F4510B] hover:bg-[#FFF4E8] cursor-pointer';

/** One coach on a page of their own, laid out like the kid profile. */
export default function CoachProfileView({ coach, onBack, onEdit, onLoginLink, onToggleSuper, onToggleStatus, canAudit, bankShown, onToggleBank }) {
  const [tab, setTab] = useState('overview');
  // 30 days back and ahead: the register answers at most 62 days at once.
  const register = useQuery({ queryKey: ['coach-profile', 'register', coach.uuid], queryFn: () => coachRegister(shift(-30), shift(30), coach.uuid) });
  const today = todayLocalIso();
  const rows = [...(register.data || [])].sort((a, b) => new Date(a.session.startAt) - new Date(b.session.startAt));
  const upcoming = rows.filter((r) => r.status === 'UPCOMING');
  const past = rows.filter((r) => r.status !== 'UPCOMING').reverse();
  const month = past.filter((r) => r.session.sessionDate.slice(0, 7) === today.slice(0, 7));
  const attended = month.filter((r) => r.status !== 'MISSED').length;
  const next = upcoming[0];
  const batches = [...new Map(upcoming.map((r) => [r.session.batch.id, `${r.session.batch.name} · ${r.session.center.name}`])).values()];
  const isSuper = coach.roles?.includes('SUPER_COACH');
  const loading = register.isLoading ? 'Loading...' : null;
  const bank = coach.bankDetails || {};

  const tabs = [
    { id: 'overview', label: 'Overview', icon: User },
    { id: 'classes', label: 'Classes', icon: CalendarDays },
    { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
    { id: 'bank', label: 'Bank Details', icon: CreditCard },
    ...(canAudit ? [{ id: 'history', label: 'History', icon: History }] : []),
  ];

  return (
    <div className="space-y-5">
      <PageHeader title={coach.name} />

      <div className="flex flex-wrap items-center gap-2 border-b border-[#172B5014]">
        <button type="button" onClick={onBack} aria-label="Back to Coaches" title="Back to Coaches" className="w-9 h-9 mb-1.5 rounded-xl bg-[#FFF4E8] text-[#F4510B] flex items-center justify-center hover:bg-[#F4510B] hover:text-white transition-colors cursor-pointer shrink-0">
          <ArrowLeft className="w-[18px] h-[18px]" />
        </button>
        <div className="flex items-center gap-1 overflow-x-auto overflow-y-hidden no-scrollbar">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-current={tab === id ? 'true' : undefined} onClick={() => setTab(id)}
              className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-bold whitespace-nowrap transition-colors cursor-pointer border-b-2 ${tab === id ? 'border-[#F4510B] text-[#F4510B]' : 'border-transparent text-[#172B50]/70 hover:text-[#172B50]'}`}>
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 ml-auto pb-1.5">
          {onToggleSuper && <button type="button" onClick={onToggleSuper} className={outline}>{isSuper ? 'Remove Super Coach' : 'Make Super Coach'}</button>}
          <button type="button" onClick={onToggleStatus} className={outline}>{coach.status === 'Active' ? 'Deactivate' : 'Activate'}</button>
          <button type="button" onClick={onEdit} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[13px] font-bold bg-[#F4510B] text-white hover:brightness-110 cursor-pointer">
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit Profile</span>
          </button>
        </div>
      </div>

      {register.error && <div className="px-4 py-3 rounded-xl border text-xs font-bold bg-rose-50 border-rose-200 text-rose-800">Could not load classes: {register.error.message}</div>}

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card icon={User} title="Coach Details">
            <div className="flex items-center gap-3 pb-4">
              {coach.photo
                ? <img src={coach.photo} alt={coach.name} className="w-12 h-12 rounded-2xl object-cover" />
                : <div className="w-12 h-12 rounded-2xl bg-[#FFF4E8] text-[#F4510B] font-black flex items-center justify-center">{coach.name.split(' ').map((n) => n[0]).slice(0, 2).join('')}</div>}
              <div>
                <p className="text-[11px] text-[#172B50]/60 font-semibold">Employee ID</p>
                <p className="text-[15px] font-extrabold text-[#F4510B]">{coach.id}</p>
              </div>
              <span className={`ml-auto px-2.5 py-0.5 rounded-full text-xs font-bold ${coach.status === 'Active' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{coach.status}</span>
            </div>
            <dl>
              <Row label="Phone">{coach.phone && <a href={`tel:${coach.phone}`} className="text-[#F4510B] hover:underline">{coach.phone}</a>}</Row>
              <Row label="WhatsApp">{coach.whatsapp || coach.phone}</Row>
              <Row label="Email">{coach.email && <a href={`mailto:${coach.email}`} className="text-[#F4510B] hover:underline">{coach.email}</a>}</Row>
              <Row label="Date of Birth">{coach.dob && numberDate(coach.dob)}</Row>
              <Row label="Gender">{coach.gender}</Row>
              <Row label="Address">{coach.address}</Row>
              {onLoginLink && (
                <Row label="Login">
                  <span className="block">{coach.userStatus === 'INVITED' ? 'Password not set yet' : 'Active'}</span>
                  <button type="button" onClick={onLoginLink} className="text-[#F4510B] hover:underline cursor-pointer">
                    {coach.userStatus === 'INVITED' ? 'Get invite link' : 'Get password reset link'}
                  </button>
                </Row>
              )}
            </dl>
          </Card>

          <Card icon={Briefcase} title="Work">
            <dl>
              <Row label="Role">{isSuper ? 'Super Coach' : 'Coach'}</Row>
              <Row label="Program">{coach.specialization}</Row>
              <Row label="Experience">{coach.experience}</Row>
              {coach.certification && <Row label="Certifications">{coach.certification}</Row>}
              {coach.sportsQualifications && <Row label="Qualifications">{coach.sportsQualifications}</Row>}
              {coach.skills && <Row label="Skills">{coach.skills}</Row>}
            </dl>
          </Card>

          <Card icon={Award} title="Classes">
            <dl>
              <Row label="Next Class">{loading || (next ? `${numberDate(next.session.sessionDate)}, ${time(next.session.startAt)}` : 'None in the next 30 days')}</Row>
              <Row label="Batches">{loading || (batches.length ? batches.map((b) => <span key={b} className="block">{b}</span>) : 'None')}</Row>
              <Row label="Attended this month">{loading || <span className="text-emerald-700">{attended}</span>}</Row>
              <Row label="Missed this month">{loading || <span className="text-rose-700">{month.length - attended}</span>}</Row>
            </dl>
          </Card>
        </div>
      )}

      {tab === 'classes' && (
        <Card icon={CalendarDays} title="Upcoming Classes (next 30 days)">
          <Table head={['Date', 'Time', 'Batch', 'Centre']} empty={loading || 'No class assigned in the next 30 days.'}
            rows={upcoming.map((r) => ({ key: r.session.id, cells: [numberDate(r.session.sessionDate), `${time(r.session.startAt)} – ${time(r.session.endAt)}`, r.session.batch.name, r.session.center.name] }))} />
        </Card>
      )}

      {tab === 'attendance' && (
        <Card icon={CalendarCheck} title="Attendance (last 30 days)">
          <Table head={['Date', 'Batch', 'Class Centre', 'Check-in', 'Check-out', 'Check-in Location', 'Status']} empty={loading || 'No class in the last 30 days.'}
            rows={past.map((r) => ({ key: r.session.id, cells: [numberDate(r.session.sessionDate), r.session.batch.name, r.session.center.name, time(r.checkInAt), time(r.checkOutAt), r.checkInPlace ? <span key="a" title={r.checkInPlace}>{shortArea(r.checkInPlace)}</span> : 'None', <Badge key="s" status={r.status} />] }))} />
        </Card>
      )}

      {tab === 'bank' && (
        <div className="max-w-xl">
          <Card icon={CreditCard} title="Bank Account for Payouts">
            <dl>
              <Row label="Account Holder">{bank.accountHolderName}</Row>
              <Row label="Bank">{bank.bankName}</Row>
              <Row label="Account Number">{bank.accountNumber}</Row>
              <Row label="IFSC">{bank.ifscCode}</Row>
              <Row label="Branch">{bank.branchName}</Row>
            </dl>
            <button type="button" onClick={onToggleBank} className={`${outline} mt-4 inline-flex items-center gap-1.5`}>
              {bankShown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{bankShown ? 'Mask Details' : 'View Full Details'}</span>
            </button>
          </Card>
        </div>
      )}

      {tab === 'history' && (
        <Card icon={History} title="History">
          <Table head={['When', 'What', 'Details', 'By']} empty="No changes recorded yet."
            rows={(coach.auditLog || []).map((log, i) => ({ key: `${log.timestamp}-${i}`, cells: [new Date(log.timestamp).toLocaleString('en-IN'), log.action, log.details, log.performedBy] }))} />
        </Card>
      )}
    </div>
  );
}
