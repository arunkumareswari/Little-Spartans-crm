import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  GraduationCap,
  MapPin,
  Plus,
  ShieldCheck,
  UserCheck,
  AlertCircle,
} from 'lucide-react';
import Modal from '../../components/common/Modal';
import { useCrm } from '../../context/CrmContext';

export default function ParentOnboardingModals({
  parentProfile,
  myChildren = [],
  onSelectChild,
}) {
  const {
    data,
    addToast,
    setShowMotivationalModal,
    hasAcceptedLatestTerms,
    recordTermsAcceptance,
  } = useCrm();
  const parentKey = parentProfile?.id || parentProfile?.email || 'default_parent';
  const storageKey = `ls_parent_onboarding_${parentKey}`;

  const [onboardingState, setOnboardingState] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [termsChecked, setTermsChecked] = useState(false);
  const [kidIdInput, setKidIdInput] = useState('');
  const [verifiedStudent, setVerifiedStudent] = useState(null);
  const [linkError, setLinkError] = useState('');
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [showSelectChildModal, setShowSelectChildModal] = useState(false);

  const needsTerms = hasAcceptedLatestTerms
    ? !hasAcceptedLatestTerms({
        userId: parentProfile?.id,
        userEmail: parentProfile?.email,
        userRole: 'parent',
      })
    : false;
  const todayYmd = new Date().toISOString().split('T')[0];

  const saveOnboarding = (patch) => {
    setOnboardingState((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  // Trigger existing Daily Motivation once per day after Terms are accepted
  useEffect(() => {
    if (!needsTerms && !showLinkModal && !showSelectChildModal) {
      if (onboardingState.lastMotivationDate !== todayYmd) {
        saveOnboarding({ lastMotivationDate: todayYmd });
        if (setShowMotivationalModal) {
          setShowMotivationalModal(true);
        }
      }
    }
  }, [needsTerms, showLinkModal, showSelectChildModal, onboardingState.lastMotivationDate, todayYmd]);

  const handleAcceptTerms = async () => {
    if (!termsChecked) return;
    if (recordTermsAcceptance) {
      await recordTermsAcceptance({
        userId: parentProfile?.id,
        userEmail: parentProfile?.email,
        userName: parentProfile?.name,
        userRole: 'parent',
      });
    }
    addToast('Terms & Conditions accepted.', 'success');
    if (myChildren.length === 0) {
      setShowLinkModal(true);
    } else if (myChildren.length > 1 && !onboardingState.childSelectedOnce) {
      setShowSelectChildModal(true);
    }
  };

  const handleVerifyKidId = (e) => {
    e.preventDefault();
    setLinkError('');
    setVerifiedStudent(null);
    const q = kidIdInput.trim().toLowerCase();
    if (!q) {
      setLinkError('Please enter a valid Kid ID (e.g. LS-KKN-2026-007).');
      return;
    }

    const match = (data.students || []).find(
      (s) =>
        String(s.id || '').toLowerCase() === q ||
        String(s.unifiedJourneyId || '').toLowerCase() === q
    );

    if (!match) {
      setLinkError('Kid ID not found in Little Spartans records. Please contact Admin/Support for assistance.');
      return;
    }

    const parentEmail = String(parentProfile?.email || '').trim().toLowerCase();
    const studentParentEmail = String(match.parentEmail || '').trim().toLowerCase();
    const isEmailMatch =
      !parentEmail ||
      !studentParentEmail ||
      parentEmail === studentParentEmail ||
      match.parentId === parentProfile?.id;

    if (!isEmailMatch) {
      setLinkError(
        'This Kid ID is registered to a different parent email. Please contact Admin/Support for authorized linking.'
      );
      return;
    }

    const alreadyLinked = myChildren.some((c) => c.id === match.id);
    if (alreadyLinked) {
      setLinkError(`${match.name} is already linked to your account.`);
      return;
    }

    setVerifiedStudent(match);
  };

  const handleConfirmLink = () => {
    if (!verifiedStudent) return;
    const prevLinked = Array.isArray(onboardingState.linkedKidIds) ? onboardingState.linkedKidIds : [];
    if (!prevLinked.includes(verifiedStudent.id)) {
      saveOnboarding({ linkedKidIds: [...prevLinked, verifiedStudent.id] });
    }
    addToast(`${verifiedStudent.name} linked to your account!`, 'success');
    setVerifiedStudent(null);
    setKidIdInput('');
  };

  return (
    <>
      {/* 1. First-Time Terms & Conditions Modal */}
      {needsTerms && (
        <Modal
          isOpen={true}
          onClose={() => {}}
          title={data.termsDocument?.title || 'Little Spartans Terms & Conditions'}
          subtitle={`Version ${data.termsDocument?.version || '1.0'} • Required before accessing Parent Portal`}
          maxWidth="max-w-lg"
        >
          <div className="space-y-4 text-xs text-[#172B50]">
            <div className="max-h-56 overflow-y-auto p-3.5 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/15 space-y-2 leading-relaxed whitespace-pre-line">
              {data.termsDocument?.content || 'Welcome to Little Spartans ZenConnect Parent Portal.'}
            </div>
            <label className="flex items-center gap-2 cursor-pointer font-bold">
              <input
                type="checkbox"
                checked={termsChecked}
                onChange={(e) => setTermsChecked(e.target.checked)}
                className="w-4 h-4 accent-[#F4510B]"
              />
              <span>I have read and agree to the Little Spartans Terms &amp; Conditions</span>
            </label>
            <div className="flex justify-end pt-2 border-t border-[#172B5012]">
              <button
                type="button"
                disabled={!termsChecked}
                onClick={handleAcceptTerms}
                className={`px-4 py-2 rounded-xl text-xs font-extrabold ${
                  termsChecked
                    ? 'bg-[#F4510B] text-white hover:bg-[#d94406] cursor-pointer'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                I Agree &amp; Continue
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* 2. Link Your Child to Your Account Modal */}
      {!needsTerms && showLinkModal && (
        <Modal
          isOpen={true}
          onClose={() => setShowLinkModal(false)}
          title="Link Your Child to Your Account"
          subtitle="Enter your child's unique Kid ID (e.g. LS-KKN-2026-007)"
          maxWidth="max-w-lg"
        >
          <div className="space-y-4 text-xs text-[#172B50]">
            <form onSubmit={handleVerifyKidId} className="flex gap-2">
              <input
                type="text"
                value={kidIdInput}
                onChange={(e) => setKidIdInput(e.target.value)}
                placeholder="Enter Kid ID (e.g. LS-KKN-2026-007)"
                className="flex-1 px-3 py-2 rounded-xl border border-[#172B5020] font-mono text-xs outline-none focus:border-[#F4510B]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#172B50] text-white font-bold hover:bg-[#F4510B] transition-colors cursor-pointer"
              >
                Verify Kid ID
              </button>
            </form>

            {linkError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{linkError}</span>
              </div>
            )}

            {verifiedStudent && (
              <div className="p-3.5 rounded-xl bg-[#FFF9F2] border border-[#F4510B]/20 space-y-2">
                <div className="flex items-center justify-between">
                  <strong className="text-sm font-black text-[#172B50]">{verifiedStudent.name}</strong>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10.5px]">
                    {verifiedStudent.status || 'Active'}
                  </span>
                </div>
                <p>Kid ID: <strong className="font-mono text-[#F4510B]">{verifiedStudent.id}</strong></p>
                <p>Program: <strong>{verifiedStudent.program || '—'}</strong> • Location: <strong>{verifiedStudent.center || '—'}</strong></p>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setVerifiedStudent(null)}
                    className="px-3 py-1.5 rounded-xl border border-[#172B5020] font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmLink}
                    className="px-4 py-1.5 rounded-xl bg-[#F4510B] text-white font-extrabold hover:bg-[#d94406] cursor-pointer"
                  >
                    Confirm &amp; Link Child
                  </button>
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* 3. Select Your Child Modal */}
      {!needsTerms && !showLinkModal && showSelectChildModal && myChildren.length > 0 && (
        <Modal
          isOpen={true}
          onClose={() => {
            saveOnboarding({ childSelectedOnce: true });
            setShowSelectChildModal(false);
          }}
          title="Select Your Child"
          subtitle="Choose which child's dashboard you want to view"
          maxWidth="max-w-lg"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {myChildren.map((child) => (
              <button
                key={child.id}
                type="button"
                onClick={() => {
                  onSelectChild(child.id);
                  saveOnboarding({ childSelectedOnce: true });
                  setShowSelectChildModal(false);
                }}
                className="text-left p-3.5 rounded-2xl bg-[#FFF9F2] border border-[#F4510B]/20 hover:border-[#F4510B] hover:bg-[#FFF4E8] transition-all cursor-pointer space-y-1"
              >
                <strong className="text-sm font-black text-[#172B50] block">{child.name}</strong>
                <span className="text-[11px] font-mono text-[#F4510B] block">{child.id}</span>
                <span className="text-[11px] text-[#172B50]/70 block">{child.program} • {child.center}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
