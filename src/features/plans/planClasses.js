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

/** The most missed classes a plan lets a kid make up: the classes in its extra weeks. */
export const compensationMax = (plan, program) =>
  plan.compensationAllowed === false ? 0 : (plan.extraWeeks || 0) * (program.sessionsPerWeek || 2);

/** "24 classes (+ up to 2 compensation)", or "8 classes" when the plan has no compensation. */
export function classCountText(plan, program) {
  const count = plan.paidWeeks * (program.sessionsPerWeek || 2);
  const extra = compensationMax(plan, program);
  return `${count} ${count === 1 ? 'class' : 'classes'}${extra > 0 ? ` (+ up to ${extra} compensation)` : ''}`;
}
