import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WhatsAppTemplateMapping from './WhatsAppTemplateMapping';
import { saveTemplateMapping } from '../../services/whatsapp';

vi.mock('../../services/whatsapp', () => ({ saveTemplateMapping: vi.fn() }));
vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ addToast: vi.fn() }) }));
afterEach(cleanup);

const template = { name: 'fee_due', language: 'en', body: 'Hi {{1}}, {{2}}', paramCount: 2, params: [{ source: 'parent_name' }, { source: 'kid_name' }] };

describe('WhatsAppTemplateMapping', () => {
  it('starts with the saved values and saves them for this template', async () => {
    saveTemplateMapping.mockResolvedValue([]);
    const onSaved = vi.fn();
    render(<WhatsAppTemplateMapping template={template} onClose={() => {}} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save values' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith([]));
    expect(saveTemplateMapping).toHaveBeenCalledWith({ name: 'fee_due', language: 'en', params: template.params });
  });

  it('shows the message on the phone as values are picked, and saves only when all are picked', () => {
    render(<WhatsAppTemplateMapping template={{ ...template, params: [] }} onClose={() => {}} onSaved={() => {}} />);
    const save = screen.getByRole('button', { name: 'Save values' });
    expect(screen.getByText('Hi {{1}}, {{2}}')).toBeTruthy();
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Value for {{1}}', { selector: 'select' }), { target: { value: 'parent_name' } });
    expect(screen.getByText('Hi Priya, {{2}}')).toBeTruthy();
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Value for {{2}}', { selector: 'select' }), { target: { value: 'kid_name' } });
    expect(screen.getByText('Hi Priya, Arjun')).toBeTruthy();
    expect(save.disabled).toBe(false);
  });

  it('says what each value of our own templates is, with an example, and has it picked already', async () => {
    saveTemplateMapping.mockResolvedValue([]);
    const body = "Hi {{1}}, we received Rs {{2}} for {{3}}'s {{4}} on {{5}}. Your receipt number is {{6}}.";
    render(<WhatsAppTemplateMapping template={{ name: 'fee_received', language: 'en', body, paramCount: 6, params: [] }} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.getAllByText(/^Ex: /).map((e) => e.parentElement.textContent)).toEqual([
      'Parent nameEx: Priya', 'Amount paidEx: 3,000', 'Kid nameEx: Arjun', 'Paid for (plan)Ex: Monthly Plan', 'Paid onEx: 5 Jan', 'Receipt numberEx: LS-RCPT-2627-0042',
    ]);
    expect(screen.getByText("Hi Priya, we received Rs 3,000 for Arjun's Monthly Plan on 5 Jan. Your receipt number is LS-RCPT-2627-0042.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save values' }));
    await waitFor(() => expect(saveTemplateMapping).toHaveBeenLastCalledWith(expect.objectContaining({
      params: ['parent_name', 'amount_paid', 'kid_name', 'paid_for', 'paid_on', 'receipt_no'].map((source) => ({ source })),
    })));
  });

  it('another template shows the example of what was picked', () => {
    render(<WhatsAppTemplateMapping template={{ ...template, name: 'other', params: [] }} onClose={() => {}} onSaved={() => {}} />);
    expect(screen.queryByText(/^Ex: /)).toBeNull();
    fireEvent.change(screen.getByLabelText('Value for {{2}}', { selector: 'select' }), { target: { value: 'location' } });
    expect(screen.getByText('Ex: KK Nagar')).toBeTruthy();
  });
});
