import { describe, expect, it } from 'vitest';
import { historyOf } from './StudentProfileView';

const TODAY = '2026-12-27';
const plan = (over) => ({ id: 'a', program: 'Gamers', plan: 'Monthly', status: 'Active', termNo: 1, activatedOn: '2026-11-10', startDate: '2026-11-12', endDate: '2026-12-11', withdrawnOn: null, ...over });
const pay = (id, paidOn, status = 'PAID') => ({ id, status, amountInr: 3000, paidOn, periodFrom: '2026-11', periodTo: '2026-11' });
const demo = (over) => ({ id: 'd', bookedOn: '2026-11-03', date: '2026-11-08', time: '5:00 PM', place: 'KK Nagar', program: 'Gamers', status: 'ATTENDED', ...over });
const lines = (input) => historyOf({ enrollments: [], payments: [], ...input }, TODAY).map((h) => `${h.date} ${h.title.split(':')[0]}`);

describe('historyOf', () => {
  it('shows the whole journey one by one, oldest first', () => {
    expect(lines({
      enquiry: { code: 'ENQ-1', date: '2026-11-02', demos: [demo()] },
      payments: [pay('p2', '2026-12-10'), pay('p1', '2026-11-10')],
      enrollments: [plan({ id: 'b', termNo: 2, activatedOn: '2026-12-10', startDate: '2026-12-12', endDate: '2027-01-11' }), plan()],
    })).toEqual([
      '2026-11-02 Enquiry', '2026-11-03 Moved to demo', '2026-11-08 Demo attended', '2026-11-10 Payment received', '2026-11-10 Joined',
      '2026-12-10 Payment received', '2026-12-10 Plan renewed', '2026-12-11 Plan completed',
    ]);
  });

  it('a kid who left early shows the day they left, not a completed plan', () => {
    expect(lines({ enrollments: [plan({ status: 'Withdrawn', withdrawnOn: '2026-11-20' })] })).toEqual(['2026-11-10 Joined', '2026-11-20 Withdrawn']);
  });

  it('leaves out an unpaid plan, a demo still to come and the last day of a running plan', () => {
    expect(lines({
      enquiry: { code: 'ENQ-1', date: '2026-12-26', demos: [demo({ bookedOn: '2026-12-26', date: '2027-01-02', status: 'BOOKED' })] },
      enrollments: [plan({ endDate: TODAY }), plan({ id: 'c', status: 'Pending Payment' })],
    })).toEqual(['2026-11-10 Joined', '2026-12-26 Enquiry', '2026-12-26 Moved to demo']);
  });

  it('a missed demo and a second booking are both shown', () => {
    expect(lines({ enquiry: { code: 'ENQ-1', date: '2026-11-02', demos: [demo({ status: 'NO_SHOW' }), demo({ id: 'e', bookedOn: '2026-11-09', date: '2026-11-15' })] } }))
      .toEqual(['2026-11-02 Enquiry', '2026-11-03 Moved to demo', '2026-11-08 Demo missed', '2026-11-09 Demo booked again', '2026-11-15 Demo attended']);
  });
});
