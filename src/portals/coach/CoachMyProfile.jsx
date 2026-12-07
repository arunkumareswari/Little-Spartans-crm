import React, { useState } from 'react';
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

export default function CoachMyProfile({
  coachProfile,
  myClasses = [],
  myStudents = [],
  mySchedules = [],
  onNavigateView,
}) {
  const { addToast } = useCrm();
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bio, setBio] = useState(
    coachProfile?.bio ||
      'Passionate athletics coach focused on foundational movement, fitness development, and overall athletic growth for children.'
  );
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(Boolean(coachProfile?.twoFactorEnabled));
  const [docs, setDocs] = useState(() => coachProfile?.documents || []);

  const handleUploadDoc = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const newDoc = {
      id: `DOC-${Date.now()}`,
      name: file.name,
      type: file.type || 'Document',
      size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
      uploadedAt: new Date().toLocaleDateString(),
    };
    setDocs((prev) => [newDoc, ...prev]);
    addToast(`${file.name} uploaded.`, 'success');
  };

  return (
    <div className="space-y-4">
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
                {coachProfile?.designation || coachProfile?.role || 'Head Coach'}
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
                {coachProfile?.center || 'KK NAGAR'} Training Centre
              </span>
            </div>
          </div>
        </div>

        {/* 4 Compact KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
          <div className="p-3 rounded-xl bg-[#FFF4E8]/70 border border-[#F4510B]/15 text-center min-w-[84px]">
            <p className="text-lg font-black text-[#172B50] leading-none">{myClasses.length}</p>
            <p className="text-[10px] font-bold text-[#172B50]/65 mt-1">Batches</p>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 text-center min-w-[84px]">
            <p className="text-lg font-black text-emerald-900 leading-none">{myStudents.length}</p>
            <p className="text-[10px] font-bold text-emerald-700 mt-1">Athletes</p>
          </div>
          <div className="p-3 rounded-xl bg-purple-50/80 border border-purple-200 text-center min-w-[84px]">
            <p className="text-lg font-black text-purple-900 leading-none">{mySchedules.length}</p>
            <p className="text-[10px] font-bold text-purple-700 mt-1">Classes / Week</p>
          </div>
          <div className="p-3 rounded-xl bg-sky-50/80 border border-sky-200 text-center min-w-[84px]">
            <p className="text-lg font-black text-sky-900 leading-none">{coachProfile?.rating || '4.9'}/5</p>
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
              <button
                type="button"
                onClick={() => setIsEditingBio((v) => !v)}
                className="text-[#F4510B] cursor-pointer"
                title="Edit Bio"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            </div>
            {isEditingBio ? (
              <div className="space-y-2">
                <textarea
                  rows={4}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full p-2 rounded-xl border border-[#172B5020] text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingBio(false);
                    addToast('Bio updated.', 'success');
                  }}
                  className="px-3 py-1 rounded-lg bg-[#F4510B] text-white text-xs font-bold cursor-pointer"
                >
                  Save
                </button>
              </div>
            ) : (
              <p className="text-xs text-[#172B50]/75 leading-relaxed">{bio}</p>
            )}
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
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">Qualification</span><strong className="text-right">{coachProfile?.qualification || 'B.P.Ed'}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">Certification</span><strong className="text-right">{coachProfile?.certification || 'NIS Certified'}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">Specialization</span><strong className="text-right">{coachProfile?.specialization || 'Athletics'}</strong></div>
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">Experience</span><strong className="text-right">{coachProfile?.experience || '5+ Years'}</strong></div>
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
                <span className="px-2 py-0.5 rounded-full bg-[#FFF4E8] text-[#F4510B] font-extrabold">{mySchedules.length}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-[#172B500C]">
                <span className="text-[#172B50]/65">Training Centre</span>
                <strong className="text-[#172B50]">{coachProfile?.center || 'KK NAGAR'}</strong>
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
            {mySchedules.length === 0 ? (
              <p className="text-xs text-[#172B50]/55 py-4">No sessions scheduled today.</p>
            ) : (
              <div className="space-y-2">
                {mySchedules.slice(0, 3).map((s) => (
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
              <div className="flex justify-between gap-2"><span className="text-[#172B50]/60">Emergency</span><strong>{coachProfile?.emergencyContact || '—'}</strong></div>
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
            <div className="grid grid-cols-2 gap-2 text-[11px] font-bold text-center">
              <div className="p-2.5 rounded-xl bg-[#FFF4E8] text-[#172B50]">Star Coach</div>
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700">High Rating</div>
              <div className="p-2.5 rounded-xl bg-sky-50 text-sky-700">5+ Years</div>
              <div className="p-2.5 rounded-xl bg-purple-50 text-purple-700">Consistency</div>
            </div>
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
              <label className="px-2.5 py-1 rounded-lg bg-[#F4510B] text-white text-[11px] font-bold cursor-pointer hover:bg-[#d94406] inline-flex items-center gap-1">
                <Plus className="w-3 h-3" />
                <span>Upload</span>
                <input type="file" className="hidden" onChange={handleUploadDoc} />
              </label>
            </div>
            {docs.length === 0 ? (
              <p className="text-xs text-[#172B50]/60 py-4 text-center">No documents uploaded yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {docs.map((d) => (
                  <div key={d.id} className="p-2 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/15 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-[#172B50] truncate">{d.name}</p>
                      <p className="text-[10px] text-[#172B50]/60">{d.size}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDocs((prev) => prev.filter((x) => x.id !== d.id))}
                      className="text-rose-600 hover:text-rose-700 cursor-pointer shrink-0"
                      title="Delete Document"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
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
                <button
                  type="button"
                  onClick={() => {
                    setTwoFactorEnabled((v) => !v);
                    addToast('Two-Factor Authentication preference updated.', 'success');
                  }}
                  className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold cursor-pointer ${
                    twoFactorEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-[#172B50]'
                  }`}
                >
                  {twoFactorEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
              <div className="p-2.5 rounded-xl bg-[#FFF9F2] flex items-center justify-between">
                <span className="font-bold text-[#172B50]">Account Status</span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-extrabold">Active</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
