// The coach's own check-in and check-out (time tracker), per class, from the API.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { checkInToSession, checkOutOfSession, coachPhotoUrl, coachRegister } from '../../services/coachAttendance';
import { listAttendance } from '../../services/attendance';
import { todayLocalIso } from '../scheduling/batchAdapter';
import { istTime } from '../scheduling/sessionAdapter';
import { to12h } from '../programs/batchPageAdapter';

const EARLY_MINUTES = 60; // CA-02: check-in opens 60 minutes before the class
const mapUrl = (lat, lng) => (lat == null || lng == null ? null : `https://www.google.com/maps?q=${lat},${lng}`);
const pad = (n) => String(n).padStart(2, '0');
const clock = (value) => (value ? to12h(istTime(value)) : '');

/** Best effort: the browser position, or nothing when it is refused or slow. */
const currentPosition = () =>
  new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({});
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve({}),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  });

/** Today's class still to be checked in to: the one whose check-in is open, else (unless `openOnly`) the next one. */
function classToCheckIn(schedules, today, register, openOnly = false) {
  const now = Date.now();
  const done = new Set((register || []).filter((r) => r.checkInAt).map((r) => r.session.id));
  const left = (schedules || []).filter((s) => s.date === today && ['SCHEDULED', 'COMPLETED'].includes(s.statusCode) && !done.has(s.sessionId || s.id) && new Date(s.endAt).getTime() >= now);
  const open = left.find((s) => new Date(s.startAt).getTime() - EARLY_MINUTES * 60000 <= now);
  return open || (openOnly ? undefined : left[0]);
}

export function useCoachClockApi(mySchedules) {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const today = todayLocalIso();
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setMinute((m) => m + 1), 60000);
    return () => clearInterval(timer);
  }, []);

  const registerQuery = useQuery({ queryKey: ['coach-portal', 'clock', today], queryFn: () => coachRegister(today, today) });
  // Attendance of the month so far: check-ins against classes that were due.
  const monthStart = `${today.slice(0, 8)}01`;
  const monthQuery = useQuery({ queryKey: ['coach-portal', 'clock-month', monthStart, today], queryFn: () => coachRegister(monthStart, today) });
  const attendancePct = useMemo(() => {
    const due = (monthQuery.data || []).filter((r) => r.status !== 'UPCOMING');
    if (due.length === 0) return null;
    return Math.round((due.filter((r) => r.status !== 'MISSED').length / due.length) * 100);
  }, [monthQuery.data]);
  const marksQuery = useQuery({ queryKey: ['coach-portal', 'marks-today', today], queryFn: () => listAttendance({ from: today, to: today }) });

  /** Today's record in the shape the time tracker uses (null before the first check-in). */
  const todayCoachAttendance = useMemo(() => {
    const rows = (registerQuery.data || []).filter((r) => r.checkInAt).sort((a, b) => new Date(b.checkInAt) - new Date(a.checkInAt));
    const open = rows.find((r) => !r.checkOutAt);
    // After a check-out, the next class of the day takes the card when its check-in opens.
    if (!open && classToCheckIn(mySchedules, today, registerQuery.data, true)) return null;
    const row = open || rows[0];
    if (!row) return null;
    const seconds = row.checkOutAt ? Math.max(0, Math.round((new Date(row.checkOutAt) - new Date(row.checkInAt)) / 1000)) : 0;
    return {
      id: `${row.session.id}-${row.coach.id}`,
      sessionId: row.session.id,
      coachId: row.coach.id,
      status: row.checkOutAt ? 'completed' : 'checked_in',
      locationName: row.session.center.name,
      checkInTime: clock(row.checkInAt),
      checkInIso: row.checkInAt,
      checkInPhoto: row.hasCheckInPhoto ? coachPhotoUrl(row.session.id, row.coach.id, 'check-in') : undefined,
      checkOutPhoto: row.hasCheckOutPhoto ? coachPhotoUrl(row.session.id, row.coach.id, 'check-out') : undefined,
      checkOutTime: clock(row.checkOutAt),
      checkOutIso: row.checkOutAt,
      checkInMap: mapUrl(row.checkInLat, row.checkInLng),
      checkOutMap: mapUrl(row.checkOutLat, row.checkOutLng),
      checkInPlace: row.checkInPlace || null,
      checkOutPlace: row.checkOutPlace || null,
      totalDurationFormatted: row.checkOutAt ? `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}` : undefined,
    };
  }, [registerQuery.data, mySchedules, today, minute]);

  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: ['coach-portal'] }), [qc]);

  /** Checks in to the class that is on now, or the next one today. Resolves to `{ success }`. */
  const checkIn = useCallback(async (proof = {}) => {
    const target = classToCheckIn(mySchedules, today, registerQuery.data);
    if (!target) {
      addToast('You have no class left today to check in to.', 'warning');
      return { success: false };
    }
    try {
      await checkInToSession({ sessionId: target.id, ...(await currentPosition()), ...proof });
      await refresh();
      addToast(`Checked in for ${target.className}.`, 'success');
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false };
    }
  }, [mySchedules, today, registerQuery.data, addToast, refresh]);

  const checkOut = useCallback(async (proof = {}) => {
    if (!todayCoachAttendance) return { success: false };
    try {
      await checkOutOfSession(todayCoachAttendance.sessionId, { ...(await currentPosition()), ...proof });
      await refresh();
      addToast('Checked out. Good work today!', 'success');
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false };
    }
  }, [todayCoachAttendance, addToast, refresh]);

  return { attendancePct, todayCoachAttendance, hasMarksToday: (marksQuery.data || []).length > 0, checkIn, checkOut };
}
