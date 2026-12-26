import { cleanup, configure, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { listAllDemos } from '../../services/demos';
import SuperCoachDemosTab from './SuperCoachDemosTab';

configure({ asyncUtilTimeout: 10_000 });
vi.mock('../../services/demos');
vi.mock('../../components/common/AppSelect', () => ({ default: ({ children, ...props }) => <select {...props}>{children}</select> }));
afterEach(cleanup);

const demo = (id, over) => ({ id, childName: id, parentName: 'P', childAgeMonths: 60, programName: 'Gamers', centerName: 'KK Nagar', demoDate: '2099-01-05', startTime: '17:00', status: 'BOOKED', coachName: null, classCoaches: [], ...over });

it('lists the demos with every class coach, by day and location', async () => {
  listAllDemos.mockResolvedValue([
    demo('Asha', { classCoaches: [{ id: '1', fullName: 'Hanif' }, { id: '2', fullName: 'Jayasri' }, { id: '3', fullName: 'Pugazh' }] }),
    demo('Ravi', { centerName: 'Kilpauk' }),
    demo('Mani', { demoDate: '2020-01-05' }),
  ]);
  render(<QueryClientProvider client={new QueryClient()}><SuperCoachDemosTab /></QueryClientProvider>);
  expect(await screen.findByText('Hanif, Jayasri, Pugazh')).toBeTruthy();
  expect(screen.getByText('Coach not assigned')).toBeTruthy();
  expect(screen.queryByText('Mani')).toBeNull();
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Kilpauk' } });
  expect(screen.queryByText('Asha')).toBeNull();
  fireEvent.change(screen.getByLabelText('Location'), { target: { value: '' } });
  fireEvent.change(screen.getByLabelText('Demo days'), { target: { value: 'past' } });
  expect(screen.getByText('Mani')).toBeTruthy();
  expect(screen.getByText('Not marked')).toBeTruthy(); // its day is over and no coach marked it
});
