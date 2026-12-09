import { describe, expect, it } from 'vitest';
import { toSubmission } from './achievementAdapter';

const achievement = (over = {}) => ({
  id: 'a1', kind: 'BADGE', status: 'SUBMITTED',
  child: { id: 'c1', code: 'LS-2026-0001', name: 'Aarav' },
  batch: { id: 'b1', name: 'Movers KK Evening', centerName: 'KK Nagar', programName: 'Movers' },
  coach: { id: 'co1', name: 'Ravi Kumar' },
  item: { id: 'i1', name: 'Jumping', category: 'Locomotor', iconType: 'rabbit' },
  sessionDate: '2026-12-08', evidenceNotes: null, demonstrated: ['Soft landing'],
  submittedAt: '2026-12-08T10:00:00.000Z', reviewedAt: null, reviewedByName: null, reviewNote: null,
  ...over,
});

describe('toSubmission', () => {
  it('keeps the illustration key so Evaluation Review draws the right badge', () => {
    expect(toSubmission(achievement())).toMatchObject({ type: 'badge', badgeName: 'Jumping', iconType: 'rabbit', status: 'Pending' });
  });

  it('maps a returned milestone with its reviewer to the audit trail', () => {
    const s = toSubmission(achievement({ kind: 'MILESTONE', status: 'RETURNED', reviewedAt: '2026-12-09T05:00:00.000Z', reviewedByName: 'Anu', reviewNote: 'Add a video' }));
    expect(s).toMatchObject({ type: 'milestone', milestoneTitle: 'Jumping', status: 'Returned', reviewNotes: 'Add a video' });
    expect(s.auditTrail[0]).toMatchObject({ action: 'Returned for Correction', performer: 'Anu (Super Coach)' });
  });
});
