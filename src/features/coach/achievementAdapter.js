// Achievements from the API in the shape the coach and Super Coach screens read.
const SUBMISSION_STATUS = { SUBMITTED: 'Pending', CONFIRMED: 'Approved', RETURNED: 'Returned', REJECTED: 'Rejected' };
const AUDIT_LABEL = { CONFIRMED: 'Approved & Verified', RETURNED: 'Returned for Correction', REJECTED: 'Rejected' };

const stamp = (value) =>
  value ? new Date(value).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }) : '';
const day = (value) => (value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Kolkata' }) : undefined);

/** A pathway badge as the badge cards read it. */
export const toPathwayBadge = (b) => ({
  badgeId: b.id, name: b.name, category: b.category, description: b.description || '', iconType: b.iconType, status: b.state.toLowerCase(), progress: b.progressPct,
  whatChildDid: b.demonstrates, rubricCriteria: b.rubricCriteria, completedDate: day(b.completedAt), completedDateShort: b.completedAt ? new Date(b.completedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' }) : undefined,
});

/** A submission as the pipeline lists read it. */
export const toSubmission = (a) => ({
  id: a.id, type: a.kind.toLowerCase(), apiStatus: a.status, status: SUBMISSION_STATUS[a.status],
  badgeName: a.kind === 'BADGE' ? a.item.name : undefined, milestoneTitle: a.kind === 'MILESTONE' ? a.item.name : undefined, category: a.item.category,
  childId: a.child.code, childUuid: a.child.id, childName: a.child.name, program: a.batch.programName, batch: a.batch.name, location: a.batch.centerName,
  coachName: a.coach.name, sessionDate: a.sessionDate, submittedAt: a.submittedAt, evidenceNotes: a.evidenceNotes || '', whatChildDemonstrated: a.demonstrated,
  reviewNotes: a.reviewNote || '', reviewedBy: a.reviewedByName || '', reviewedAt: a.reviewedAt,
  auditTrail: [
    ...(a.reviewedAt ? [{ action: AUDIT_LABEL[a.status] || 'Reviewed', performer: `${a.reviewedByName || 'Super Coach'} (Super Coach)`, timestamp: stamp(a.reviewedAt), note: a.reviewNote || '' }] : []),
    { action: 'Submission Created', performer: `${a.coach.name} (Coach)`, timestamp: stamp(a.submittedAt), note: 'Submitted for Super Coach verification.' },
  ],
});
