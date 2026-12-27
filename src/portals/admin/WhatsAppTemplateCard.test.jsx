import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WhatsAppTemplateCard from './WhatsAppTemplateCard';

vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ addToast: vi.fn() }) }));
afterEach(cleanup);
const template = { name: 'fee_due', language: 'en', category: 'UTILITY', body: 'Hi {{1}}, due {{2}}.', paramCount: 2, params: [], rejectedReason: null, unsupportedReason: null };

describe('WhatsAppTemplateCard', () => {
  it('shows the numbers until the values are set, then their names', () => {
    const onSetValues = vi.fn();
    const { rerender } = render(<WhatsAppTemplateCard template={template} onSetValues={onSetValues} />);
    expect(screen.getByText('{{1}}')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Set values' }));
    expect(onSetValues).toHaveBeenCalled();
    rerender(<WhatsAppTemplateCard template={{ ...template, params: [{ source: 'parent_name' }, { source: 'custom', text: 'soon' }] }} onSetValues={onSetValues} />);
    expect(screen.getByText('Parent name')).toBeTruthy();
    expect(screen.getByText('soon')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit values' })).toBeTruthy();
  });

  it('says why a template cannot be sent, with no values to set', () => {
    render(<WhatsAppTemplateCard template={{ ...template, unsupportedReason: 'It uses named values.' }} onSetValues={() => {}} />);
    expect(screen.getByText('Cannot be sent: It uses named values.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
