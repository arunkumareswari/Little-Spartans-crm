// WhatsApp Inbox: the real messages parents send to the academy's number, and our replies.
import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, Check, CheckCheck, Clock, FileText, Image, LayoutTemplate, Paperclip, Pencil, Send, X } from 'lucide-react';
import { getChat, listChats, messageFileUrl, renameChat, sendReply, sendReplyFile } from '../../services/whatsapp';
import { useCrm } from '../../context/CrmContext';
import WhatsAppSendTemplate from './WhatsAppSendTemplate';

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
const personName = (c) => c.parentName || c.leadName || c.contactName || c.profileName || phoneText(c.phoneE164);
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
  return [(c.contactName || c.profileName) && phoneText(c.phoneE164), 'Not in Kids or Enquiries'].filter(Boolean).join(' · ');
}

const MB = 1024 * 1024;
const TYPES = { 'image/jpeg': 5, 'image/png': 5, 'video/mp4': 16, 'application/pdf': 16 };
/** Why WhatsApp would not take this file, or ''. The server checks again. */
function fileProblem(file) {
  const max = TYPES[file.type];
  if (!max) return 'Choose a JPG or PNG photo, an MP4 video or a PDF.';
  return file.size > max * MB ? `This file is larger than ${max} MB. Choose a smaller one.` : '';
}
const readFile = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('The file could not be read. Choose it again.'));
  reader.readAsDataURL(file);
});
const mediaWord = (type) => (type.startsWith('image/') ? 'Photo' : type.startsWith('video/') ? 'Video' : 'PDF');

function MessageFile({ message }) {
  const url = messageFileUrl(message.id);
  if (message.mediaType.startsWith('image/')) return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={message.mediaName} className="mb-1 max-h-56 max-w-full rounded-lg object-contain" /></a>;
  if (message.mediaType.startsWith('video/')) return <video src={url} controls preload="metadata" className="mb-1 max-h-56 max-w-full rounded-lg" />;
  return <a href={url} target="_blank" rel="noreferrer" className="mb-1 flex items-center gap-2 rounded-lg bg-white/60 px-2.5 py-2 font-bold hover:underline"><FileText className="w-4 h-4 shrink-0 text-rose-600" /><span className="truncate">{message.mediaName}</span></a>;
}

/** The pin: a photo or video, a PDF, or a template. */
function AttachMenu({ onFile, onTemplate, disabled }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const input = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.key === 'Escape' || (e.type === 'mousedown' && !root.current?.contains(e.target))) setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  const choose = (accept) => {
    setOpen(false);
    input.current.accept = accept;
    input.current.click();
  };
  const item = 'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-bold text-[#172B50] hover:bg-[#F4FBF6] cursor-pointer';
  return (
    <div ref={root} className="relative shrink-0">
      <button type="button" disabled={disabled} onClick={() => setOpen(!open)} aria-label="Attach" title="Attach" aria-expanded={open} className="p-2 rounded-xl text-[#172B50]/70 hover:bg-[#F4FBF6] hover:text-[#128C7E] cursor-pointer disabled:opacity-50"><Paperclip className="w-4 h-4" /></button>
      {open && (
        <div className="absolute bottom-full left-0 mb-2 w-44 z-10 p-1.5 rounded-xl bg-white border border-[#172B5018] shadow-lg">
          <button type="button" onClick={() => choose('image/jpeg,image/png,video/mp4')} className={item}><Image className="w-4 h-4 text-[#1D9BF0]" /> Photo or video</button>
          <button type="button" onClick={() => choose('application/pdf')} className={item}><FileText className="w-4 h-4 text-rose-600" /> PDF</button>
          <button type="button" onClick={() => { setOpen(false); onTemplate(); }} className={item}><LayoutTemplate className="w-4 h-4 text-[#128C7E]" /> Template</button>
        </div>
      )}
      <input ref={input} type="file" hidden aria-label="File" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) onFile(f); }} />
    </div>
  );
}

const Box = ({ children, className = '' }) => <div className={`bg-white rounded-2xl border border-[#172B5014] shadow-xs ${className}`}>{children}</div>;

/** Who the chat is with. A number not in Kids or Enquiries can be given a name here; blank goes back to their WhatsApp name. */
function ChatName({ chat, onSaved }) {
  const { addToast } = useCrm();
  const [name, setName] = useState(null); // null = not editing
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await renameChat(chat.id, name.trim());
      await onSaved();
      setName(null);
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  if (name !== null) {
    return (
      <form onSubmit={save} className="flex items-center gap-2">
        <input autoFocus maxLength={80} aria-label="Contact name" value={name} placeholder={chat.profileName || 'Contact name'} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setName(null); }} className="w-56 min-w-0 px-2.5 py-1.5 text-xs font-bold text-[#172B50] rounded-lg border border-[#172B5025] outline-none focus:ring-2 focus:ring-[#25D366]" />
        <button type="submit" disabled={busy} className="px-3 py-1.5 rounded-lg bg-[#25D366] text-white text-xs font-bold cursor-pointer disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" disabled={busy} onClick={() => setName(null)} className="px-2 py-1.5 text-xs font-bold text-[#172B50] cursor-pointer">Cancel</button>
      </form>
    );
  }
  return (
    <p className="flex items-center gap-1.5 text-sm font-black text-[#172B50]">
      <span className="truncate">{personName(chat)}</span>
      {!chat.parentName && !chat.leadName && (
        <button type="button" onClick={() => setName(chat.contactName || chat.profileName || '')} aria-label="Edit name" title="Edit name" className="shrink-0 p-1 rounded-md text-[#172B50]/50 hover:text-[#F4510B] hover:bg-[#FFF4E8] cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>
      )}
    </p>
  );
}

function Conversation({ id, onBack }) {
  const { addToast } = useCrm();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['whatsapp', 'chat', id],
    queryFn: () => getChat(id),
    // Look again soon while something is still on its way.
    refetchInterval: (q) => (q.state.data?.messages.some((m) => m.status === 'QUEUED' || m.status === 'SENDING') ? 3_000 : REFRESH_MS),
  });
  const [text, setText] = useState('');
  const [file, setFile] = useState(null);
  const [picking, setPicking] = useState(false);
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

  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['whatsapp', 'chat', id] }),
    qc.invalidateQueries({ queryKey: ['whatsapp', 'chats'] }),
  ]);
  const attach = (f) => {
    const problem = fileProblem(f);
    if (problem) addToast(problem, 'error');
    else setFile(f);
  };
  const send = async (e) => {
    e.preventDefault();
    if ((!text.trim() && !file) || sending) return;
    setSending(true);
    try {
      const sent = file ? await sendReplyFile(id, { name: file.name, data: await readFile(file), caption: text.trim() }) : await sendReply(id, text.trim());
      setText('');
      setFile(null);
      if (sent.status === 'FAILED') addToast(sent.errorText || 'The message was not sent.', 'error');
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setSending(false);
      refresh();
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
          <ChatName chat={chat} onSaved={refresh} />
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
                {m.mediaType && <MessageFile message={m} />}
                {(m.body || m.templateName) && <p className="whitespace-pre-wrap break-words">{m.body || m.templateName}</p>}
                <p className="mt-1 text-[10px] flex items-center justify-end gap-1 text-[#172B50]/55">{time(m.createdAt)}{ours && <Ticks status={m.status} />}</p>
                {m.status === 'FAILED' && m.errorText && <p className="mt-1 text-[10px] text-rose-700">{m.errorText}</p>}
              </div>
            </React.Fragment>
          );
        })}
      </div>
      {open ? (
        <form onSubmit={send} className="p-3 border-t border-[#172B5010] bg-white">
          {file && (
            <div className="mb-2 w-fit max-w-full flex items-center gap-2 rounded-xl bg-[#F4FBF6] border border-[#25D366]/30 px-3 py-2 text-xs font-bold text-[#172B50]">
              {file.type === 'application/pdf' ? <FileText className="w-4 h-4 shrink-0 text-rose-600" /> : <Image className="w-4 h-4 shrink-0 text-[#1D9BF0]" />}
              <span className="truncate">{file.name}</span>
              <button type="button" disabled={sending} onClick={() => setFile(null)} aria-label="Remove file" className="shrink-0 text-[#172B50]/60 hover:text-rose-600 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
          <div className="flex items-end gap-2">
          <AttachMenu disabled={sending} onFile={attach} onTemplate={() => setPicking(true)} />
          <textarea ref={box} rows={1} value={text} maxLength={file ? 1024 : 4096} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e); }} placeholder={file ? 'Add a caption…' : 'Type a reply… (Shift + Enter for a new line)'} aria-label="Reply" className="resize-none flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-[#172B5018] outline-none focus:ring-2 focus:ring-[#25D366]" />
          <button type="submit" disabled={sending || (!text.trim() && !file)} aria-label="Send" className="px-3 py-2 rounded-xl bg-[#25D366] text-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"><Send className="w-4 h-4" /></button>
          </div>
        </form>
      ) : (
        <div className="p-3 border-t border-[#172B5010] bg-white flex items-center justify-between gap-3">
          <p className="text-[11px] text-[#172B50]/70">WhatsApp allows a reply only within 24 hours of their last message. After that, only a template can be sent.</p>
          <button type="button" onClick={() => setPicking(true)} className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#25D366] text-white text-xs font-bold cursor-pointer"><LayoutTemplate className="w-4 h-4" /> Send a template</button>
        </div>
      )}
      {picking && <WhatsAppSendTemplate chat={chat} onClose={() => setPicking(false)} onSent={refresh} />}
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
              <span className="text-[11px] text-[#172B50]/65 flex items-center gap-1 min-w-0">{c.lastDirection === 'OUTBOUND' && <Ticks status={c.lastStatus} />}<span className="truncate">{c.lastBody || (c.lastMediaType ? mediaWord(c.lastMediaType) : c.lastTemplateName)}</span></span>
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
