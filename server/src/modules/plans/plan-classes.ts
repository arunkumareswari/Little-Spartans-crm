/** A plan's own classes, and the most missed classes it lets a kid make up (K-27, CP-13). */
export function planClasses(plan: { paidWeeks: number; extraWeeks: number; compensationAllowed: boolean }, classesPerWeek: number): { classes: number; compensation: number } {
  return { classes: plan.paidWeeks * classesPerWeek, compensation: plan.compensationAllowed ? plan.extraWeeks * classesPerWeek : 0 };
}
