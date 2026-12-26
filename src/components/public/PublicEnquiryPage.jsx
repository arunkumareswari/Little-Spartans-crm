// The page parents open from the link we send them (route /enquiry). No sign-in, no CRM state.
// The look follows the sign-in page: logo on the left, a card with the orange swooshes on the right.
import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2 } from 'lucide-react';
import SportsBallsCorner from '../auth/SportsBallsCorner';
import DemoSlotPicker from '../../features/enquiries/DemoSlotPicker';
import { clockLabel, DateInput, dateLabel } from '../common/DateTimeInputs';
import { fetchClassTimes, fetchPublicCenters, fetchPublicPrograms, submitEnquiry } from '../../services/publicEnquiry';
import AppSelect from '../common/AppSelect';

const EMPTY = {
  parentName: '',
  phone: '',
  email: '',
  childName: '',
  childDob: '',
  childGender: '',
  centerId: '',
  programId: '',
  demoDate: '',
  demoTime: '',
  message: '',
  website: '', // honeypot: people never see or fill this
};

const todayIso = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** Whole months between a date of birth and today (both YYYY-MM-DD). */
function ageInMonths(dob) {
  const [dy, dm, dd] = dob.split('-').map(Number);
  const [ty, tm, td] = todayIso().split('-').map(Number);
  return (ty - dy) * 12 + (tm - dm) - (td < dd ? 1 : 0);
}

const ageText = (months) => {
  if (months === null || months < 0) return '';
  const [years, rest] = [Math.floor(months / 12), months % 12];
  return [years > 0 && `${years} yr${years === 1 ? '' : 's'}`, rest > 0 && `${rest} month${rest === 1 ? '' : 's'}`].filter(Boolean).join(' ') || 'Under 1 month';
};

const inputClass =
  'w-full bg-white border border-[#CBD5E1] rounded-xl px-3.5 py-2.5 text-[13px] text-[#172B50] placeholder-[#8A99AD] outline-none focus:border-[#F4510B] focus:ring-1 focus:ring-[#F4510B]';
const labelClass = 'block text-[12px] font-bold text-[#172B50] mb-1';

export default function PublicEnquiryPage() {
  const [form, setForm] = useState(EMPTY);
  const [centers, setCenters] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    Promise.all([fetchPublicCenters(), fetchPublicPrograms()])
      .then(([c, p]) => {
        setCenters(c);
        setPrograms(p);
      })
      .catch(() => setError('We could not load the centres and programs. Please refresh the page.'));
  }, []);

  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  // Only the programs for the child's age and the chosen centre are offered (a program without centres runs at all of them).
  const childMonths = form.childDob ? ageInMonths(form.childDob) : null;
  const fittingPrograms = useMemo(
    () =>
      programs.filter(
        (p) =>
          (childMonths === null || (childMonths >= p.minAgeMonths && childMonths < p.maxAgeMonths)) &&
          (!form.centerId || p.centerIds.length === 0 || p.centerIds.includes(form.centerId))
      ),
    [programs, childMonths, form.centerId]
  );

  // The chosen program no longer fits the age or the centre: it is cleared, and the parent is told why.
  const [droppedProgram, setDroppedProgram] = useState('');
  useEffect(() => {
    if (form.programId && !fittingPrograms.some((p) => p.id === form.programId)) {
      setDroppedProgram(programs.find((p) => p.id === form.programId)?.name || 'The program');
      setForm((prev) => ({ ...prev, programId: '' }));
    }
  }, [fittingPrograms, form.programId, programs]);

  // The classes of that program at that centre: the demo is one of them. A new centre or program starts the choice again.
  const [classes, setClasses] = useState(null); // null: not known (nothing chosen yet, loading, or could not be read)
  useEffect(() => {
    setClasses(null);
    setForm((prev) => (prev.demoDate || prev.demoTime ? { ...prev, demoDate: '', demoTime: '' } : prev));
    if (!form.centerId || !form.programId) return undefined;
    let current = true;
    fetchClassTimes(form.centerId, form.programId).then((list) => current && setClasses(list)).catch(() => current && setClasses([]));
    return () => { current = false; };
  }, [form.centerId, form.programId]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.parentName.trim() || !form.phone.trim()) return setError('Please enter your name and mobile number.');
    if (!/^(\+?91)?[6-9]\d{9}$/.test(form.phone.replace(/[\s-]/g, ''))) return setError('Please enter a valid 10-digit mobile number.');
    if (form.childDob && (form.childDob >= todayIso() || childMonths >= 15 * 12)) return setError("Please check your kid's date of birth (under 15 years old).");

    if (form.demoDate && !form.demoTime) return setError('Please pick a time for the demo class.');
    if (form.demoDate && (!form.childName.trim() || !form.childDob)) return setError("To book the demo class, please enter your kid's name and date of birth.");

    const body = {
      parentName: form.parentName.trim(),
      phone: form.phone.trim(),
      consent: true, // sending the form is the agreement: the line under the button says so. WhatsApp updates and offers are not asked here.
      website: form.website,
      ...(form.email.trim() && { email: form.email.trim() }),
      ...(form.childName.trim() && { childName: form.childName.trim() }),
      ...(form.childDob && { childDob: form.childDob }),
      ...(form.childGender && { childGender: form.childGender }),
      ...(form.centerId && { centerId: form.centerId }),
      ...(form.programId && { programId: form.programId }),
      ...(form.demoDate && { demoDate: form.demoDate, demoTime: form.demoTime }),
      ...(form.message.trim() && { message: form.message.trim() }),
    };

    setSending(true);
    try {
      await submitEnquiry(body);
      setDone(true);
    } catch (err) {
      setError(err.status === 429 ? 'Too many tries. Please wait a minute and try again.' : err.message || 'Something went wrong. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="w-full min-h-screen bg-white text-[#172B50] font-sans flex items-center justify-center p-4 sm:p-6 lg:p-10 relative overflow-x-hidden">
      <div className="absolute bottom-0 left-0 pointer-events-none select-none z-10 p-2 sm:p-4 lg:p-6 animate-float-gentle">
        <SportsBallsCorner position="bottom-left" className="w-[230px] sm:w-[300px] md:w-[360px] lg:w-[420px] max-w-[85vw]" />
      </div>

      <div className="w-full max-w-[1060px] mx-auto flex flex-col lg:flex-row items-center justify-center gap-10 lg:gap-14 relative z-10 my-auto">
        <div className="w-full lg:w-1/2 flex justify-center items-center">
          <img
            src="/assets/little-spartans-logo-kids.png"
            alt="Little Spartans"
            className="w-full max-w-[340px] sm:max-w-[370px] lg:max-w-[385px] h-auto object-contain pointer-events-none"
          />
        </div>

        <div className="w-full lg:w-1/2 flex justify-center items-center">
          <div className="relative w-full max-w-[460px] bg-white rounded-[28px] sm:rounded-[32px] border border-[#172B5014] shadow-[0_20px_50px_rgba(23,43,80,0.08),0_4px_16px_rgba(23,43,80,0.03)] px-6 sm:px-8 pt-8 pb-7 overflow-hidden">
            <svg className="absolute top-0 left-0 w-24 h-24 pointer-events-none z-0" viewBox="0 0 100 100" fill="none">
              <path d="M 0 0 L 80 0 C 55 4, 25 20, 8 48 C 3 58, 1 70, 0 85 Z" fill="#F4510B" />
              <path d="M 0 85 C 3 65, 12 45, 28 30 C 45 15, 68 3, 95 0 L 98 0 C 70 5, 42 20, 24 38 C 8 56, 1 74, 0 92 Z" fill="#F4510B" opacity="0.85" />
            </svg>
            <svg className="absolute bottom-0 right-0 w-24 h-24 pointer-events-none z-0" viewBox="0 0 100 100" fill="none">
              <path d="M 100 100 L 20 100 C 45 96, 75 80, 92 52 C 97 42, 99 30, 100 15 Z" fill="#F4510B" />
              <path d="M 100 15 C 97 35, 88 55, 72 70 C 55 85, 32 97, 5 100 L 2 100 C 30 95, 58 80, 76 62 C 92 44, 99 26, 100 8 Z" fill="#F4510B" opacity="0.85" />
            </svg>

            <div className="relative z-10">
              <h1 className="text-[23px] sm:text-[25px] font-extrabold tracking-tight text-center">Book a free demo class</h1>
              <svg className="w-36 h-2 mx-auto mt-1" viewBox="0 0 144 8" fill="none">
                <path d="M 4 2 Q 72 8 140 2" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />
              </svg>

              {done ? (
                <div className="text-center py-8" role="status">
                  <CheckCircle2 className="w-12 h-12 text-[#10B981] mx-auto" />
                  <h2 className="text-lg font-extrabold mt-3">Thank you!</h2>
                  <p className="text-[13px] font-semibold opacity-80 mt-1.5 max-w-[300px] mx-auto">
                    {form.demoDate ? `Your demo class is requested for ${dateLabel(form.demoDate)}, ${clockLabel(form.demoTime)}. Our team will call you to confirm.` : 'We have your details. Our team will call you soon to fix a demo class for your kid.'}
                  </p>
                </div>
              ) : (
                <>
                  <p className="text-[12.5px] font-semibold text-center mt-2 opacity-80 leading-snug">
                    Tell us about your kid and pick a demo class. Our team will call you to confirm.
                  </p>

                  {error && (
                    <div role="alert" className="mt-3 p-2.5 bg-[#FFF4E8] border border-[#F4510B] text-[#F4510B] text-xs font-bold rounded-xl flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />
                      <span>{error}</span>
                    </div>
                  )}

                  <form onSubmit={submit} className="mt-4 space-y-3" noValidate>
                    <div>
                      <label className={labelClass} htmlFor="pe-parent">Your name *</label>
                      <input id="pe-parent" className={inputClass} value={form.parentName} onChange={set('parentName')} autoComplete="name" maxLength={80} />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass} htmlFor="pe-phone">Mobile number *</label>
                        <input id="pe-phone" className={inputClass} value={form.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" placeholder="98765 43210" />
                      </div>
                      <div>
                        <label className={labelClass} htmlFor="pe-email">Email</label>
                        <input id="pe-email" type="email" className={inputClass} value={form.email} onChange={set('email')} autoComplete="email" />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass} htmlFor="pe-child">Kid's name</label>
                        <input id="pe-child" className={inputClass} value={form.childName} onChange={set('childName')} maxLength={80} />
                      </div>
                      <div>
                        <label className={labelClass} htmlFor="pe-gender">Gender</label>
                        <AppSelect id="pe-gender" className={inputClass} value={form.childGender} onChange={set('childGender')}>
                          <option value="">Prefer not to say</option>
                          <option value="FEMALE">Girl</option>
                          <option value="MALE">Boy</option>
                          <option value="OTHER">Other</option>
                        </AppSelect>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass} htmlFor="pe-dob">Kid's date of birth</label>
                        <DateInput id="pe-dob" className={inputClass} value={form.childDob} onChange={set('childDob')} max={todayIso()} />
                      </div>
                      <div>
                        <label className={labelClass} htmlFor="pe-age">Age</label>
                        <input id="pe-age" readOnly className={`${inputClass} bg-slate-50`} value={ageText(childMonths)} placeholder="From date of birth" />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass} htmlFor="pe-center">Preferred centre</label>
                        <AppSelect id="pe-center" className={inputClass} value={form.centerId} onChange={set('centerId')}>
                          <option value="">Not sure yet</option>
                          {centers.map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </AppSelect>
                      </div>
                      <div>
                        <label className={labelClass} htmlFor="pe-program">Program</label>
                        <AppSelect
                          id="pe-program"
                          className={inputClass}
                          value={form.programId}
                          onChange={(e) => {
                            setDroppedProgram('');
                            set('programId')(e);
                          }}
                        >
                          <option value="">Not sure yet</option>
                          {fittingPrograms.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </AppSelect>
                        {programs.length > 0 && fittingPrograms.length === 0 && (
                          <p className="text-[11px] font-semibold text-[#172B50]/70 mt-1" role="status">No program for this age at this centre yet. You can still send the form.</p>
                        )}
                        {droppedProgram && !form.programId && fittingPrograms.length > 0 && (
                          <p className="text-[11px] font-semibold text-[#F4510B] mt-1" role="status">
                            {droppedProgram} is not for this age or centre. Please pick another program.
                          </p>
                        )}
                      </div>
                    </div>
                    <div>
                      <DemoSlotPicker
                        date={form.demoDate}
                        time={form.demoTime}
                        classes={classes?.length ? classes : null}
                        disabled={!classes?.length}
                        fieldClass={inputClass}
                        labelClass={labelClass}
                        onChange={({ demoDate, demoTime }) => setForm((prev) => ({ ...prev, demoDate, demoTime }))}
                      />
                      {!classes?.length && (
                        <p className="text-[11px] font-semibold text-[#172B50]/65 mt-1">
                          {!form.centerId || !form.programId ? 'Select a centre and a program to see the class times.' : classes ? 'No class times to show here yet. Our team will call you to fix one.' : 'Loading class times...'}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className={labelClass} htmlFor="pe-message">Anything we should know?</label>
                      <textarea id="pe-message" rows={2} className={inputClass} value={form.message} onChange={set('message')} maxLength={1000} />
                    </div>

                    {/* Honeypot for bots */}
                    <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden="true">
                      <label>Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} /></label>
                    </div>

                    <button
                      type="submit"
                      disabled={sending}
                      className="w-full py-3 bg-[#F4510B] hover:bg-[#E04505] disabled:opacity-60 text-white text-[14px] font-bold rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>{sending ? 'Sending…' : 'Request a demo'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <p className="text-[11px] font-medium text-center text-[#172B50]/65">By sending this form, you agree that Little Spartans may call or message you about this enquiry.</p>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
