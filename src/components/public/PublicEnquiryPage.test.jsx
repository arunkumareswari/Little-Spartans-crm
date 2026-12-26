// The parents' enquiry form offers only the programs for the kid's age at the chosen centre.
import { cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PublicEnquiryPage from './PublicEnquiryPage';
import { fetchClassTimes, fetchPublicCenters, fetchPublicPrograms, submitEnquiry } from '../../services/publicEnquiry';

configure({ asyncUtilTimeout: 10_000 });
vi.mock('../../services/publicEnquiry');
// Plain controls: the test is about which options are offered.
vi.mock('../common/AppSelect', () => ({ default: ({ children, ...props }) => <select {...props}>{children}</select> }));
vi.mock('../common/DateTimeInputs', async (original) => ({ ...(await original()), DateInput: (props) => <input {...props} /> }));

const year = new Date().getFullYear();
const options = () => [...screen.getByLabelText('Program').options].map((o) => o.text);

beforeEach(() => {
  fetchPublicCenters.mockResolvedValue([{ id: 'kk', name: 'KK Nagar' }, { id: 'kp', name: 'Kilpauk' }]);
  fetchPublicPrograms.mockResolvedValue([
    { id: 'g', name: 'Gamers', minAgeMonths: 48, maxAgeMonths: 72, centerIds: ['kk'] },
    { id: 'l', name: 'Graspers', minAgeMonths: 12, maxAgeMonths: 36, centerIds: ['kp'] },
    { id: 'f', name: 'Flippers', minAgeMonths: 48, maxAgeMonths: 180, centerIds: [] },
  ]);
  fetchClassTimes.mockResolvedValue([{ date: '2099-01-05', startTime: '17:00', endTime: '17:50' }]);
  submitEnquiry.mockResolvedValue({});
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('narrows the programs by date of birth and centre, and clears one that no longer fits', async () => {
  render(<PublicEnquiryPage />);
  await screen.findByText('Gamers');
  expect(options()).toEqual(['Not sure yet', 'Gamers', 'Graspers', 'Flippers']);
  fireEvent.change(screen.getByLabelText("Kid's date of birth"), { target: { value: `${year - 5}-01-01` } });
  expect(options()).toEqual(['Not sure yet', 'Gamers', 'Flippers']);
  fireEvent.change(screen.getByLabelText('Program'), { target: { value: 'g' } });
  fireEvent.change(screen.getByLabelText('Preferred centre'), { target: { value: 'kp' } });
  expect(options()).toEqual(['Not sure yet', 'Flippers']);
  expect(screen.getByLabelText('Program').value).toBe('');
  expect(screen.queryByText(/not for this age/)).toBeNull(); // cleared quietly: the list already shows only what fits
});

it('has no tick boxes: it sends without WhatsApp consent, and says what sending means', async () => {
  render(<PublicEnquiryPage />);
  await screen.findByText('Gamers');
  expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  expect(screen.getByText(/By sending this form, you agree/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Your name *'), { target: { value: 'Priya' } });
  fireEvent.change(screen.getByLabelText('Mobile number *'), { target: { value: '9840011199' } });
  fireEvent.click(screen.getByRole('button', { name: /Request a demo/ }));
  await waitFor(() => expect(submitEnquiry).toHaveBeenCalled());
  expect(submitEnquiry.mock.calls[0][0]).not.toHaveProperty('whatsappConsent');
});

it('offers only the class days and times, and sends the picked one', async () => {
  render(<PublicEnquiryPage />);
  await screen.findByText('Gamers');
  const day = () => screen.getByRole('button', { name: 'Select date' });
  expect(day().disabled).toBe(true);
  for (const [label, value] of [['Your name *', 'Priya'], ['Mobile number *', '9840011199'], ["Kid's name", 'Asha'], ["Kid's date of birth", `${year - 5}-01-01`], ['Preferred centre', 'kk'], ['Program', 'g']]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  expect(screen.getByLabelText('Age').value).toMatch(/^5 yrs/);
  await waitFor(() => expect(day().disabled).toBe(false));
  fireEvent.click(day());
  const calendar = screen.getByRole('dialog', { name: 'Pick a demo date' });
  const cell = (n) => [...calendar.querySelectorAll('button')].find((b) => b.textContent === String(n));
  expect(cell(6).disabled).toBe(true);
  fireEvent.click(cell(5));
  expect(screen.getByRole('button', { name: '5:00 PM' })).toBeTruthy(); // the only class that day: its time is filled in
  fireEvent.click(screen.getByRole('button', { name: /Request a demo/ }));
  await waitFor(() => expect(submitEnquiry.mock.calls[0][0]).toMatchObject({ demoDate: '2099-01-05', demoTime: '17:00', centerId: 'kk', programId: 'g' }));
  expect(await screen.findByText(/requested for .*5:00 PM/)).toBeTruthy();
});
