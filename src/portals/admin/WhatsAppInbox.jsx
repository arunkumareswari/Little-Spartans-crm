// WhatsApp Inbox: the real messages parents send to the academy's number, and our replies.
import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, Check, CheckCheck, Clock, Send } from 'lucide-react';
import { getChat, listChats, sendReply } from '../../services/whatsapp';
import { useCrm } from '../../context/CrmContext';

const REFRESH_MS = 15_000;
const TICKS = {
  QUEUED: ['Sending', Clock, 'text-[#172B50]/45'],
  SENDING: ['Sending', Clock, 'text-[#172B50]/45'],
  SENT: ['Sent', Check, 'text-[#172B50]/55'],
  DELIVERED: ['Delivered', CheckCheck, 'text-[#172B50]/55'],
  READ: ['Read', CheckCheck, 'text-[#1D9BF0]'],
  FAILED: ['Not sent', AlertCircle, 'text-rose-600'],
};
/** One tick sent, two delivered, two blue read: the same as in WhatsApp. */
function Ticks({ status }) {
  const [label, Icon, tone] = TICKS[status] || TICKS.SENT;
  return <span role="img" aria-label={label} title={label} className={`inline-flex shrink-0 ${tone}`}><Icon className="w-3.5 h-3.5" strokeWidth={2.5} /></span>;
}

const phoneText = (p) => p.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');
const personName = (c) => c.parentName || c.leadName || c.profileName || phoneText(c.phoneE164);
const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
function day(iso) {
  const d = new Date(iso);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days === 0) return 'Today';
  return days === 1 ? 'Yesterday' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
const listTime = (iso) => (day(iso) === 'Today' ? time(iso) : day(iso));
function about(c) {
  const kids = c.kidNames.join(', ');
  if (c.parentName) return [kids && `Parent of ${kids}`, phoneText(c.phoneE164)].filter(Boolean).join(' · ');
  if (c.leadName) return [kids ? `Enquiry for ${kids}` : 'Enquiry', phoneText(c.phoneE164)].join(' · ');
  return [c.profileName && phoneText(c.phoneE164), 'Not in Kids or Enquiries'].filter(Boolean).join(' · ');
}

const Box = ({ children, className = '' }) => <div className={`bg-white rounded-2xl border border-[#172B5014] shadow-xs ${className}`}>{children}</div>;

function Conversation({ id, onBack }) {
  const { addToast } = useCrm();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['whatsapp', 'chat', id], queryFn: () => getChat(id), refetchInterval: REFRESH_MS });
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const list = useRef(null);
  const box = useRef(null);
  const count = query.data?.messages.length;
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [count]);
  // The box grows with the lines, up to about six.
  useEffect(() => {
    if (!box.current) return;
    box.current.style.height = 'auto';
    box.current.style.height = `${Math.min(box.current.scrollHeight + 2, 130)}px`;
  }, [text]);

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      const sent = await sendReply(id, text.trim());
      setText('');
      if (sent.status === 'FAILED') addToast(sent.errorText || 'The message was not sent.', 'error');
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setSending(false);
      qc.invalidateQueries({ queryKey: ['whatsapp', 'chat', id] });
      qc.invalidateQueries({ queryKey: ['whatsapp', 'chats'] });
    }
  };

  if (query.isLoading) return <p className="p-4 text-xs text-[#172B50]/60">Loading…</p>;
  if (!query.data) return <p className="p-4 text-xs text-rose-700">{query.error.message}</p>;
  const { chat, messages } = query.data;
  const open = new Date(chat.replyUntil) > new Date();
  return (
    <>
      <div className="px-4 py-3 border-b border-[#172B5010] bg-white flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back to chats" className="md:hidden text-[#172B50] cursor-pointer"><ArrowLeft className="w-4 h-4" /></button>
        <div className="min-w-0">
          <p className="text-sm font-black text-[#172B50] truncate">{personName(chat)}</p>
          <p className="text-[11px] text-[#172B50]/60 truncate">{about(chat)}</p>
        </div>
      </div>
      <div ref={list} className="flex-1 overflow-y-auto p-4 space-y-2">
        {messages.map((m, i) => {
          const ours = m.direction === 'OUTBOUND';
          return (
            <React.Fragment key={m.id}>
              {(i === 0 || day(messages[i - 1].createdAt) !== day(m.createdAt)) && <p className="text-center text-[10px] font-bold text-[#172B50]/55 py-1">{day(m.createdAt)}</p>}
              <div className={`w-fit max-w-[75%] rounded-2xl px-3 py-2 text-xs text-[#172B50] ${ours ? 'ml-auto rounded-tr-sm bg-[#DCF8C6]' : 'rounded-tl-sm bg-white border border-[#172B500F]'}`}>
                <p className="whitespace-pre-wrap break-words">{m.body || m.templateName}</p>
                <p className="mt-1 text-[10px] flex items-center justify-end gap-1 text-[#172B50]/55">{time(m.createdAt)}{ours && <Ticks status={m.status} />}</p>
                {m.status === 'FAILED' && m.errorText && <p className="mt-1 text-[10px] text-rose-700">{m.errorText}</p>}
              </div>
            </React.Fragment>
          );
        })}
      </div>
      {open ? (
        <form onSubmit={send} className="p-3 border-t border-[#172B5010] bg-white flex items-end gap-2">
          <textarea ref={box} rows={1} value={text} maxLength={4096} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e); }} placeholder="Type a reply… (Shift + Enter for a new line)" aria-label="Reply" className="resize-none flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-[#172B5018] outline-none focus:ring-2 focus:ring-[#25D366]" />
          <button type="submit" disabled={sending || !text.trim()} aria-label="Send" className="px-3 py-2 rounded-xl bg-[#25D366] text-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"><Send className="w-4 h-4" /></button>
        </form>
      ) : (
        <p className="p-3 border-t border-[#172B5010] bg-white text-[11px] text-[#172B50]/70">WhatsApp allows a reply only within 24 hours of their last message. You can reply when they write again.</p>
      )}
    </>
  );
}

export default function WhatsAppInbox() {
  const query = useQuery({ queryKey: ['whatsapp', 'chats'], queryFn: listChats, refetchInterval: REFRESH_MS });
  const [picked, setPicked] = useState(null);
  if (query.isLoading) return <Box className="p-4 text-xs text-[#172B50]/60">Loading…</Box>;
  if (!query.data) return <Box className="p-4 text-xs text-rose-700">{query.error.message}</Box>;
  const chats = query.data;
  if (chats.length === 0) return <Box className="p-4 text-xs text-[#172B50]/65">No messages yet. When a parent writes to the academy&apos;s WhatsApp number, the message shows here.</Box>;
  const current = picked || chats[0].id;
  return (
    <Box className="overflow-hidden grid grid-cols-1 md:grid-cols-3 h-[70vh] min-h-[420px]">
      <div className={`${picked ? 'hidden md:block' : ''} border-r border-[#172B5010] overflow-y-auto`}>
        {chats.map((c) => (
          <button key={c.id} type="button" onClick={() => setPicked(c.id)} className={`w-full text-left px-4 py-3 border-b border-[#172B500A] cursor-pointer ${c.id === current ? 'bg-[#FFF4E8]' : 'hover:bg-[#FFF9F2]'}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-[#172B50] truncate">{personName(c)}{c.kidNames.length > 0 && <span className="font-semibold text-[#172B50]/55"> · {c.kidNames.join(', ')}</span>}</span>
              <span className="text-[10px] text-[#172B50]/50 shrink-0">{listTime(c.lastAt)}</span>
            </div>
            <div className="flex items-center justify-between gap-2 mt-0.5">
              <span className="text-[11px] text-[#172B50]/65 flex items-center gap-1 min-w-0">{c.lastDirection === 'OUTBOUND' && <Ticks status={c.lastStatus} />}<span className="truncate">{c.lastBody || c.lastTemplateName}</span></span>
              {c.lastDirection === 'INBOUND' && <span title="Not answered yet" className="w-2 h-2 rounded-full bg-[#25D366] shrink-0" />}
            </div>
          </button>
        ))}
      </div>
      <div className={`${picked ? 'flex' : 'hidden md:flex'} md:col-span-2 flex-col min-h-0 bg-[#F7FBF8]`}>
        <Conversation key={current} id={current} onBack={() => setPicked(null)} />
      </div>
    </Box>
  );
}
