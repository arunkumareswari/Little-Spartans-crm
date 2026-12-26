// Data and actions of the Students page (People Management), backed by the API.
// Every action resolves to a result and shows its own error toast, so the page keeps its handlers simple.
import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { listCenters, listPrograms } from '../../services/catalogue';
import { listActiveBatches } from '../../services/batches';
import {
  enrolNewKid,
  getKid,
  getKidSensitive,
  listAllKids,
  putKidSensitive,
  setWhatsappConsent,
  updateGuardian,
  updateKid,
  withdrawEnrolment,
} from '../../services/kids';
import { toUiBatch } from '../enquiries/enquiryAdapter';
import { GENDER_TO_API, splitName, toUiStudent, withDetail } from './kidAdapter';

const FIVE_MINUTES = 5 * 60 * 1000;

export function useKidsApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();

  const kidsQuery = useQuery({ queryKey: ['kids'], queryFn: listAllKids });
  const centersQuery = useQuery({ queryKey: ['centers', 'active'], queryFn: listCenters, staleTime: FIVE_MINUTES });
  const programsQuery = useQuery({ queryKey: ['programs', 'active'], queryFn: listPrograms, staleTime: FIVE_MINUTES });
  const batchesQuery = useQuery({ queryKey: ['batches', 'active'], queryFn: listActiveBatches });

  const students = useMemo(() => (kidsQuery.data || []).map(toUiStudent), [kidsQuery.data]);
  const centers = useMemo(() => (centersQuery.data || []).map((c) => ({ id: c.id, name: c.name.toUpperCase() })), [centersQuery.data]);
  const programs = programsQuery.data || [];
  const batches = useMemo(() => (batchesQuery.data || []).map(toUiBatch), [batchesQuery.data]);

  const attempt = useCallback(
    async (call) => {
      try {
        return { ok: true, value: await call() };
      } catch (error) {
        addToast(error.message || 'Something went wrong. Please try again.', 'error');
        return { ok: false };
      }
    },
    [addToast],
  );

  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: ['kids'] }), [qc]);

  /** The profile: the list row plus parent email, dates, the enquiry it came from and the medical notes. */
  const loadProfile = useCallback(async (student) => {
    const [detail, sensitive] = await Promise.all([
      getKid(student.uuid),
      getKidSensitive(student.uuid).catch(() => null), // another permission: hidden, not an error
    ]);
    return withDetail(student, detail, sensitive);
  }, []);

  /** Saves the name, birth date, gender, parent name/email and medical notes that changed. Resolves to true on success. */
  const saveStudent = useCallback(
    async (original, form) => {
      const { ok } = await attempt(async () => {
        const kidBody = {};
        const { firstName, lastName } = splitName(form.name);
        if (form.name !== original.name) Object.assign(kidBody, { firstName, lastName });
        if (form.gender !== original.gender && GENDER_TO_API[form.gender]) kidBody.gender = GENDER_TO_API[form.gender];
        if (form.dob && form.dob !== original.dob) kidBody.dob = form.dob;
        if (Object.keys(kidBody).length > 0) await updateKid(original.uuid, kidBody);

        if (original.parentId) {
          const guardianBody = {};
          if (form.parentName !== original.parentName) guardianBody.fullName = form.parentName;
          if ((form.parentEmail || '') !== (original.parentEmail || '')) guardianBody.email = form.parentEmail || null;
          if (Object.keys(guardianBody).length > 0) await updateGuardian(original.uuid, original.parentId, guardianBody);
          if (form.whatsappConsent !== original.whatsappConsent || form.whatsappMarketingConsent !== original.whatsappMarketingConsent) {
            await setWhatsappConsent(original.uuid, original.parentId, { utility: form.whatsappConsent === true, marketing: form.whatsappMarketingConsent === true });
          }
        }
        if (!original.medicalLocked && (form.medicalNote || '') !== (original.medicalNote || '')) {
          await putKidSensitive(original.uuid, { medicalNotes: form.medicalNote || '' });
        }
      });
      if (ok) {
        await refresh();
        addToast(`${form.name} updated.`, 'success');
      }
      return ok;
    },
    [addToast, attempt, refresh],
  );

  /**
   * Enrols a new kid directly (no enquiry). Resolves to { kid } on success, { ageBand } when the server needs a
   * reason to enrol outside the program's age band (K-23), or {} after any other error (shown as a toast).
   * The data-processing consent is only what the admin ticked (K-10): never assumed.
   */
  const addStudent = useCallback(
    async (form) => {
      const { firstName, lastName } = splitName(form.name);
      const overrideReason = String(form.ageBandOverrideReason || '').trim();
      try {
        const kid = await enrolNewKid({
          child: { firstName, lastName, dob: form.dob, gender: GENDER_TO_API[form.gender] || null, specialNeeds: false, medicalNotes: form.medicalNote || null },
          guardians: [{ phone: form.parentPhone, fullName: form.parentName, relationship: 'GUARDIAN', email: form.parentEmail || null }],
          consent: { dataProcessing: form.consentSigned === true, photoVideo: false, whatsapp: form.whatsappConsent === true, whatsappMarketing: form.whatsappMarketingConsent === true, evidenceNote: null },
          enrolment: { pending: true, batchId: form.batchId, startDate: form.startDate, ...(form.planId ? { planId: form.planId } : {}), ...(overrideReason ? { ageBandOverrideReason: overrideReason } : {}) },
        });
        await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['leads'] })]);
        addToast(`${form.name} saved as ${kid.code}. Record the payment to start the classes.`, 'success');
        return { kid };
      } catch (error) {
        if (error.code === 'OUTSIDE_AGE_BAND') {
          const { ageMonths, minAgeMonths, maxAgeMonths } = error.errors || {};
          return { ageBand: { message: error.message, ageMonths, minAgeMonths, maxAgeMonths } };
        }
        addToast(error.message || 'Something went wrong. Please try again.', 'error');
        return {};
      }
    },
    [addToast, qc, refresh],
  );

  /** Withdraws the kid's current enrolment (a record is never deleted). */
  const withdrawStudent = useCallback(
    async (student, { reason, effectiveDate }) => {
      if (!student.enrolmentId) {
        addToast('This kid has no enrolment to withdraw.', 'info');
        return false;
      }
      const { ok } = await attempt(() =>
        withdrawEnrolment(student.enrolmentId, { confirm: true, reason, effectiveDate, version: student.enrolmentVersion }),
      );
      if (ok) {
        await refresh();
        addToast(`${student.name} withdrawn.`, 'success');
      }
      return ok;
    },
    [addToast, attempt, refresh],
  );

  return {
    students,
    centers,
    programs,
    batches,
    loading: kidsQuery.isLoading,
    loadError: kidsQuery.isError ? kidsQuery.error : null,
    refreshBatches: () => batchesQuery.refetch(),
    loadProfile,
    saveStudent,
    addStudent,
    withdrawStudent,
  };
}
