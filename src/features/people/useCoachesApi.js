// Data and actions of the Coach Management page (People Management), backed by the API.
// Every action resolves to a result and shows its own error toast, so the page keeps its handlers simple.
import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import {
  createCoach,
  deactivateCoach,
  deleteCoach,
  getCoachAudit,
  getCoachSensitive,
  listAllCoaches,
  putCoachSensitive,
  reactivateCoach,
  resendCoachInvite,
  updateCoach,
  putCoachPhoto,
} from '../../services/coaches';
import { loginLink, updateUser } from '../../services/access';
import { getAssignmentSummary } from '../../services/assignments';
import { todayLocalIso } from '../scheduling/batchAdapter';
import { addDaysIso } from '../scheduling/sessionAdapter';
import { listCoachRatings } from '../../services/coachRatings';
import { formatRating, latestByCoach } from './coachRatings';
import { toBankBody, toCreateBody, toUiAudit, toUiBank, toUiCoach, toUpdateBody } from './coachAdapter';

// A freshly picked file is a data URL; a saved photo is a server URL.
const isNewPhoto = (photo) => typeof photo === 'string' && photo.startsWith('data:');

export function useCoachesApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();

  const coachesQuery = useQuery({ queryKey: ['coaches'], queryFn: listAllCoaches });
  const ratingsQuery = useQuery({ queryKey: ['coach-ratings'], queryFn: () => listCoachRatings() });
  // A coach's active batches: those with a coming class of theirs in the next 30 days.
  const from = todayLocalIso();
  const to = addDaysIso(from, 30);
  const loadQuery = useQuery({ queryKey: ['assignments', 'summary', from, to], queryFn: () => getAssignmentSummary(from, to) });
  const coaches = useMemo(() => {
    const latest = latestByCoach(ratingsQuery.data);
    const load = loadQuery.data ? new Map(loadQuery.data.coaches.map((k) => [k.coachId, k.batches])) : null;
    return (coachesQuery.data || []).map((c) => ({ ...toUiCoach(c), rating: formatRating(latest.get(c.id)), activeBatches: load ? load.get(c.id)?.length || 0 : null, centres: [...new Set((load?.get(c.id) || []).map((b) => b.center))].sort().join(', ') }));
  }, [coachesQuery.data, ratingsQuery.data, loadQuery.data]);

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

  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: ['coaches'] }), [qc]);

  /** The profile: the list row plus masked bank details and the history (each hidden when this login may not see it). */
  const loadProfile = useCallback(async (coach) => {
    const [bank, audit] = await Promise.all([
      getCoachSensitive(coach.uuid).catch(() => null),
      getCoachAudit(coach.uuid).catch(() => null),
    ]);
    return { ...coach, bankDetails: toUiBank(bank), auditLog: audit ? toUiAudit(audit.items) : [] };
  }, []);

  /** Full bank values (admin only; the server writes this to the audit log). Resolves to the bank block or null. */
  const revealBank = useCallback(
    async (coach) => {
      const { ok, value } = await attempt(() => getCoachSensitive(coach.uuid, true));
      return ok ? toUiBank(value) : null;
    },
    [attempt],
  );

  /** Onboards a coach and stores any bank details given. Resolves to { coach, inviteUrl } or null. */
  const addCoach = useCallback(
    async (form) => {
      const { ok, value } = await attempt(() => createCoach(toCreateBody(form)));
      if (!ok) return null;
      const bank = toBankBody(form);
      if (Object.keys(bank).length > 0) {
        const saved = await attempt(() => putCoachSensitive(value.coach.id, { confirm: true, reason: 'Entered while onboarding the coach', ...bank }));
        if (!saved.ok) addToast('The coach was created, but the bank details were not saved. Add them from Edit.', 'info');
      }
      if (isNewPhoto(form.photo)) {
        const saved = await attempt(() => putCoachPhoto(value.coach.id, form.photo));
        if (!saved.ok) addToast('The coach was created, but the photo was not saved. Add it from Edit.', 'info');
      }
      await refresh();
      return { coach: toUiCoach(value.coach), inviteUrl: value.inviteUrl };
    },
    [addToast, attempt, refresh],
  );

  /** Saves the profile fields that changed, then any bank details that changed. Resolves to true on success. */
  const saveCoach = useCallback(
    async (original, form, originalBank) => {
      const { ok } = await attempt(async () => {
        const body = toUpdateBody(original, form);
        if (Object.keys(body).length > 0) await updateCoach(original.uuid, { version: original.version, ...body });
        const bank = toBankBody(form, originalBank);
        if (Object.keys(bank).length > 0) await putCoachSensitive(original.uuid, { confirm: true, reason: 'Edited from Coach Management', ...bank });
        if (isNewPhoto(form.photo)) await putCoachPhoto(original.uuid, form.photo);
      });
      await refresh();
      if (ok) addToast(`${form.name} updated.`, 'success');
      return ok;
    },
    [addToast, attempt, refresh],
  );

  /** Deactivates (LEFT) or reactivates a coach; both need a reason. Resolves to true on success. */
  const changeStatus = useCallback(
    async (coach, activate, reason) => {
      const call = activate ? reactivateCoach : deactivateCoach;
      const { ok } = await attempt(() => call(coach.uuid, { confirm: true, reason, version: coach.version }));
      await refresh();
      if (ok) addToast(`${coach.name} ${activate ? 'reactivated' : 'deactivated'}.`, 'success');
      return ok;
    },
    [addToast, attempt, refresh],
  );

  /** Deletes a coach for good (only one with no history); needs a reason. Resolves to true on success. */
  const remove = useCallback(
    async (coach, reason) => {
      const { ok } = await attempt(() => deleteCoach(coach.uuid, { confirm: true, reason }));
      await refresh();
      if (ok) addToast(`${coach.name} deleted.`, 'success');
      return ok;
    },
    [addToast, attempt, refresh],
  );

  /** A fresh invite link. Resolves to the URL or null. */
  const resendInvite = useCallback(
    async (coach) => {
      const { ok, value } = await attempt(() => resendCoachInvite(coach.uuid));
      return ok ? value.inviteUrl : null;
    },
    [attempt],
  );

  /** A link to copy: the invite for someone not set up yet, else a password reset. */
  const getLoginLink = useCallback(
    async (coach) => {
      const { ok, value } = await attempt(() => loginLink(coach.userId));
      return ok ? value : null;
    },
    [attempt],
  );

  /** Makes a coach the Super Coach, or back. The person is signed out so it takes effect. */
  const setSuperCoach = useCallback(
    async (coach, makeSuper) => {
      const { ok } = await attempt(() =>
        updateUser(coach.userId, { roles: [makeSuper ? 'SUPER_COACH' : 'COACH'], confirm: true, reason: 'Role changed on the Coaches page' }),
      );
      await refresh();
      if (ok) addToast(`${coach.name} is now ${makeSuper ? 'a Super Coach' : 'a Coach'}.`, 'success');
      return ok;
    },
    [addToast, attempt, refresh],
  );

  return {
    getLoginLink,
    setSuperCoach,
    coaches,
    loading: coachesQuery.isLoading,
    loadError: coachesQuery.isError ? coachesQuery.error : null,
    loadProfile,
    revealBank,
    addCoach,
    saveCoach,
    changeStatus,
    remove,
    resendInvite,
  };
}
