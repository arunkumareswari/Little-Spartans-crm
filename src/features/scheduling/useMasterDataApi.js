// Data and actions of the Sports Programs page: programs, centres and how many batches use them.
// Every action resolves to true on success and shows its own error toast, so the page keeps its handlers simple.
import { useCallback, useMemo } from 'react';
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
  updateProgram,
} from '../../services/masterData';
import { toCenterBody, toCenterPatch, toProgramBody, toProgramPatch, toUiCenter, toUiProgram } from './masterDataAdapter';

export function useMasterDataApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();

  const programsQuery = useQuery({ queryKey: ['programs', 'all'], queryFn: listAllPrograms });
  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters });
  const batchesQuery = useQuery({ queryKey: ['batches', 'all'], queryFn: listAllBatches });

  const batches = useMemo(() => batchesQuery.data || [], [batchesQuery.data]);
  const programs = useMemo(() => (programsQuery.data || []).map((p) => toUiProgram(p, batches)), [programsQuery.data, batches]);
  const centers = useMemo(() => (centersQuery.data || []).map((c) => toUiCenter(c, batches)), [centersQuery.data, batches]);
  const totals = useMemo(() => {
    const open = batches.filter((b) => b.status !== 'CLOSED');
    return { batches: open.length, kids: open.reduce((n, b) => n + (b.enrolled || 0), 0) };
  }, [batches]);

  const attempt = useCallback(
    async (call) => {
      try {
        await call();
        return true;
      } catch (error) {
        addToast(error.message || 'Something went wrong. Please try again.', 'error');
        return false;
      }
    },
    [addToast],
  );

  const refresh = useCallback(
    () => Promise.all([qc.invalidateQueries({ queryKey: ['programs'] }), qc.invalidateQueries({ queryKey: ['centers'] })]),
    [qc],
  );

  const done = useCallback(
    async (call, message) => {
      if (!(await attempt(call))) return false;
      await refresh();
      addToast(message, 'success');
      return true;
    },
    [addToast, attempt, refresh],
  );

  const saveProgram = useCallback(
    (form, original) => {
      if (!original) return done(() => createProgram(toProgramBody(form)), `${form.name.trim()} created.`);
      const patch = toProgramPatch(form, original);
      if (Object.keys(patch).length === 0) return Promise.resolve(true);
      return done(() => updateProgram(original.id, patch), `${form.name.trim()} saved.`);
    },
    [done],
  );
  const setProgramActive = useCallback(
    (program, active) => done(() => updateProgram(program.id, { status: active ? 'ACTIVE' : 'INACTIVE' }), `${program.name} ${active ? 'activated' : 'deactivated'}.`),
    [done],
  );

  const saveCenter = useCallback(
    (form, original) => {
      if (!original) return done(() => createCenter(toCenterBody(form)), `${form.name.trim()} added.`);
      const patch = toCenterPatch(form, original);
      if (Object.keys(patch).length === 0) return Promise.resolve(true);
      return done(() => updateCenter(original.id, patch), `${form.name.trim()} saved.`);
    },
    [done],
  );
  const setCenterActive = useCallback(
    (center, active, reason) =>
      done(
        () => (active ? activateCenter(center.id, { confirm: true, reason }) : deactivateCenter(center.id, { confirm: true, reason })),
        `${center.name} ${active ? 'activated' : 'deactivated'}.`,
      ),
    [done],
  );

  return {
    programs,
    centers,
    totals,
    loading: programsQuery.isLoading || centersQuery.isLoading || batchesQuery.isLoading,
    loadError: programsQuery.error || centersQuery.error || batchesQuery.error || null,
    saveProgram,
    setProgramActive,
    saveCenter,
    setCenterActive,
  };
}
