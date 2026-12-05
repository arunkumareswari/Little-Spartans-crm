// API data for the Training Batches page, in the shapes and under the names the page already uses.
import { useMemo } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { getAssignmentSummary } from '../../services/assignments';
import {
  addToWaitlist,
  closeBatch,
  createBatch as postBatch,
  getBatchRoster,
  getBatchWaitlist,
  listAllBatches,
  removeFromWaitlist,
  updateBatch as patchBatch,
} from '../../services/batches';
import { listAllCoaches } from '../../services/coaches';
import { addEnrolment, listAllKids, withdrawEnrolment } from '../../services/kids';
import { listAllCenters, listAllPrograms } from '../../services/masterData';
import { addDaysIso } from '../scheduling/sessionAdapter';
import { todayLocalIso } from '../scheduling/batchAdapter';
import { toBatchBody, toUiBatch } from './batchPageAdapter';
import { toLocation, toProgram } from './programAdapter';

const REASON = 'Changed from the Training Batches screen';
const years = (dob) => Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 86400000));
const kidName = (k) => [k.firstName, k.lastName].filter(Boolean).join(' ');

export function useBatchesPageApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const today = todayLocalIso();

  const batchesQuery = useQuery({ queryKey: ['batches', 'all'], queryFn: listAllBatches });
  const programsQuery = useQuery({ queryKey: ['programs', 'all'], queryFn: listAllPrograms });
  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters });
  const kidsQuery = useQuery({ queryKey: ['kids', 'all'], queryFn: listAllKids });
  const coachesQuery = useQuery({ queryKey: ['coaches', 'all'], queryFn: listAllCoaches });
  const summaryQuery = useQuery({
    queryKey: ['coach-assignments', 'summary', today],
    queryFn: () => getAssignmentSummary(today, addDaysIso(today, 30)),
  });

  const raw = useMemo(() => (batchesQuery.data || []).filter((b) => b.status !== 'CLOSED'), [batchesQuery.data]);

  const rosterQueries = useQueries({
    queries: raw.map((b) => ({ queryKey: ['batches', 'roster', b.id], queryFn: () => getBatchRoster(b.id) })),
  });
  const waitlistQueries = useQueries({
    queries: raw.map((b) => ({ queryKey: ['batches', 'waitlist', b.id], queryFn: () => getBatchWaitlist(b.id) })),
  });

  const classes = useMemo(() => {
    const coachOf = new Map((summaryQuery.data?.batches || []).map((b) => [b.batchId, b.coaches[0]]));
    return raw.map((b) => toUiBatch(b, { coach: coachOf.get(b.id) }));
  }, [raw, summaryQuery.data]);

  const locations = useMemo(() => (centersQuery.data || []).map(toLocation), [centersQuery.data]);
  const programs = useMemo(
    () => (programsQuery.data || []).map((p) => toProgram(p, { centers: centersQuery.data || [], batches: raw })),
    [programsQuery.data, centersQuery.data, raw],
  );
  const students = useMemo(
    () =>
      (kidsQuery.data || []).map((k) => ({
        id: k.id,
        code: k.code,
        name: kidName(k),
        age: Math.floor(k.ageMonths / 12),
        center: k.current?.center.name || '',
        program: k.current?.program.name || '',
      })),
    [kidsQuery.data],
  );
  const coaches = (coachesQuery.data || [])
    .filter((c) => c.status !== 'INACTIVE' && c.status !== 'SUSPENDED')
    .map((c) => ({ id: c.id, name: c.fullName }));

  const rosterRows = (id) => rosterQueries[raw.findIndex((b) => b.id === id)]?.data || [];
  const waitRows = (id) => waitlistQueries[raw.findIndex((b) => b.id === id)]?.data || [];
  const asStudent = (row) => students.find((s) => s.id === row.kidId) || { id: row.kidId, code: row.code, name: row.name, age: years(row.dob) };

  const getRoster = (batch) => {
    const enrolled = rosterRows(batch.id);
    const waiting = waitRows(batch.id);
    return {
      enrolledIds: enrolled.map((r) => r.kidId),
      waitlistIds: waiting.map((r) => r.kidId),
      enrolledStudents: enrolled.map(asStudent),
      waitlistStudents: waiting.map(asStudent),
    };
  };

  const run = async (call) => {
    try {
      await call();
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false, error: error.message };
    } finally {
      await Promise.all(['batches', 'programs', 'kids', 'sessions'].map((key) => qc.invalidateQueries({ queryKey: [key] })));
    }
  };

  /** Coaches are assigned to classes by the Super Coach only; say so when the form asks for a change. */
  const noteCoach = (chosen, current) => {
    if (chosen && chosen !== current) addToast('The lead coach was not changed: the Super Coach assigns coaches.', 'warning');
  };

  const createBatch = async (form) => {
    const res = await run(() => postBatch({ ...toBatchBody(form), programId: form.programId, centerId: form.locationId, validFrom: today }));
    if (res.success) noteCoach(form.coachId, '');
    return res;
  };

  const updateBatch = async (id, form) => {
    const current = classes.find((c) => c.id === id);
    const status = form.status === 'Active' ? 'ACTIVE' : 'PAUSED';
    const res = await run(() =>
      patchBatch(id, { ...toBatchBody(form), programId: form.programId, centerId: form.locationId, status, confirm: true, reason: REASON }),
    );
    if (res.success) noteCoach(form.coachId, current.coachId);
    return res;
  };

  return {
    data: { classes, locations, programs, students, coaches },
    loadError: batchesQuery.error || programsQuery.error || centersQuery.error || kidsQuery.error || null,
    getRoster,
    createBatch,
    updateBatch,
    toggleBatchStatus: (id) => {
      const batch = classes.find((c) => c.id === id);
      return run(() => patchBatch(id, { status: batch.status === 'Active' ? 'PAUSED' : 'ACTIVE', confirm: true, reason: REASON }));
    },
    deleteBatch: (id) => run(() => closeBatch(id, { confirm: true, reason: REASON })),
    /** Enrols from today for the program's full term; a waiting kid leaves the waiting list. */
    enrol: (batchId, kidId) =>
      run(async () => {
        await addEnrolment(kidId, { batchId, startDate: today });
        if (waitRows(batchId).some((w) => w.kidId === kidId)) await removeFromWaitlist(batchId, kidId);
      }),
    wait: (batchId, kidId) => run(() => addToWaitlist(batchId, kidId)),
    unwait: (batchId, kidId) => run(() => removeFromWaitlist(batchId, kidId)),
    withdraw: (batchId, kidId) => {
      const row = rosterRows(batchId).find((r) => r.kidId === kidId);
      return run(() =>
        withdrawEnrolment(row.enrolmentId, { confirm: true, reason: REASON, effectiveDate: today, version: row.version }),
      );
    },
  };
}
