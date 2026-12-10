// Evaluation Review: locations come from the evaluations themselves (API), never from CrmContext or a fixed list.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import EvaluationReviewModule from './EvaluationReviewModule';

vi.mock('../../context/CrmContext', () => ({
  useCrm: () => ({ currentUser: { id: 'u-sc', name: 'Anita Rao', role: 'super_coach' }, currentPortal: 'super_coach', addToast: vi.fn() }),
}));

const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(() => json(200, { items: [], total: 0, page: 1, limit: 100 })));
});

describe('EvaluationReviewModule', () => {
  it('renders for a Super Coach with no CrmContext data', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><EvaluationReviewModule /></QueryClientProvider>);
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/evaluations'), expect.anything()));
    await act(async () => {});
    expect(screen.getAllByText(/All Locations/).length).toBeGreaterThan(0);
  });

  it('has no hard-coded centre list and reads no CrmContext data', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/portals/supercoach/EvaluationReviewModule.jsx'), 'utf8');
    expect(src).not.toMatch(/KK NAGAR|KILPAUK|MAHALINGAPURAM|data\.locations/);
    expect(src.match(/const \{([^}]*)\} = useCrm\(\);/)[1]).not.toMatch(/\bdata\b/);
  });
});
