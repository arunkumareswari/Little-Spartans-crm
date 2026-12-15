import { describe, it, expect } from 'vitest';
import { demoRef, toUiDemo } from './enquiryAdapter';

const apiDemo = { id: 'd1', code: 'DEMO-0003', leadId: 'l1', status: 'BOOKED', childAgeMonths: 48, childName: 'Aarav', parentName: 'Priya', phoneE164: '+919876543210', centerName: 'KK Nagar', programName: 'Movers', demoDate: '2026-12-18', startTime: '17:00', rescheduleCount: 0 };

describe('the id staff see for a demo', () => {
  it('is the enquiry id, not the demo code', () => {
    const ui = toUiDemo(apiDemo, { code: 'ENQ-0004', stage: 'DEMO_REQUESTED' });
    expect(ui.displayId).toBe('ENQ-0004');
    expect(demoRef(ui)).toBe('ENQ-0004');
  });

  it('adds the demo number only when the child has had more than one demo', () => {
    const ui = toUiDemo(apiDemo, { code: 'ENQ-0004', stage: 'DEMO_REQUESTED' });
    expect(demoRef({ ...ui, demoNo: 2, demoCount: 2 })).toBe('ENQ-0004 · Demo 2');
  });

  it('falls back to the demo code only when the enquiry is unknown', () => {
    expect(demoRef(toUiDemo(apiDemo, null))).toBe('DEMO-0003');
  });
});
