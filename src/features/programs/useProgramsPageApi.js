// API data for the Sports Programs page, in the shapes and under the names the page already uses.
// Actions resolve to { success, error? }, as the old CrmContext actions did.
import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { listAllBatches } from '../../services/batches';
import {
  activateCenter,
  createCenter,
  createProgram,
  deactivateCenter,
  listAllCenters,
  listAllPrograms,
  updateCenter,
  updateProgram as patchProgram,
} from '../../services/masterData';
import { toCenterBody, toLocation, toNewProgramBody, toProgram, toProgramBody } from './programAdapter';

export function useProgramsPageApi() {
  const qc = useQueryClient();
  const { data: crm, addToast } = useCrm();

  const programsQuery = useQuery({ queryKey: ['programs', 'all'], queryFn: listAllPrograms });
  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters });
  const batchesQuery = useQuery({ queryKey: ['batches', 'all'], queryFn: listAllBatches });
  const loadError = programsQuery.error || centersQuery.error || batchesQuery.error || null;

  const centers = useMemo(() => centersQuery.data || [], [centersQuery.data]);
  const batches = useMemo(() => (batchesQuery.data || []).filter((b) => b.status !== 'CLOSED'), [batchesQuery.data]);
  const locations = useMemo(() => centers.map(toLocation), [centers]);
  const programs = useMemo(
    () => (programsQuery.data || []).map((p) => toProgram(p, { centers, batches })),
    [programsQuery.data, centers, batches],
  );

  const run = async (call) => {
    try {
      await call();
      await Promise.all(['programs', 'centers', 'batches'].map((key) => qc.invalidateQueries({ queryKey: [key] })));
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };
  /** For actions whose result the page does not read. */
  const runWithToast = async (call) => {
    const res = await run(call);
    if (!res.success) addToast(res.error, 'error');
    return res;
  };

  return {
    programs,
    data: {
      locations,
      classes: batches,
      totalEnrolled: batches.reduce((n, b) => n + (b.enrolled || 0), 0),
      // Enrollment requests have no backend yet.
      programEnrollmentRequests: crm.programEnrollmentRequests || [],
    },
    loadError,
    addProgram: (form) => run(() => createProgram(toNewProgramBody(form))),
    updateProgram: (id, form) => run(() => patchProgram(id, toProgramBody(form))),
    toggleProgramStatus: (id) => {
      const program = programs.find((p) => p.id === id);
      return runWithToast(() => patchProgram(id, { status: program.status === 'Active' ? 'INACTIVE' : 'ACTIVE' }));
    },
    addLocation: (form) => runWithToast(() => createCenter(toCenterBody(form))),
    updateLocation: (id, form) => runWithToast(() => updateCenter(id, toCenterBody(form))),
    /** Sensitive change: the page asks for a reason first ({ confirm: true, reason }); the error comes back to it. */
    toggleLocationStatus: (id, reason) => {
      const location = locations.find((l) => l.id === id);
      const change = { confirm: true, reason: reason.trim() };
      return run(() => (location.status === 'Active' ? deactivateCenter(id, change) : activateCenter(id, change)));
    },
  };
}
