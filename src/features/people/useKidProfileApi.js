// API data for the tabs of the student profile page, under the field names the page already reads.
import { useQuery } from '@tanstack/react-query';
import { listAttendance } from '../../services/attendance';
import { listCredits } from '../../services/compensation';
import { listEvaluations } from '../../services/evaluations';
import { getKid } from '../../services/kids';
import { splitBatchName } from './kidAdapter';
import { getLead } from '../../services/leads';
import { istDate } from '../enquiries/enquiryAdapter';
import { listAllBatches } from '../../services/batches';
import { to12h } from '../programs/batchPageAdapter';

const PHASE = { PENDING: 'Pending Payment', UPCOMING: 'Upcoming', RUNNING: 'Active', ENDED: 'Ended', WITHDRAWN: 'Withdrawn' };


export function useKidProfileApi(kidId) {
  const detail = useQuery({ queryKey: ['kids', 'detail', kidId], queryFn: () => getKid(kidId), enabled: Boolean(kidId) });
  const attendance = useQuery({ queryKey: ['kids', 'attendance', kidId], queryFn: () => listAttendance({ childId: kidId }), enabled: Boolean(kidId) });
  // Classes the kid may still make up: earned by an absence and not used yet.
  const credits = useQuery({ queryKey: ['kids', 'credits', kidId], queryFn: () => listCredits({ childId: kidId, status: 'AVAILABLE' }), enabled: Boolean(kidId) });
  const evaluations = useQuery({ queryKey: ['kids', 'evaluations', kidId], queryFn: () => listEvaluations({ childId: kidId }), enabled: Boolean(kidId) });

  // The batch's days, time and regular coaches.
  const batches = useQuery({ queryKey: ['kids', 'batches'], queryFn: listAllBatches, enabled: Boolean(kidId), staleTime: 60_000 });
  const batchById = new Map((batches.data || []).map((b) => [b.id, b]));

  // The enquiry the kid came from, with its demos; a kid who joined directly has none.
  const leadId = detail.data?.lead?.id;
  const lead = useQuery({ queryKey: ['kids', 'lead', leadId], queryFn: () => getLead(leadId), enabled: Boolean(leadId) });

  return {
    loadError: detail.error || attendance.error || credits.error || evaluations.error || lead.error || null,
    enquiry: lead.data
      ? {
          code: lead.data.code,
          date: istDate(lead.data.createdAt),
          demos: [...lead.data.demos]
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            .map((d) => ({ id: d.id, bookedOn: istDate(d.createdAt), date: d.demoDate, time: to12h(d.startTime), place: d.centerName, program: d.programName, status: d.status })),
        }
      : null,
    attendance: (attendance.data || []).map((a) => ({
      id: a.id,
      status: a.status === 'PRESENT' ? 'Present' : 'Absent',
      approvalStatus: a.approvalStatus === 'APPROVED' ? 'Approved' : a.approvalStatus === 'REJECTED' ? 'Rejected' : 'Pending Admin Approval',
      date: a.session.sessionDate,
      batchName: a.session.batch.name,
      program: a.session.program.name,
      location: a.session.center.name,
    })),
    compensationsLeft: (credits.data || []).length,
    // What the coach has sent in; a draft or one sent back is still the coach's own work.
    evaluations: (evaluations.data || [])
      .filter((e) => e.status === 'SUBMITTED' || e.status === 'CONFIRMED')
      .map((e) => ({
        id: e.id,
        period: e.period.replace(/^(\d{4})-(Q\d)$/, '$2 $1'),
        program: e.batch.programName,
        coach: e.coach.name,
        confirmed: e.status === 'CONFIRMED',
        overall: e.overall,
        scores: e.scores.map((s) => ({ id: s.skillId, skill: s.skillName, rating: s.finalRating ?? s.coachRating })),
        notes: [['Strengths', e.strengths], ['To improve', e.improvementAreas], ['Next focus', e.nextSessionFocus], ['Coach notes', e.coachObservation]].filter(([, text]) => text),
      })),
    loading: detail.isLoading,
    enrollments: (detail.data?.enrolments || []).map((e) => ({
      paid: Boolean(e.paid),
      id: e.id,
      program: e.program.name,
      programId: e.program.id,
      planId: e.plan?.id || '',
      plan: e.plan?.name || '',
      center: e.center.name,
      startDate: e.startDate,
      endDate: e.dueDate || e.endDate,
      classesEnd: e.classesEnd || e.endDate,
      version: e.version,
      termNo: e.termNo,
      activatedOn: istDate(e.activatedAt),
      withdrawnOn: e.withdrawnOn,
      // Not renewed and no later enrolment in the same program.
      canRenew: (e.phase === 'ENDED' || e.phase === 'RUNNING') && !e.renewedById && !(detail.data.enrolments.some((o) => o.program.id === e.program.id && o.phase !== 'WITHDRAWN' && o.startDate > e.startDate)),
      // Every plan withdrawn: the latest one offers a fresh enrolment for the same kid.
      canEnrolAgain: e.phase === 'WITHDRAWN' && detail.data.enrolments.every((o) => o.phase === 'WITHDRAWN' && o.startDate <= e.startDate),
      status: PHASE[e.phase] || e.phase,
      totalSessions: e.sessionsTotal,
      compensationMax: e.compensationMax,
      completedSessions: e.sessionsLeft === null ? null : e.sessionsTotal - e.sessionsLeft,
      sessionsLeft: e.sessionsLeft,
      ...(() => {
        const b = batchById.get(e.batch.id);
        if (!b) return { batch: e.batch.name, days: '', time: '', coaches: [] };
        const { name, days } = splitBatchName(e.batch.name, b.daysOfWeek);
        return {
          batch: name, // without the days, which have their own place
          days,
          time: `${to12h(b.startTime)} - ${to12h(b.endTime)}`,
          coaches: [b.defaultCoach?.name, b.defaultCoach2?.name].filter(Boolean),
        };
      })(),
    })),
  };
}
