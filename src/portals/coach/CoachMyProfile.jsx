import React, { useMemo, useState } from 'react';
import {
  Award,
  Calendar,
  Camera,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  GraduationCap,
  Key,
  Layers,
  Lock,
  Mail,
  MapPin,
  Phone,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';

const PROFILE_TABS = [
  { id: 'overview', label: 'Overview', icon: Layers },
  { id: 'personal', label: 'Personal Info', icon: User },
  { id: 'professional', label: 'Professional', icon: GraduationCap },
  { id: 'training', label: 'Training & Assignment', icon: Calendar },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'security', label: 'Account & Security', icon: ShieldCheck },
];

export default function CoachMyProfile({
  coachProfile,
  myClasses = [],
  myStudents = [],
  mySchedules = [],
  onNavigateView,
}) {
  const { addToast } = useCrm();
  const [activeTab, setActiveTab] = useState('overview');
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bio, setBio] = useState(
    coachProfile?.bio ||
      'Passionate athletics coach focused on foundational movement, fitness development, and overall athletic growth for children.'
  );
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(Boolean(coachProfile?.twoFactorEnabled));
  const [docs, setDocs] = useState(() => coachProfile?.documents || []);

  const profileSections = [
    { label: 'Personal Information', done: Boolean(coachProfile?.name && coachProfile?.email) },
    { label: 'Professional Details', done: Boolean(coachProfile?.specialization || coachProfile?.qualification) },
    { label: 'Training Assignment', done: myClasses.length > 0 || Boolean(coachProfile?.center) },
    { label: 'Documents', done: docs.length > 0 },
    { label: 'Account Setup', done: true },
  ];
  const completionPct = Math.round(
    (profileSections.filter((s) => s.done).length / profileSections.length) * 100
  );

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

      {/* 2. Profile Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {PROFILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#F4510B] text-white shadow-xs'
                    : 'bg-white text-[#172B50] border border-[#172B5014] hover:bg-[#FFF4E8]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setIsEditingBio(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#F4510B]/30 bg-white text-[#F4510B] text-xs font-bold hover:bg-[#FFF4E8] cursor-pointer"
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>Edit Profile</span>
        </button>
      </div>

      {/* 3. OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Profile Completion */}
          <div className="lg:col-span-3 bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs space-y-3">
            <h3 className="text-sm font-black text-[#172B50]">Profile Completion</h3>
            <p className="text-xl font-black text-emerald-600">{completionPct}%</p>
            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${completionPct}%` }} />
            </div>
            <div className="space-y-1.5 pt-1 text-xs">
              {profileSections.map((sec) => (
                <div key={sec.label} className="flex items-center gap-2 text-[#172B50]/80">
                  <CheckCircle2 className={`w-3.5 h-3.5 ${sec.done ? 'text-emerald-600' : 'text-slate-300'}`} />
                  <span>{sec.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* About Me & Professional Details */}
          <div className="lg:col-span-3 space-y-4">
            <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-[#172B50]">About Me</h3>
                <button
                  type="button"
                  onClick={() => setIsEditingBio((v) => !v)}
                  className="text-[#F4510B] cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
              {isEditingBio ? (
                <div className="space-y-2">
                  <textarea
                    rows={3}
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

            <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs space-y-2 text-xs">
              <h3 className="text-sm font-black text-[#172B50]">Professional Details</h3>
              <div className="flex justify-between"><span className="text-[#172B50]/60">Qualification</span><strong>{coachProfile?.qualification || 'B.P.Ed'}</strong></div>
              <div className="flex justify-between"><span className="text-[#172B50]/60">Certification</span><strong>{coachProfile?.certification || 'NIS Certified'}</strong></div>
              <div className="flex justify-between"><span className="text-[#172B50]/60">Specialization</span><strong>{coachProfile?.specialization || 'Athletics'}</strong></div>
              <div className="flex justify-between"><span className="text-[#172B50]/60">Experience</span><strong>{coachProfile?.experience || '5+ Years'}</strong></div>
            </div>
          </div>

          {/* Training & Assignment */}
          <div className="lg:col-span-3 bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs space-y-2.5 text-xs">
            <h3 className="text-sm font-black text-[#172B50]">Training &amp; Assignment</h3>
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

          {/* Today's Schedule & Achievements */}
          <div className="lg:col-span-3 space-y-4">
            <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs space-y-2.5">
              <div className="flex items-center justify-between">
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
                <p className="text-xs text-[#172B50]/55 py-2">No sessions scheduled today.</p>
              ) : (
                mySchedules.slice(0, 3).map((s) => (
                  <div key={s.id} className="p-2 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/15 text-xs flex justify-between">
                    <span className="font-bold text-[#172B50] truncate">{s.batch || s.className}</span>
                    <span className="text-[#F4510B] font-bold shrink-0">{s.startTime}</span>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white rounded-2xl border border-[#172B5014] p-4 shadow-xs space-y-2.5">
              <h3 className="text-sm font-black text-[#172B50]">Achievements &amp; Badges</h3>
              <div className="grid grid-cols-2 gap-2 text-[11px] font-bold text-center">
                <div className="p-2 rounded-xl bg-[#FFF4E8] text-[#172B50]">Star Coach</div>
                <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700">High Rating</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. PERSONAL INFO TAB */}
      {activeTab === 'personal' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {[
            ['Date of Birth', coachProfile?.dob || '—'],
            ['Gender', coachProfile?.gender || '—'],
            ['Mobile Number', coachProfile?.phone || '—'],
            ['Email Address', coachProfile?.email || '—'],
            ['Address', coachProfile?.address || '—'],
            ['Emergency Contact', coachProfile?.emergencyContact || '—'],
          ].map(([label, val]) => (
            <div key={label} className="p-3 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/10">
              <span className="text-[10.5px] font-bold text-[#172B50]/60 block">{label}</span>
              <strong className="text-xs font-bold text-[#172B50] mt-0.5 block">{val}</strong>
            </div>
          ))}
        </div>
      )}

      {/* 5. PROFESSIONAL TAB */}
      {activeTab === 'professional' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-xs grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-3.5 rounded-xl bg-[#FFF9F2]"><strong>Qualification:</strong> {coachProfile?.qualification || 'B.P.Ed'}</div>
          <div className="p-3.5 rounded-xl bg-[#FFF9F2]"><strong>Certification:</strong> {coachProfile?.certification || 'NIS Certified'}</div>
          <div className="p-3.5 rounded-xl bg-[#FFF9F2]"><strong>Specialization:</strong> {coachProfile?.specialization || 'Athletics'}</div>
          <div className="p-3.5 rounded-xl bg-[#FFF9F2]"><strong>Experience:</strong> {coachProfile?.experience || '5+ Years'}</div>
        </div>
      )}

      {/* 6. TRAINING & ASSIGNMENT TAB */}
      {activeTab === 'training' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-xs space-y-3 text-xs">
          <p className="text-[#172B50]/65 font-semibold">Admin-managed training assignments (Read-Only)</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-[#FFF9F2]"><strong>Training Centre:</strong> {coachProfile?.center || 'KK NAGAR'}</div>
            <div className="p-3 rounded-xl bg-[#FFF9F2]"><strong>Assigned Batches:</strong> {myClasses.length}</div>
            <div className="p-3 rounded-xl bg-[#FFF9F2]"><strong>Reports To:</strong> Super Coach</div>
          </div>
        </div>
      )}

      {/* 7. DOCUMENTS TAB */}
      {activeTab === 'documents' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-[#172B50]">Documents &amp; Certificates</h3>
            <label className="px-3.5 py-1.5 rounded-xl bg-[#F4510B] text-white text-xs font-bold cursor-pointer hover:bg-[#d94406] inline-flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5" />
              <span>Upload Document</span>
              <input type="file" className="hidden" onChange={handleUploadDoc} />
            </label>
          </div>
          {docs.length === 0 ? (
            <p className="text-xs text-[#172B50]/60 py-6 text-center">No documents uploaded yet.</p>
          ) : (
            <div className="space-y-2">
              {docs.map((d) => (
                <div key={d.id} className="p-3 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/15 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-bold text-[#172B50]">{d.name}</p>
                    <p className="text-[11px] text-[#172B50]/60">{d.size} • Uploaded {d.uploadedAt}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDocs((prev) => prev.filter((x) => x.id !== d.id))}
                    className="text-rose-600 hover:text-rose-700 cursor-pointer"
                    title="Delete Document"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 8. ACCOUNT & SECURITY TAB */}
      {activeTab === 'security' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] p-5 shadow-xs space-y-3 text-xs">
          <div className="p-3 rounded-xl bg-[#FFF9F2] flex items-center justify-between">
            <span className="font-bold text-[#172B50]">Two-Factor Authentication</span>
            <button
              type="button"
              onClick={() => {
                setTwoFactorEnabled((v) => !v);
                addToast('Two-Factor Authentication preference updated.', 'success');
              }}
              className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                twoFactorEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-[#172B50]'
              }`}
            >
              {twoFactorEnabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>
          <div className="p-3 rounded-xl bg-[#FFF9F2] flex items-center justify-between">
            <span className="font-bold text-[#172B50]">Account Status</span>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-extrabold">Active</span>
          </div>
        </div>
      )}
    </div>
  );
}
