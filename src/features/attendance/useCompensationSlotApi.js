// API data for the Compensation Class Slot screen. A "request" here is a kid with a make-up credit still to be placed.
import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { listBookings, listCredits } from '../../services/compensation';
import { allocateSlot, cancelSlot, createSlot, listSlots } from '../../services/compensationSlots';
import { listAllKids } from '../../services/kids';
import { listAllCenters, listAllPrograms } from '../../services/masterData';
import { to12h, to24h } from '../programs/batchPageAdapter';
import { todayLocalIso } from '../scheduling/batchAdapter';
import { istTime } from '../scheduling/sessionAdapter';

export function useCompensationSlotApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const slotsQuery = useQuery({ queryKey: ['compensation', 'slots'], queryFn: listSlots });
  const creditsQuery = useQuery({ queryKey: ['compensation', 'credits'], queryFn: () => listCredits() });
  const bookingsQuery = useQuery({ queryKey: ['compensation', 'bookings'], queryFn: () => listBookings() });
  const kidsQuery = useQuery({ queryKey: ['kids', 'all'], queryFn: listAllKids });
  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters });
  const programsQuery = useQuery({ queryKey: ['programs', 'all'], queryFn: listAllPrograms });

  const centers = useMemo(() => (centersQuery.data || []).filter((c) => c.status === 'ACTIVE'), [centersQuery.data]);
  const programs = useMemo(() => (programsQuery.data || []).filter((p) => p.status === 'ACTIVE'), [programsQuery.data]);

  const data = useMemo(() => {
    const today = todayLocalIso();
    const kidOf = new Map((kidsQuery.data || []).map((k) => [k.id, k]));
    const family = (childId) => {
      const kid = kidOf.get(childId);
      return {
        parentName: kid?.primaryGuardian?.name || '',
        parentId: kid?.primaryGuardian?.phoneE164 || '',
        location: kid?.current?.center.name || '',
        program: kid?.current?.program.name || '',
      };
    };

    const compensationSlots = (slotsQuery.data || []).map((s) => {
      const seats = s.capacity - s.children.length;
      return {
        id: `SLOT-${s.id.slice(-6).toUpperCase()}`,
        uuid: s.id,
        location: s.center.name,
        program: s.program.name,
        batch: s.batchLabel,
        date: s.date,
        startTime: to12h(s.startTime),
        endTime: to12h(s.endTime),
        coachName: '—',
        maxCapacity: s.capacity,
        availableSeats: seats,
        status: s.date < today ? 'Completed' : seats > 0 ? 'Available' : 'Full',
        enrolledChildren: s.children.map((c) => ({ childId: c.code, studentId: c.code, childName: c.name, studentName: c.name, status: 'Confirmed' })),
      };
    });

    const waiting = (creditsQuery.data || [])
      .filter((c) => c.spendable)
      .map((c) => ({
        id: c.id,
        childUuid: c.child.id,
        childId: c.child.code,
        childName: c.child.name,
        ...family(c.child.id),
        missedDate: c.missed.sessionDate,
        reason: 'Absent',
        preferredDate: `Valid till ${c.expiresOn}`,
        preferredTime: '',
        status: 'Pending Allocation',
      }));

    const inSlots = (slotsQuery.data || []).flatMap((s) =>
      s.children.map((c) => ({
        id: `${s.id}-${c.childId}`,
        childId: c.code,
        childName: c.name,
        ...family(c.childId),
        missedDate: c.missedDate,
        reason: 'Absent',
        confirmedDate: s.date,
        confirmedTime: `${to12h(s.startTime)} – ${to12h(s.endTime)}`,
        confirmedLocation: s.center.name,
        confirmedCoach: s.batchLabel,
        status: 'Scheduled',
      })),
    );
    // Make-ups booked into a regular class are shown here too.
    const inClasses = (bookingsQuery.data || [])
      .filter((b) => b.status === 'CONFIRMED')
      .map((b) => ({
        id: b.id,
        childId: b.child.code,
        childName: b.child.name,
        ...family(b.child.id),
        missedDate: '',
        reason: 'Absent',
        confirmedDate: b.session.sessionDate,
        confirmedTime: to12h(istTime(b.session.startAt)),
        confirmedLocation: b.session.center.name,
        confirmedCoach: b.session.batch.name,
        status: 'Scheduled',
      }));

    return { compensationSlots, compensationRequests: [...waiting, ...inSlots, ...inClasses], coaches: [] };
  }, [slotsQuery.data, creditsQuery.data, bookingsQuery.data, kidsQuery.data]);

  const run = async (call, message) => {
    try {
      await call();
      addToast(message, 'success');
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false, error: error.message };
    } finally {
      await qc.invalidateQueries({ queryKey: ['compensation'] });
    }
  };

  return {
    data,
    locationNames: centers.map((c) => c.name),
    programNames: programs.map((p) => p.name),
    loadError: slotsQuery.error || creditsQuery.error || centersQuery.error || null,
    createCompensationSlot: (form) =>
      run(async () => {
        const startTime = to24h(form.startTime);
        const endTime = to24h(form.endTime);
        if (!startTime || !endTime) throw new Error('Enter the times like "8:00 AM".');
        await createSlot({
          centerId: centers.find((c) => c.name === form.location)?.id,
          programId: programs.find((p) => p.name === form.program)?.id,
          batchLabel: form.batch,
          date: form.date,
          startTime,
          endTime,
          capacity: form.maxCapacity,
        });
      }, 'Compensation slot created.'),
    allocateCompensationSlot: ({ requestId, slotId, adminNotes }) => {
      const request = data.compensationRequests.find((r) => r.id === requestId);
      const slot = data.compensationSlots.find((s) => s.id === slotId);
      return run(() => allocateSlot(slot.uuid, { childId: request.childUuid, note: adminNotes?.trim() || undefined }), `${request.childName} placed in the slot.`);
    },
    deleteCompensationSlot: (id) => {
      const slot = data.compensationSlots.find((s) => s.id === id);
      if (!window.confirm(`Cancel the slot on ${slot.date}? ${slot.enrolledChildren.length} kid(s) get their credit back.`)) return undefined;
      return run(() => cancelSlot(slot.uuid, { confirm: true, reason: 'Slot removed by the Admin' }), 'Slot cancelled.');
    },
  };
}
