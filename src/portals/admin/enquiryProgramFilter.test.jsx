// The Add Enquiry form end to end: the date of birth gives the age, and only programs for that age at that location show.
import { act, cleanup, configure, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
// Its own query, tested apart: here it shows what it was given and picks one class.
vi.mock('../../features/enquiries/DemoClassPicker', () => ({
  default: ({ date, time, disabled, onChange }) => <button type="button" disabled={disabled} onClick={() => onChange({ demoDate: '2027-01-12', demoTime: '17:00' })}>{`demo ${date} ${time}`}</button>,
}));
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
  expect(screen.queryByText('Enrol Kid')).toBeNull(); // kids are converted on the Demo page
  expect(screen.getAllByRole('button', { name: 'Move to Demo' }).length).toBeGreaterThan(1); // on the row and in the details
  api.enquiries = [];
});

describe('editing an enquiry', () => {
  const lead = { id: 'e1', code: 'ENQ-0001', childName: 'Sasi', parentName: 'Kaviya', phone: '+91 98400 11199', childAge: 5, dob: '', gender: '', email: '', source: 'Website', center: 'KK Nagar', centerId: 'kk', interestedProgram: 'Gamers', programId: 'g', stage: 'New', enquiryDate: '2026-12-26', notes: '', demoId: null, trialDate: '-', demoTime: '' };
  const openEdit = async (enquiry, demos = []) => {
    Object.assign(api, { enquiries: [enquiry], demos, saveEnquiry: vi.fn(async () => enquiry), scheduleDemo: vi.fn(async () => ({ success: true })), reschedule: vi.fn(async () => ({ success: true })) });
    render(<EnquiryManagement />);
    fireEvent.click(await screen.findByText('Kaviya'));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Enquiry' }));
  };
  const save = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Update Enquiry' })); });
  const demo = { id: 'd1', enquiryId: 'e1', programId: 'g', status: 'Scheduled', demoDate: '2027-01-08', demoTime: '17:50' };
  const booked = { ...lead, demoId: 'd1', trialDate: '2027-01-08', demoTime: '17:50' };
  afterEach(() => { api.enquiries = []; api.demos = []; crm.addToast.mockClear(); });

  it('an enquiry without a demo can get one', async () => {
    await openEdit(lead);
    fireEvent.click(screen.getByText(/^demo/));
    await save();
    expect(api.scheduleDemo).toHaveBeenCalledWith(lead, expect.objectContaining({ demoDate: '2027-01-12', demoTime: '17:00', program: 'Gamers' }));
    expect(api.reschedule).not.toHaveBeenCalled();
  });

  it('shows the booked demo and leaves it alone when only other details change', async () => {
    await openEdit(booked, [demo]);
    expect(screen.getByText('demo 2027-01-08 17:50')).toBeTruthy();
    await save();
    expect(api.saveEnquiry).toHaveBeenCalledTimes(1);
    expect(api.reschedule).not.toHaveBeenCalled();
    expect(api.scheduleDemo).not.toHaveBeenCalled();
  });

  it('moves the booked demo to the new class', async () => {
    await openEdit(booked, [demo]);
    fireEvent.click(screen.getByText(/^demo/));
    await save();
    expect(api.reschedule).toHaveBeenCalledWith(expect.objectContaining({ id: 'd1', programId: 'g' }), expect.objectContaining({ demoDate: '2027-01-12', demoTime: '17:00' }));
  });

  it('asks for a new class when the location of a booked demo changes', async () => {
    await openEdit(booked, [demo]);
    const location = field('Academy Location *');
    fireEvent.change(location, { target: { value: [...location.options].find((o) => /mahalingapuram/i.test(o.text)).value } });
    await save();
    expect(api.saveEnquiry).not.toHaveBeenCalled();
    expect(crm.addToast).toHaveBeenCalledWith('A demo is booked for this enquiry. Pick its new program, date and time.', 'error');
  });
});
