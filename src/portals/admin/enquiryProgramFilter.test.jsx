// The Add Enquiry form end to end: the date of birth gives the age, and only programs for that age at that location show.
import { cleanup, configure, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import EnquiryManagement from './EnquiryManagement';

configure({ asyncUtilTimeout: 10_000 });
const centers = [{ id: 'kk', name: 'KK Nagar' }, { id: 'mp', name: 'Mahalingapuram' }];
const programs = [
  { id: 'g', name: 'Gamers', minAgeMonths: 48, maxAgeMonths: 72, centerIds: ['kk'] },
  { id: 't', name: 'Teamers', minAgeMonths: 48, maxAgeMonths: 72, centerIds: ['mp'] },
  { id: 'n', name: 'Nurture', minAgeMonths: 12, maxAgeMonths: 24, centerIds: [] },
];
const api = { enquiries: [], demos: [], batches: [], coaches: [], error: null, centers, programs };
const crm = { data: { locations: [] }, addToast: vi.fn(), setCurrentView: vi.fn(), setFocusedRecord: vi.fn(), navigateToPersonRecord: vi.fn() };
const noActivities = { activities: [] };
vi.mock('../../features/enquiries/useEnquiryApi', () => ({ useEnquiryApi: () => api, useLeadActivities: () => noActivities }));
vi.mock('../../context/CrmContext', () => ({ useCrm: () => crm }));
vi.mock('../../components/common/PageHeader', () => ({ default: ({ actions }) => <div>{actions}</div> }));
vi.mock('../../components/common/AppSelect', () => ({ default: ({ children, ...props }) => <select {...props}>{children}</select> }));
vi.mock('../../components/common/DateTimeInputs', async (original) => ({ ...(await original()), DateInput: ({ value, onChange }) => <input data-testid="dob" value={value} onChange={onChange} /> }));
vi.mock('../../features/enquiries/DemoClassPicker', () => ({ default: () => null })); // its own query; tested apart
afterEach(cleanup);

const field = (label) => screen.getByText(label, { selector: 'label' }).parentElement.querySelector('select, input');
const offered = () => [...field('Sports Program').options].map((o) => o.text);

it('works out the age and offers only matching programs', async () => {
  render(<EnquiryManagement />);
  fireEvent.click((await screen.findAllByRole('button', { name: 'New Enquiry' }))[0]);
  expect(screen.queryAllByRole('checkbox')).toHaveLength(0); // no WhatsApp consent boxes here
  expect(field('Sports Program').value).toBe('');
  expect(field('Academy Location *').value).toBe('');
  fireEvent.change(field('Date of Birth'), { target: { value: `${new Date().getFullYear() - 5}-01-01` } });
  expect(field('Age (Years)').value).toBe('5');
  expect(field('Age (Years)').readOnly).toBe(true);
  expect(offered()).toEqual(['Select program', 'Gamers', 'Teamers']);
  fireEvent.change(field('Sports Program'), { target: { value: 'Gamers' } });
  const location = field('Academy Location *');
  fireEvent.change(location, { target: { value: [...location.options].find((o) => /mahalingapuram/i.test(o.text)).value } });
  expect(offered()).toEqual(['Select program', 'Teamers']);
  expect(field('Sports Program').value).toBe('');
});

it('opens the details from anywhere on the row, but not from its button', async () => {
  api.enquiries = [{ id: 'e1', code: 'ENQ-0001', childName: 'Sasi', parentName: 'Kaviya', phone: '+91 98400 11199', childAge: 4, center: 'KK NAGAR', interestedProgram: '', stage: 'New', resolvedStatus: 'New', enquiryDate: '2026-12-26', notes: '' }];
  render(<EnquiryManagement />);
  const details = () => screen.queryByText('Kid Journey Details: ENQ-0001');
  const cell = await screen.findByText('Kaviya');
  fireEvent.click(screen.getByRole('button', { name: 'Move to Demo' }));
  expect(details()).toBeNull();
  fireEvent.click(cell);
  expect(details()).toBeTruthy();
  expect(screen.queryByText('Enroll Kid')).toBeNull(); // kids are converted on the Demo page
  expect(screen.getAllByRole('button', { name: 'Move to Demo' }).length).toBeGreaterThan(1); // on the row and in the details
  api.enquiries = [];
});
