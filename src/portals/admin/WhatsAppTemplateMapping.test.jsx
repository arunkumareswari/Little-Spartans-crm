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
});
