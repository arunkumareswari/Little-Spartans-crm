// The parents' enquiry form offers only the programs for the kid's age at the chosen centre.
import { cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PublicEnquiryPage from './PublicEnquiryPage';
import { fetchPublicCenters, fetchPublicPrograms, submitEnquiry } from '../../services/publicEnquiry';

configure({ asyncUtilTimeout: 10_000 });
vi.mock('../../services/publicEnquiry');
// Plain controls: the test is about which options are offered.
vi.mock('../common/AppSelect', () => ({ default: ({ children, ...props }) => <select {...props}>{children}</select> }));
vi.mock('../common/DateTimeInputs', () => ({ DateInput: (props) => <input {...props} /> }));

const year = new Date().getFullYear();
const options = () => [...screen.getByLabelText('Program').options].map((o) => o.text);

beforeEach(() => {
  fetchPublicCenters.mockResolvedValue([{ id: 'kk', name: 'KK Nagar' }, { id: 'kp', name: 'Kilpauk' }]);
  fetchPublicPrograms.mockResolvedValue([
    { id: 'g', name: 'Gamers', minAgeMonths: 48, maxAgeMonths: 72, centerIds: ['kk'] },
    { id: 'l', name: 'Graspers', minAgeMonths: 12, maxAgeMonths: 36, centerIds: ['kp'] },
    { id: 'f', name: 'Flippers', minAgeMonths: 48, maxAgeMonths: 180, centerIds: [] },
  ]);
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
  expect(await screen.findByText(/Gamers is not for this age or centre/)).toBeTruthy();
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
