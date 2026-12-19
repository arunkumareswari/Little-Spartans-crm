import PageHeader from '../../components/common/PageHeader';
import React, { useMemo } from 'react';
import {
  Award,
  Calendar,
  CheckCircle2,
  Edit3,
  FileText,
  GraduationCap,
  Mail,
  MapPin,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';

const pad = (n) => String(n).padStart(2, '0');
/** Monday and Sunday of the week of `iso`. */
function weekOf(iso) {
  const d = new Date(`${iso}T00:00:00`);
  const monday = new Date(d);
  monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const ymd = (x) => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  return { from: ymd(monday), to: ymd(sunday) };
}

export default function CoachMyProfile({
  coachProfile,
  myClasses = [],
  myStudents = [],
  mySchedules = [],
  onNavigateView,
}) {
  const { currentUser } = useCrm();
  const today = todayLocalIso();
  // Classes this week and today, from the coach's own assignments.
  const thisWeekCount = useMemo(() => {
    const { from, to } = weekOf(today);
    return mySchedules.filter((s) => s.date >= from && s.date <= to && s.statusCode !== 'CANCELLED').length;
  }, [mySchedules, today]);
  const todaySchedules = useMemo(() => mySchedules.filter((s) => s.date === today && s.statusCode !== 'CANCELLED'), [mySchedules, today]);
  // Only what the record shows: the rating and the years of experience.
  const achievements = [
    coachProfile?.rating && coachProfile.rating !== '—' ? `Rating ${coachProfile.rating}/5` : null,
    coachProfile?.experienceYears ? `${coachProfile.experienceYears}+ Years` : null,
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      <PageHeader />

      {/* 1. Profile Header */}
      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#FFF4E8] border-2 border-[#F4510B]/30 flex items-center justify-center text-2xl font-black text-[#F4510B] shrink-0 overflow-hidden">
            {coachProfile?.avatar ? (
              <img src={coachProfile.avatar} alt={coachProfile.name} className="w-full h-full object-cover" />
            ) : (
              (coachProfile?.name || 'C').charAt(0).toUpperCase()
            )}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-[#172B50] tracking-tight">
                {coachProfile?.name || 'Coach'}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-[#FFF4E8] text-[#F4510B] text-[11px] font-extrabold">
                {(coachProfile?.roles || []).includes('SUPER_COACH') ? 'Super Coach' : 'Coach'}
              </span>
              {coachProfile?.specialization && (
                <span className="text-xs font-bold text-[#172B50]/70">
                  • {coachProfile.specialization}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#172B50]/75">
              {coachProfile?.email && (
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#F4510B]" />
                  {coachProfile.email}
                </span>
              )}
              {coachProfile?.phone && (
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#F4510B]" />
                  {coachProfile.phone}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#F4510B]" />
                {coachProfile?.center || '—'} Training Centre
              </span>
            </div>
          </div>
        </div>

        {/* 4 Compact KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
          <div className="bg-[#FFF4E8]/70 border border-[#F4510B]/15 text-center min-w-[84px] rounded-2xl p-4 h-[98px] overflow-hidden">
            <p className="text-2xl font-black text-[#172B50] leading-none">{myClasses.length}</p>
            <p className="text-[10px] font-bold text-[#172B50]/65 mt-1">Batches</p>
          </div>
          <div className="bg-emerald-50/80 border border-emerald-200 text-center min-w-[84px] rounded-2xl p-4 h-[98px] overflow-hidden">
            <p className="text-2xl font-black text-emerald-900 leading-none">{myStudents.length}</p>
            <p className="text-[10px] font-bold text-emerald-700 mt-1">Athletes</p>
          </div>
          <div className="bg-purple-50/80 border border-purple-200 text-center min-w-[84px] rounded-2xl p-4 h-[98px] overflow-hidden">
            <p className="text-2xl font-black text-purple-900 leading-none">{thisWeekCount}</p>
            <p className="text-[10px] font-bold text-purple-700 mt-1">Classes / Week</p>
          </div>
          <div className="bg-sky-50/80 border border-sky-200 text-center min-w-[84px] rounded-2xl p-4 h-[98px] overflow-hidden">
            <p className="text-2xl font-black text-sky-900 leading-none">{coachProfile?.rating || '—'}/5</p>
            <p className="text-[10px] font-bold text-sky-700 mt-1">Faculty Rating</p>
          </div>
        </div>
      </div>

      {/* 2. Row 1: 4 Equal-Height Profile Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        {/* Card 1: About Me */}
        <div className="h-full bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-sm font-black text-[#172B50] flex items-center gap-1.5">
                <User className="w-4 h-4 text-[#F4510B]" />
                <span>About Me</span>
              </h3>
            </div>
            <p className="text-xs text-[#172B50]/75 leading-relaxed">{coachProfile?.skills || '—'}</p>
          </div>
        </div>

        {/* Card 2: Professional Details */}
        <div className="h-full bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs flex flex-col justify-between text-xs">
          <div>
            <h3 className="text-sm font-black text-[#172B50] flex items-center gap-1.5 mb-2.5">
              <GraduationCap className="w-4 h-4 text-[#F4510B]" />
              <span>Professional Details</span>
            </h3>
            <div className="space-y-2">
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">Qualification</span><strong className="text-right">{coachProfile?.sportsQualifications || '—'}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">Certification</span><strong className="text-right">{coachProfile?.certification || '—'}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">Specialization</span><strong className="text-right">{coachProfile?.specialization || '—'}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">Experience</span><strong className="text-right">{coachProfile?.experienceYears != null ? coachProfile.experience : '—'}</strong></div>
            </div>
          </div>
        </div>

        {/* Card 3: Training & Assignment */}
        <div className="h-full bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs flex flex-col justify-between text-xs">
          <div>
            <h3 className="text-sm font-black text-[#172B50] flex items-center gap-1.5 mb-2.5">
              <Calendar className="w-4 h-4 text-[#F4510B]" />
              <span>Training &amp; Assignment</span>
            </h3>
            <div className="space-y-2">
              <div className="flex justify-between items-center py-1 border-b border-[#172B500C]">
                <span className="text-[#172B50]/65">Assigned Batches</span>
                <span className="px-2 py-0.5 rounded-full bg-[#FFF4E8] text-[#F4510B] font-extrabold">{myClasses.length}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-[#172B500C]">
                <span className="text-[#172B50]/65">Assigned Classes</span>
                <span className="px-2 py-0.5 rounded-full bg-[#FFF4E8] text-[#F4510B] font-extrabold">{thisWeekCount}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-[#172B500C]">
                <span className="text-[#172B50]/65">Training Centre</span>
                <strong className="text-[#172B50]">{coachProfile?.center || '—'}</strong>
              </div>
              <div className="flex justify-between items-center py-1">
                <span className="text-[#172B50]/65">Reports To</span>
                <strong className="text-[#172B50]">Super Coach</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Card 4: Today's Schedule */}
        <div className="h-full bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs flex flex-col justify-between text-xs">
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-sm font-black text-[#172B50]">Today&apos;s Schedule</h3>
              <button
                type="button"
                onClick={() => onNavigateView && onNavigateView('classes')}
                className="text-[11px] font-bold text-[#F4510B] hover:underline cursor-pointer"
              >
                View Schedule →
              </button>
            </div>
            {todaySchedules.length === 0 ? (
              <p className="text-xs text-[#172B50]/55 py-4">No sessions scheduled today.</p>
            ) : (
              <div className="space-y-2">
                {todaySchedules.slice(0, 3).map((s) => (
                  <div key={s.id} className="p-2 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/15 flex justify-between gap-2">
                    <span className="font-bold text-[#172B50] truncate">{s.batch || s.className}</span>
                    <span className="text-[#F4510B] font-bold shrink-0">{s.startTime}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. Row 2: 4 Equal-Height Profile Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        {/* Card 5: Personal Information */}
        <div className="h-full bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs flex flex-col justify-between text-xs">
          <div>
            <h3 className="text-sm font-black text-[#172B50] mb-2.5">Personal Information</h3>
            <div className="space-y-1.5">
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">DOB</span><strong>{coachProfile?.dob || '—'}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">Gender</span><strong>{coachProfile?.gender || '—'}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">Mobile</span><strong>{coachProfile?.phone || '—'}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">Email</span><strong className="truncate">{coachProfile?.email || '—'}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">Address</span><strong className="truncate">{coachProfile?.address || '—'}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">Emergency</span><strong>—</strong></div>
            </div>
          </div>
        </div>

        {/* Card 6: Achievements & Badges */}
        <div className="h-full bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs flex flex-col justify-between text-xs">
          <div>
            <h3 className="text-sm font-black text-[#172B50] flex items-center gap-1.5 mb-2.5">
              <Award className="w-4 h-4 text-[#F4510B]" />
              <span>Achievements &amp; Badges</span>
            </h3>
            {achievements.length === 0 ? (
              <p className="text-xs text-[#172B50]/60 py-4 text-center">No achievements recorded yet.</p>
            ) : (
              <div className="grid grid-cols-2 gap-2 text-[11px] font-bold text-center">
                {achievements.map((a, i) => (
                  <div key={a} className={`p-2.5 rounded-xl ${['bg-[#FFF4E8] text-[#172B50]', 'bg-sky-50 text-sky-700'][i % 2]}`}>{a}</div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Card 7: Documents & Certificates */}
        <div className="h-full bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs flex flex-col justify-between text-xs">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h3 className="text-sm font-black text-[#172B50] flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-[#F4510B]" />
                <span>Documents</span>
              </h3>
            </div>
            <p className="text-xs text-[#172B50]/60 py-4 text-center">No documents uploaded yet.</p>
          </div>
        </div>

        {/* Card 8: Account & Security */}
        <div className="h-full bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs flex flex-col justify-between text-xs">
          <div>
            <h3 className="text-sm font-black text-[#172B50] flex items-center gap-1.5 mb-2.5">
              <ShieldCheck className="w-4 h-4 text-[#F4510B]" />
              <span>Account &amp; Security</span>
            </h3>
            <div className="space-y-2">
              <div className="p-2.5 rounded-xl bg-[#FFF9F2] flex items-center justify-between">
                <span className="font-bold text-[#172B50]">Two-Factor Auth</span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                    currentUser?.mfaEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-[#172B50]'
                  }`}
                >
                  {currentUser?.mfaEnabled ? 'Enabled' : 'Disabled'}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#FFF9F2] flex items-center justify-between">
                <span className="font-bold text-[#172B50]">Account Status</span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-extrabold">{coachProfile?.status || '—'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
