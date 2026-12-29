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
import { addEnrolment, listAllKids, withdrawEnrolment } from '../../services/kids';
import { listAllCenters, listAllPrograms } from '../../services/masterData';
import { listAllCoaches } from '../../services/coaches';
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
  /** Coaches who can take classes: active, with the Coach or Super Coach role. */
  const coaches = useMemo(
    () =>
      (coachesQuery.data || [])
        .filter((c) => c.status === 'ACTIVE' && (c.roles || []).some((r) => r === 'COACH' || r === 'SUPER_COACH'))
        .map((c) => ({ id: c.id, name: c.fullName }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [coachesQuery.data],
  );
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

  const rosterRows = (id) => rosterQueries[raw.findIndex((b) => b.id === id)]?.data || [];
  const waitRows = (id) => waitlistQueries[raw.findIndex((b) => b.id === id)]?.data || [];
  const asStudent = (row) => students.find((s) => s.id === row.kidId) || { id: row.kidId, unifiedJourneyId: row.code, code: row.code, name: row.name, parentName: row.parentName, age: years(row.dob) };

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

  const run = async (call, done) => {
    try {
      const value = await call();
      if (done) addToast(done, 'success');
      return { success: true, value };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false, error: error.message };
    } finally {
      await Promise.all(['batches', 'programs', 'kids', 'sessions'].map((key) => qc.invalidateQueries({ queryKey: [key] })));
    }
  };

  const createBatch = async (form) => {
    return run(() => postBatch({ ...toBatchBody({ ...form, validFrom: form.validFrom || today }), programId: form.programId, centerId: form.locationId }), 'Batch created.');
  };

  const updateBatch = async (id, form) => {
    const status = form.status === 'Active' ? 'ACTIVE' : 'PAUSED';
    return run(() => {
      const reason = (form.reason || '').trim();
      if (reason.length < 3) throw new Error('Enter the reason for this change.');
      return patchBatch(id, { ...toBatchBody(form), programId: form.programId, centerId: form.locationId, status, confirm: true, reason });
    }, 'Batch saved.');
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
    /** Enrols from today, waiting for the payment; the plan decides the number of classes; a waiting kid leaves the waiting list. */
    enrol: (batchId, kidId, planId) =>
      run(async () => {
        const kid = await addEnrolment(kidId, { batchId, startDate: today, pending: true, ...(planId ? { planId } : {}) });
        if (waitRows(batchId).some((w) => w.kidId === kidId)) await removeFromWaitlist(batchId, kidId);
        return { kid, pack: (kid?.enrolments || []).find((e) => e.phase === 'PENDING' && e.batch.id === batchId) };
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
