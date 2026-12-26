// How many classes a plan gives in a program. The server has the last word (enrolment.service.ts, K-27).

/** The active plans the program offers; a program with no list offers every plan. */
export const plansFor = (program, plans) =>
  plans.filter((p) => p.status === 'ACTIVE' && (!program.planIds?.length || program.planIds.includes(p.id)));

/** What the payment form starts with for a pack: its plan, and the months from its first to its last class. */
export const packPayment = (pack) => ({
  programId: pack.program.id,
  planId: pack.plan?.id || '',
  periodFrom: pack.startDate.slice(0, 7),
  periodTo: pack.endDate.slice(0, 7),
});

/** "24 + 2 free = 26 classes", or "8 classes" when the plan has no free weeks. */
export function classCountText(plan, program) {
  const perWeek = program.sessionsPerWeek || 2;
  const paid = plan.paidWeeks * perWeek;
  const free = (plan.extraWeeks || 0) * perWeek;
  return free > 0 ? `${paid} + ${free} free = ${paid + free} classes` : `${paid} ${paid === 1 ? 'class' : 'classes'}`;
}
