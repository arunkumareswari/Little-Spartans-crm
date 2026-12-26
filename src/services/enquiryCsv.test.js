import { expect, it } from 'vitest';
import { parseCSVLeads } from './enquiryFunnelService';

it('leaves empty what the file does not say, and asks for the location', () => {
  const { valid, errors } = parseCSVLeads('Kid Name,Parent Name,Phone,Program,Location,Age,Gender\nMani,Arun,9840011199,,KK NAGAR,,\nAsha,Priya,9840011198,Gamers,KK NAGAR,5,girl\nRavi,Kumar,9840011197,Gamers,,5,Male');
  expect(valid).toHaveLength(2);
  expect(valid[0]).toMatchObject({ childName: 'Mani', interestedProgram: '', center: 'KK NAGAR', childAge: '', gender: '' });
  expect(valid[1]).toMatchObject({ interestedProgram: 'Gamers', childAge: '5', gender: 'Female' });
  expect(errors).toEqual(['Row 4: Missing location for "Ravi"']);
});
