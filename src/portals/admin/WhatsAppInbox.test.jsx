import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WhatsAppInbox from './WhatsAppInbox';
import { getChat, getChatValues, listChats, listTemplates, renameChat, sendReply, sendReplyFile, sendReplyTemplate } from '../../services/whatsapp';

vi.mock('../../services/whatsapp', () => ({ listChats: vi.fn(), renameChat: vi.fn(), getChat: vi.fn(), getChatValues: vi.fn(async () => []), sendReply: vi.fn(), sendReplyFile: vi.fn(), sendReplyTemplate: vi.fn(), listTemplates: vi.fn(), messageFileUrl: (id) => `/file/${id}` }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('../../context/CrmContext', () => ({ useCrm: () => ({ addToast: toast }) }));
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

  it('sends a PDF with a caption, and refuses a file WhatsApp does not take', async () => {
    sendReplyFile.mockResolvedValue({ status: 'QUEUED' });
    show(chat());
    const input = await screen.findByLabelText('File');
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.docx', { type: 'application/msword' })] } });
    expect(toast).toHaveBeenCalledWith(expect.stringContaining('PDF'), 'error');
    fireEvent.change(input, { target: { files: [new File(['%PDF-1'], 'Fees.pdf', { type: 'application/pdf' })] } });
    expect(screen.getByText('Fees.pdf')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Reply'), { target: { value: 'Fee list' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(sendReplyFile).toHaveBeenCalledWith('c1', { name: 'Fees.pdf', caption: 'Fee list', data: expect.stringMatching(/^data:application\/pdf;base64,/) }));
    await waitFor(() => expect(screen.queryByText('Fees.pdf')).toBeNull());
  });

  it('names a number that is not in Kids or Enquiries; a parent’s name is not edited here', async () => {
    const stranger = chat({ parentName: null, kidNames: [], profileName: 'Gayathri', contactName: null });
    renameChat.mockImplementation(async (id, name) => {
      listChats.mockResolvedValue([{ ...stranger, contactName: name }]);
      getChat.mockResolvedValue({ chat: { ...stranger, contactName: name }, messages: [message] });
    });
    show(stranger);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit name' }));
    const input = screen.getByLabelText('Contact name');
    expect(input.value).toBe('Gayathri');
    fireEvent.change(input, { target: { value: ' Gayathri - Avira amma ' } });
    fireEvent.submit(input.closest('form'));
    await waitFor(() => expect(screen.getAllByText('Gayathri - Avira amma')).toHaveLength(2));
    expect(renameChat).toHaveBeenCalledWith('c1', 'Gayathri - Avira amma');
    cleanup();
    show(chat());
    expect(await screen.findByText('Parent of Asha · +91 98400 11111')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit name' })).toBeNull();
  });

  it('fills a template with the demo of the right child, and switches when another is picked', async () => {
    listTemplates.mockResolvedValue([{ name: 'demo', language: 'en', status: 'APPROVED', unsupportedReason: null, body: '{{1}}: {{2}} at {{3}}, {{4}}', paramCount: 4, params: ['kid_name', 'demo_date', 'demo_time', 'location'].map((source) => ({ source })) }]);
    getChatValues.mockResolvedValueOnce([
      { name: 'Asha', enquiry: false, values: { kid_name: 'Asha', location: 'KK Nagar' } },
      { name: 'Sasi', enquiry: true, values: { kid_name: 'Sasi', demo_date: 'Tue 29 Dec', demo_time: '1:00 PM', location: 'Kilpauk' } },
    ]);
    show(chat());
    fireEvent.click(await screen.findByRole('button', { name: 'Attach' }));
    fireEvent.click(screen.getByRole('button', { name: 'Template' }));
    fireEvent.click(await screen.findByRole('button', { name: /demo/ }));
    expect(screen.getByText('Sasi: Tue 29 Dec at 1:00 PM, Kilpauk')).toBeTruthy();
    const about = document.querySelector('select[aria-label="Message about"]') || screen.getAllByLabelText('Message about').find((x) => x.tagName === 'SELECT');
    fireEvent.change(about, { target: { value: '0' } });
    expect(screen.getByText('Asha: {{2}} at {{3}}, KK Nagar')).toBeTruthy();
  });

  it('sends a template from the pin: known values are filled in, and one Meta has not approved cannot be picked', async () => {
    listTemplates.mockResolvedValue([
      { name: 'demo', language: 'en', status: 'APPROVED', unsupportedReason: null, body: 'Hi {{1}}, demo on {{2}}.', paramCount: 2, params: [{ source: 'parent_name' }, { source: 'demo_date' }] },
      { name: 'later', language: 'en', status: 'PENDING', unsupportedReason: null, body: 'Soon', paramCount: 0, params: [] },
    ]);
    sendReplyTemplate.mockResolvedValue({ status: 'SENT' });
    show(chat());
    fireEvent.click(await screen.findByRole('button', { name: 'Attach' }));
    fireEvent.click(screen.getByRole('button', { name: 'Template' }));
    expect((await screen.findByRole('button', { name: /later/ })).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /demo/ }));
    expect(screen.getByLabelText('Parent name {{1}}').value).toBe('Priya');
    fireEvent.change(screen.getByLabelText('Demo date {{2}}'), { target: { value: '5 Jan' } });
    expect(screen.getByText('Hi Priya, demo on 5 Jan.')).toBeTruthy();
    fireEvent.submit(screen.getByLabelText('Demo date {{2}}').closest('form'));
    await waitFor(() => expect(sendReplyTemplate).toHaveBeenCalledWith('c1', { templateName: 'demo', language: 'en', params: ['Priya', '5 Jan'] }));
  });

  it('has no reply box once the 24 hours are over, and shows the number of someone we do not know', async () => {
    show(chat({ parentName: null, kidNames: [], replyUntil: new Date(Date.now() - 1000).toISOString() }));
    expect(await screen.findByText(/only within 24 hours/)).toBeTruthy();
    expect(screen.queryByLabelText('Reply')).toBeNull();
    expect(screen.getByRole('button', { name: 'Send a template' })).toBeTruthy();
    expect(screen.getAllByText('+91 98400 11111').length).toBeGreaterThan(0);
  });
});
