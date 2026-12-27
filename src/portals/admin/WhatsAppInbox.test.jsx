import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WhatsAppInbox from './WhatsAppInbox';
import { getChat, listChats, sendReply } from '../../services/whatsapp';

vi.mock('../../services/whatsapp', () => ({ listChats: vi.fn(), getChat: vi.fn(), sendReply: vi.fn() }));
vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ addToast: vi.fn() }) }));
afterEach(cleanup);
beforeEach(() => vi.clearAllMocks());

const now = new Date().toISOString();
const chat = (over = {}) => ({ id: 'c1', phoneE164: '+919840011111', parentName: 'Priya', leadName: null, kidNames: ['Asha'], lastInboundAt: now, lastAt: now, lastDirection: 'INBOUND', lastBody: 'Is Saturday ok?', lastTemplateName: null, replyUntil: new Date(Date.now() + 3_600_000).toISOString(), ...over });
const message = { id: 'm1', direction: 'INBOUND', body: 'Is Saturday ok?', status: 'RECEIVED', createdAt: now };
const show = (c) => {
  listChats.mockResolvedValue(c ? [c] : []);
  getChat.mockResolvedValue({ chat: c, messages: [message] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><WhatsAppInbox /></QueryClientProvider>);
};

describe('WhatsAppInbox', () => {
  it('says so when nobody has written yet', async () => {
    show(null);
    expect(await screen.findByText(/No messages yet/)).toBeTruthy();
  });

  it('shows the parent and sends a reply', async () => {
    sendReply.mockResolvedValue({ status: 'SENT' });
    show(chat());
    expect(await screen.findByText('Parent of Asha · +91 98400 11111')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Reply'), { target: { value: ' Yes ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(sendReply).toHaveBeenCalledWith('c1', 'Yes'));
    await waitFor(() => expect(screen.getByLabelText('Reply').value).toBe(''));
  });

  it('has no reply box once the 24 hours are over, and shows the number of someone we do not know', async () => {
    show(chat({ parentName: null, kidNames: [], replyUntil: new Date(Date.now() - 1000).toISOString() }));
    expect(await screen.findByText(/only within 24 hours/)).toBeTruthy();
    expect(screen.queryByLabelText('Reply')).toBeNull();
    expect(screen.getAllByText('+91 98400 11111').length).toBeGreaterThan(0);
  });
});
