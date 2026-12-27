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
const chat = (over = {}) => ({ id: 'c1', phoneE164: '+919840011111', parentName: 'Priya', leadName: null, profileName: null, lastStatus: 'RECEIVED', kidNames: ['Asha'], lastInboundAt: now, lastAt: now, lastDirection: 'INBOUND', lastBody: 'Is Saturday ok?', lastTemplateName: null, replyUntil: new Date(Date.now() + 3_600_000).toISOString(), ...over });
const message = { id: 'm1', direction: 'INBOUND', body: 'Is Saturday ok?', status: 'RECEIVED', createdAt: now };
const show = (c, messages = [message]) => {
  listChats.mockResolvedValue(c ? [c] : []);
  getChat.mockResolvedValue({ chat: c, messages });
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

  it('sends on Enter, and Shift + Enter only adds a line', async () => {
    sendReply.mockResolvedValue({ status: 'SENT' });
    show(chat());
    const box = await screen.findByLabelText('Reply');
    fireEvent.change(box, { target: { value: 'One\nTwo' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(sendReply).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(sendReply).toHaveBeenCalledWith('c1', 'One\nTwo'));
  });

  it('shows ticks on our messages, and the WhatsApp name of someone we do not know', async () => {
    const ours = (id, status) => ({ id, direction: 'OUTBOUND', body: id, status, createdAt: now });
    show(chat({ parentName: null, kidNames: [], profileName: 'Kavi Raj' }), [message, ours('a', 'SENT'), ours('b', 'DELIVERED'), ours('c', 'READ')]);
    expect(await screen.findByLabelText('Sent')).toBeTruthy();
    expect(screen.getByLabelText('Delivered')).toBeTruthy();
    expect(screen.getByLabelText('Read')).toBeTruthy();
    expect(screen.getAllByText('Kavi Raj')).toHaveLength(2);
    expect(screen.getByText('+91 98400 11111 · Not in Kids or Enquiries')).toBeTruthy();
  });

  it('has no reply box once the 24 hours are over, and shows the number of someone we do not know', async () => {
    show(chat({ parentName: null, kidNames: [], replyUntil: new Date(Date.now() - 1000).toISOString() }));
    expect(await screen.findByText(/only within 24 hours/)).toBeTruthy();
    expect(screen.queryByLabelText('Reply')).toBeNull();
    expect(screen.getAllByText('+91 98400 11111').length).toBeGreaterThan(0);
  });
});
