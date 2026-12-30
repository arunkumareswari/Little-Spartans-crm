// Data and actions for the Enquiries page, backed by the API (leads, demos, centres, programs).
// Every action resolves to a result and shows its own error toast, so the page keeps its handlers simple.
import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { listCenters, listPrograms } from '../../services/catalogue';
import { listActiveBatches } from '../../services/batches';
import { assignDemoCoach, bookDemo, cancelDemo, listAllDemos, listCoaches, markDemo, rescheduleDemo } from '../../services/demos';
import { enrolNewKid } from '../../services/kids';
import {
  changeLeadStage,
  createLead,
  getLead,
  listAllLeads,
  logLeadActivity,
  updateLead,
} from '../../services/leads';
import {
  resolveRefs,
  samePhone,
  toActivityKind,
  toUiBatch,
  toCreateBody,
  toUiActivity,
  toUiDemo,
  toUiEnquiry,
  toUpdateBody,
} from './enquiryAdapter';

const GENDER_BODY = { Male: 'MALE', Female: 'FEMALE', Other: 'OTHER' };
const FIVE_MINUTES = 5 * 60 * 1000;

/** Activities the server already records itself (stage changes, demo booking): never log them twice. */
const SERVER_LOGGED = new Set(['Lead Created', 'Demo Scheduled', 'Status Changed', 'Enquiry Updated', 'Kid Enrolled']);

export function useEnquiryApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();

  const leadsQuery = useQuery({ queryKey: ['leads'], queryFn: listAllLeads });
  const demosQuery = useQuery({ queryKey: ['demos'], queryFn: listAllDemos });
  const centersQuery = useQuery({ queryKey: ['centers', 'active'], queryFn: listCenters, staleTime: FIVE_MINUTES });
  const programsQuery = useQuery({ queryKey: ['programs', 'active'], queryFn: listPrograms, staleTime: FIVE_MINUTES });

  const batchesQuery = useQuery({ queryKey: ['batches', 'active'], queryFn: listActiveBatches });
  const coachesQuery = useQuery({ queryKey: ['demo-coaches'], queryFn: listCoaches, staleTime: FIVE_MINUTES });

  const centers = centersQuery.data || [];
  const programs = programsQuery.data || [];

  const demos = useMemo(() => {
    const leads = new Map((leadsQuery.data || []).map((l) => [l.id, l]));
    const all = demosQuery.data || [];
    // A child's demos are numbered in the order they were booked (the codes count up), so a second demo reads "Demo 2".
    const byLead = new Map();
    for (const d of [...all].sort((x, y) => x.code.localeCompare(y.code))) byLead.set(d.leadId, [...(byLead.get(d.leadId) || []), d.id]);
    return all.map((d) => {
      const ids = byLead.get(d.leadId) || [];
      return { ...toUiDemo(d, leads.get(d.leadId) || null), demoNo: ids.indexOf(d.id) + 1, demoCount: ids.length };
    });
  }, [demosQuery.data, leadsQuery.data]);

  const enquiries = useMemo(() => {
    const liveByLead = new Map((demosQuery.data || []).filter((d) => d.status === 'BOOKED').map((d) => [d.leadId, d]));
    return (leadsQuery.data || []).map((lead) => toUiEnquiry(lead, liveByLead.get(lead.id) || null));
  }, [leadsQuery.data, demosQuery.data]);

  const refresh = useCallback(
    (leadId) =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['leads'] }),
        qc.invalidateQueries({ queryKey: ['demos'] }),
        leadId ? qc.invalidateQueries({ queryKey: ['lead', leadId] }) : null,
      ]),
    [qc],
  );

  /** Runs an API call; on failure shows the server's message and returns `null`. */
  const attempt = useCallback(
    async (call) => {
      try {
        return await call();
      } catch (error) {
        addToast(error.message || 'Something went wrong. Please try again.', 'error');
        return null;
      }
    },
    [addToast],
  );

  /** Create (editing = null) or edit an enquiry from the form. Resolves to the saved enquiry or `null`. */
  const saveEnquiry = useCallback(
    async (editing, form) => {
      const refs = resolveRefs(form, { centers, programs });
      const saved = await attempt(() =>
        editing
          ? updateLead(editing.id, toUpdateBody(form, refs, editing.version))
          : createLead(toCreateBody(form, refs)),
      );
      if (!saved) return null;
      if (editing && !samePhone(editing.phone, form.phone)) {
        addToast('The phone number cannot be changed on an existing enquiry. Add a new enquiry for the new number.', 'warning');
      }
      await refresh(saved.id);
      return toUiEnquiry(saved, null);
    },
    [attempt, centers, programs, refresh, addToast],
  );

  /** Book a demo for the enquiry. Resolves to `{ success, demo?, error? }`. */
  const scheduleDemo = useCallback(
    async (enquiry, { demoDate, demoTime, location, program, childAge }) => {
      // The popup may have picked another centre or program for this demo; otherwise the lead's own are used.
      const picked = resolveRefs({ center: location, interestedProgram: program }, { centers, programs });
      const centerId = picked.centerId || enquiry.centerId;
      const programId = picked.programId || enquiry.programId;
      if (!centerId || !programId) {
        return { success: false, error: 'Pick a centre and a program on this enquiry (Edit) before scheduling a demo.' };
      }
      try {
        // Age typed in the popup: keep it on the enquiry first, the demo is checked against it.
        if (childAge) await updateLead(enquiry.id, { version: enquiry.version, childAgeMonths: parseInt(childAge, 10) * 12 });
        const demo = await bookOrReschedule(demosQuery.data || [], enquiry.id, {
          centerId,
          programId,
          demoDate,
          startTime: demoTime,
        });
        await refresh(enquiry.id);
        return { success: true, demo: toUiDemo(demo) };
      } catch (error) {
        return { success: false, error: error.message };
      }
    },
    [refresh, demosQuery.data, centers, programs],
  );

  const changeStage = useCallback(
    async (enquiry, stage, reason) => {
      const result = await attempt(() => changeLeadStage(enquiry.id, { stage, ...(reason ? { reason } : {}) }));
      if (result) await refresh(enquiry.id);
      return Boolean(result);
    },
    [attempt, refresh],
  );

  /**
   * Enrols a lead as a kid (rule L-12): creates the kid, guardian and enrolment and marks the lead Converted,
   * all in one server transaction. Resolves to `{ success, student?, parent?, errors? }` (the shape the dialogs show).
   */
  const enrollLead = useCallback(
    async (enquiry, { dob, gender, batchId, startDate, planId, email, specialNeeds = false, medicalNotes = '' }) => {
      const errors = [];
      const birth = dob || enquiry.dob;
      if (!birth) errors.push("Enter the kid's date of birth.");
      if (!batchId) errors.push('Choose a training batch.');
      if (!startDate) errors.push('Choose a start date.');
      if (errors.length > 0) return { success: false, errors };

      const [firstName, ...rest] = String(enquiry.childName || '').trim().split(/\s+/);
      try {
        // A lead closed as "Not Converted" (or lost) whose parent now joins is reopened first, with a note.
        // (Skipped quietly when it is already open, e.g. reopened by an earlier try; the server checks the lead anyway.)
        if (enquiry.isLost) {
          await changeLeadStage(enquiry.id, { stage: 'CONTACTED', reason: 'Reopened to enrol after the demo' }).catch(() => null);
          await refresh(enquiry.id);
        }
        const kid = await enrolNewKid({
          leadId: enquiry.id,
          child: { firstName, lastName: rest.join(' ') || null, dob: birth, gender: GENDER_BODY[gender] || null, specialNeeds: Boolean(specialNeeds), medicalNotes: medicalNotes.trim() || null },
          guardians: [{ phone: enquiry.phone, fullName: enquiry.parentName, relationship: 'GUARDIAN', email: email || enquiry.email || null }],
          // Nothing is asked here: only a WhatsApp consent the parent already gave with the enquiry goes along.
          consent: { whatsapp: enquiry.whatsappConsent === true, whatsappMarketing: enquiry.whatsappMarketingConsent === true },
          enrolment: { batchId, startDate, ...(planId ? { planId } : {}), pending: true }, // waits for the payment, then is activated
        });
        await Promise.all([refresh(enquiry.id), qc.invalidateQueries({ queryKey: ['kids'] })]);
        const batch = (batchesQuery.data || []).find((b) => b.id === batchId);
        return {
          success: true,
          kid,
          student: { id: kid.code, name: enquiry.childName, center: batch ? batch.center.name.toUpperCase() : enquiry.center },
          parent: { id: enquiry.parentName, name: enquiry.parentName },
        };
      } catch (error) {
        return { success: false, errors: [error.message || 'Enrolment failed.'] };
      }
    },
    [batchesQuery.data, qc, refresh],
  );

  /** Closes a lead that did not enrol ("Not Converted"). */
  const closeLead = useCallback((enquiry, reason = 'Did not enrol after the demo') => changeStage(enquiry, 'CLOSED', reason), [changeStage]);

  const markLost = useCallback((enquiry, reason = 'Marked as lost by the admin') => changeStage(enquiry, 'LOST', reason), [changeStage]);

  const reopen = useCallback((enquiry) => changeStage(enquiry, 'CONTACTED', 'Reopened by the admin'), [changeStage]);

  /** A logged call or message. `parentResponded` restarts the stale and lost timers. */
  const logFollowUp = useCallback(
    async (enquiry, { type, description, parentResponded }) => {
      const logged = await attempt(() =>
        logLeadActivity(enquiry.id, { type: toActivityKind(type), body: description, countsAsResponse: Boolean(parentResponded) }),
      );
      if (logged) await refresh(enquiry.id);
      return Boolean(logged);
    },
    [attempt, refresh],
  );

  /** Small notes from buttons (for example "WhatsApp opened"). Never blocks the click, never counts as a response. */
  const addActivity = useCallback(
    (enquiryId, { type, description }) => {
      if (SERVER_LOGGED.has(type)) return;
      logLeadActivity(enquiryId, { type: toActivityKind(type), body: description, countsAsResponse: false })
        .then(() => qc.invalidateQueries({ queryKey: ['lead', enquiryId] }))
        .catch(() => {});
    },
    [qc],
  );

  /**
   * The quick status modal. Stale is automatic, and a demo status needs the demo itself, so only
   * Lost, Active and "Demo Attended" (marks the booked demo) are applied here.
   * Resolves to `{ success, demoId? }`.
   */
  const changeStatus = useCallback(
    async (enquiry, choice, reason) => {
      if (choice === 'Lost') return { success: await markLost(enquiry, reason || undefined) };
      if (choice === 'Active') {
        if (enquiry.isLost) return { success: await reopen(enquiry) };
        const ok = await logFollowUp(enquiry, { type: 'Note', description: reason || 'Marked active by the admin.', parentResponded: true });
        return { success: ok };
      }
      if (choice === 'Demo Attended') {
        const demo = demos.find((d) => d.enquiryId === enquiry.id && d.status === 'Scheduled');
        if (!demo) {
          addToast('Book a demo first (Schedule Demo), then mark it attended.', 'info');
          return { success: false };
        }
        const marked = await attempt(() => markDemo(demo.id, { outcome: 'ATTENDED' }));
        if (marked) await refresh(enquiry.id);
        return { success: Boolean(marked), demoId: demo.id };
      }
      const hints = {
        Stale: 'A lead turns Stale by itself after 14 days without a response.',
        'Demo Requested': 'Use Schedule Demo to book a demo for this lead.',
        Converted: 'Use Enroll to convert this lead into a kid.',
      };
      addToast(hints[choice] || 'That status is set automatically.', 'info');
      return { success: false };
    },
    [attempt, demos, logFollowUp, markLost, refresh, reopen, addToast],
  );

  return {
    enquiries,
    demos,
    centers,
    programs,
    isLoading: leadsQuery.isLoading || demosQuery.isLoading,
    error: leadsQuery.error || demosQuery.error || null,
    refetch: () => Promise.all([leadsQuery.refetch(), demosQuery.refetch()]),
    saveEnquiry,
    scheduleDemo,
    markLost,
    reopen,
    logFollowUp,
    addActivity,
    changeStatus,
    enrollLead,
    closeLead,
    refreshBatches: batchesQuery.refetch,
    batches: useMemo(() => (batchesQuery.data || []).map(toUiBatch), [batchesQuery.data]),
    coaches: coachesQuery.data || [],
    ...demoActions({ attempt, refresh, rawDemos: demosQuery.data || [], leads: leadsQuery.data || [], centers, programs, addToast }),
  };
}

/**
 * Books the lead's first demo. A lead has one demo only, so when it already had one that is over (missed or
 * cancelled) the same demo is rescheduled to the new slot. A booked demo is never touched here: the server answers
 * "already booked" and the page shows it.
 */
async function bookOrReschedule(demos, leadId, slot) {
  const earlier = demos.find((d) => d.leadId === leadId && d.status !== 'BOOKED');
  if (earlier) return rescheduleDemo(earlier.id, slot);
  return bookDemo({ leadId, ...slot });
}

/** Actions of the Demo Management page. Each resolves to { success, error? }. */
function demoActions({ attempt, refresh, rawDemos, leads, centers, programs, addToast }) {
  const byName = (list, name) => list.find((i) => i.name.trim().toLowerCase() === String(name || '').trim().toLowerCase());

  /** "Book demo" form: reuses the lead with this phone number, or creates one. */
  const bookFromForm = async (form) => {
    const center = byName(centers, form.location);
    const program = byName(programs, form.program);
    if (!center || !program) return { success: false, error: 'Pick a centre and a program.' };
    try {
      // Siblings share a phone number, so the lead is found by the phone AND the child's name.
      const sameChild = (l) => (l.childName || '').trim().toLowerCase() === (form.childName || '').trim().toLowerCase();
      let lead = form.enquiryId ? leads.find((l) => l.id === form.enquiryId) : leads.find((l) => samePhone(l.phoneE164, form.phone) && sameChild(l));
      if (!lead) {
        lead = await createLead(
          toCreateBody(
            { ...form, source: 'Manual / Walk-in', interestedProgram: form.program, center: form.location },
            { centerId: center.id, programId: program.id },
          ),
        );
      }
      const demo = await bookOrReschedule(rawDemos, lead.id, { centerId: center.id, programId: program.id, demoDate: form.demoDate, startTime: form.demoTime });
      await refresh(lead.id);
      return { success: true, demo };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const reschedule = async (demo, { demoDate, demoTime, location, rescheduleReason }) => {
    const center = location ? byName(centers, location) : null;
    // A lead closed as "Not Converted" (or lost) is reopened first, with the reschedule reason.
    const lead = leads.find((l) => l.id === demo.enquiryId);
    if (lead && (lead.stage === 'CLOSED' || lead.stage === 'LOST')) {
      const why = String(rescheduleReason || '').trim() || 'Parent wants another demo';
      const reopened = await attempt(() => changeLeadStage(lead.id, { stage: 'CONTACTED', reason: `Reopened to reschedule the demo: ${why}` }));
      if (!reopened) return { success: false };
    }
    const result = await attempt(() =>
      rescheduleDemo(demo.id, { centerId: center?.id || demo.centerId, programId: demo.programId, demoDate, startTime: demoTime }),
    );
    if (result) await refresh(demo.enquiryId);
    return { success: Boolean(result) };
  };

  /** Contact and child details live on the lead; date, time and centre change through a re-booking. */
  const editDemo = async (demo, form) => {
    const lead = leads.find((l) => l.id === demo.enquiryId);
    if (!lead) return { success: false, error: 'This demo has no lead to update.' };
    const center = byName(centers, form.location);
    const program = byName(programs, form.program);
    const refs = { centerId: center?.id ?? lead.preferredCenterId, programId: program?.id ?? lead.programInterestId };
    const saved = await attempt(() =>
      updateLead(lead.id, toUpdateBody({ ...form, interestedProgram: form.program, center: form.location }, refs, lead.version)),
    );
    if (!saved) return { success: false };
    const moved = form.demoDate !== demo.demoDate || form.demoTime !== demo.demoTime || form.location !== demo.location || form.program !== demo.program;
    if (moved && demo.status === 'Scheduled') return reschedule({ ...demo, programId: program?.id ?? demo.programId }, form);
    await refresh(lead.id);
    return { success: true };
  };

  /** The status picker. Cancelling a demo is the "lost demo request": the lead is marked Lost. */
  const setDemoStatus = async (demo, status, note) => {
    const alreadyMarked = demo.status === 'Attended' || demo.status === 'No Show';
    if (status === 'Attended' || status === 'Completed' || status === 'No Show') {
      const outcome = status === 'No Show' ? 'NO_SHOW' : 'ATTENDED';
      const body = alreadyMarked ? { outcome, confirm: true, reason: note || 'Corrected by the admin' } : { outcome };
      const result = await attempt(() => markDemo(demo.id, body));
      if (result) await refresh(demo.enquiryId);
      return { success: Boolean(result) };
    }
    if (status === 'Cancelled') {
      const result = await attempt(() => cancelDemo(demo.id, { confirm: true, reason: note || 'Parent will not attend', loseLead: true }));
      if (result) await refresh(demo.enquiryId);
      return { success: Boolean(result) };
    }
    addToast('Use the reschedule button to move a demo. Other statuses are set by the system.', 'info');
    return { success: false };
  };

  /** Pick (or clear) the coach of a booked demo. */
  const assignCoach = async (demo, coachId) => {
    const result = await attempt(() => assignDemoCoach(demo.id, { coachId: coachId || null }));
    if (result) await refresh(demo.enquiryId);
    return { success: Boolean(result) };
  };

  return { bookFromForm, reschedule, editDemo, setDemoStatus, assignCoach };
}

/** The activity timeline of one enquiry (loaded when its history or detail panel opens). */
export function useLeadActivities(leadId) {
  const query = useQuery({ queryKey: ['lead', leadId], queryFn: () => getLead(leadId), enabled: Boolean(leadId) });
  const activities = useMemo(() => (query.data?.activities || []).map(toUiActivity), [query.data]);
  return { activities, isLoading: query.isLoading };
}
