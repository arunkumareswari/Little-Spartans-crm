import { describe, expect, it } from 'vitest';
import { calculateDemoMetrics } from '../../services/demoService';
import { toUiDemo } from './enquiryAdapter';

describe('demo conversion', () => {
  it('counts one enrolled enquiry once, whether it shows on the demo, the enquiry or both', () => {
    const demos = [{ id: 'd1', enquiryId: 'l1', convertedToStudent: true }, { id: 'd2', enquiryId: 'l2' }];
    const metrics = calculateDemoMetrics([{ id: 'l1', stage: 'Enrolled' }, { id: 'l2', stage: 'New' }], demos);
    expect(metrics.studentConversions).toBe(1);
    expect(metrics.conversionRate).toBe(50);
  });

  it('reads "Not Converted" for a missed demo whose enquiry was closed', () => {
    const demo = { id: 'd1', leadId: 'l1', status: 'NO_SHOW', centerName: 'KK Nagar' };
    expect(toUiDemo(demo, { id: 'l1', stage: 'CLOSED' }).conversionStatus).toBe('Not Converted');
    expect(toUiDemo(demo, { id: 'l1', stage: 'DEMO_NO_SHOW' }).conversionStatus).toBe('Demo Absent');
  });
});
