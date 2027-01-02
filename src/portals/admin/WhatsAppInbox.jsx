// WhatsApp Inbox: the real messages parents send to the academy's number, and our replies.
import { formatWhatsApp } from './whatsappText';
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, BellRing, Bold, CalendarPlus, Check, CheckCheck, Clock, FileText, GraduationCap, Search, Image, LayoutTemplate, Paperclip, Pencil, Send, X } from 'lucide-react';
import { getChat, listChats, markChatRead, messageFileUrl, renameChat, sendReply, sendReplyFile } from '../../services/whatsapp';
import { useCrm } from '../../context/CrmContext';
import WhatsAppSendTemplate from './WhatsAppSendTemplate';
import { canNotify, turnOnNotifications, unreadStore, wantedChat } from '../../features/notifications/inboxAlerts';
import { requestQuickAction } from '../../utils/quickAction';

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

// The chat paper: WhatsApp's warm background with a faint pattern.
const WALL = { backgroundColor: '#EFEAE2', backgroundImage: 'radial-gradient(rgba(17,27,33,0.06) 1px, transparent 1px)', backgroundSize: '18px 18px' };

function Avatar({ name }) {
  const letter = /[a-z]/i.exec(name)?.[0];
  return <span aria-hidden="true" className="w-10 h-10 shrink-0 rounded-full bg-[#DFE5E7] text-[#54656F] text-sm font-black flex items-center justify-center uppercase">{letter || '#'}</span>;
}

/** From a chat to the next step: an enquiry and its demo, or enrolling the kid. The forms open with the number filled in. */
function NextSteps({ chat }) {
  const { setCurrentView } = useCrm();
  const parentName = chat.parentName || chat.leadName || chat.contactName || chat.profileName || '';
  const go = (action, view) => {
    requestQuickAction(action, { phone: chat.phoneE164, parentName });
    setCurrentView(view);
  };
  const button = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#128C7E]/30 text-[#128C7E] text-[11px] font-bold hover:bg-[#128C7E] hover:text-white cursor-pointer';
  return (
    <div className="ml-auto flex flex-wrap justify-end gap-2">
      {!chat.parentName && (
        <button type="button" className={button} onClick={() => go(chat.leadName ? 'enquiry:find' : 'enquiry:new', 'enquiries')}>
          <CalendarPlus className="w-3.5 h-3.5" /> {chat.leadName ? 'Book demo' : 'Add enquiry'}
        </button>
      )}
      <button type="button" className={button} onClick={() => go('kid:enrol', 'students')}>
        <GraduationCap className="w-3.5 h-3.5" /> Enrol kid
      </button>
    </div>
  );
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
  // Opening a chat, or a message arriving while it is open, clears its count.
  const unread = query.data?.chat.unread;
  useEffect(() => {
    if (unread > 0) markChatRead(id).then(() => qc.invalidateQueries({ queryKey: ['whatsapp', 'chats'] }), () => {});
  }, [id, unread, count, qc]);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [count]);
  // The box grows with the lines, up to about six.
  useEffect(() => {
    if (!box.current) return;
    box.current.style.height = 'auto';
    box.current.style.height = `${Math.min(box.current.scrollHeight + 2, 130)}px`;
  }, [text]);

  // WhatsApp shows *text* in bold: wrap what is selected, or put the two stars with the cursor between them.
  const bold = () => {
    const el = box.current;
    const [from, to] = [el.selectionStart, el.selectionEnd];
    const picked = text.slice(from, to).trim();
    const lead = picked ? text.slice(from, to).indexOf(picked) : 0;
    const start = from + lead;
    const end = picked ? start + picked.length : to;
    setText(`${text.slice(0, start)}*${text.slice(start, end)}*${text.slice(end)}`);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + 1, end + 1);
    });
  };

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
      <div className="px-4 py-2.5 border-b border-[#172B5010] bg-[#F0F2F5] flex flex-wrap items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back to chats" className="md:hidden text-[#172B50] cursor-pointer"><ArrowLeft className="w-4 h-4" /></button>
        <Avatar name={personName(chat)} />
        <div className="min-w-0">
          <ChatName chat={chat} onSaved={refresh} />
          <p className="text-[11px] text-[#172B50]/60 truncate">{about(chat)}</p>
        </div>
        <NextSteps chat={chat} />
      </div>
      <div ref={list} style={WALL} className="flex-1 overflow-y-auto px-4 sm:px-8 py-4 space-y-1.5">
        {messages.map((m, i) => {
          const ours = m.direction === 'OUTBOUND';
          return (
            <React.Fragment key={m.id}>
              {(i === 0 || day(messages[i - 1].createdAt) !== day(m.createdAt)) && <p className="mx-auto w-fit my-2 rounded-lg bg-white px-3 py-1 text-[10px] font-bold uppercase text-[#54656F] shadow-xs">{day(m.createdAt)}</p>}
              <div className={`w-fit max-w-[75%] min-w-[96px] rounded-lg px-2.5 pt-1.5 pb-1 text-[13px] leading-snug text-[#111B21] shadow-xs ${ours ? 'ml-auto rounded-tr-none bg-[#D9FDD3]' : 'rounded-tl-none bg-white'}`}>
                {m.mediaType && <MessageFile message={m} />}
                {(m.body || m.templateName) && <p className="whitespace-pre-wrap break-words">{m.body ? formatWhatsApp(m.body) : m.templateName}</p>}
                <p className="mt-0.5 text-[10px] flex items-center justify-end gap-1 text-[#667781]">{time(m.createdAt)}{ours && <Ticks status={m.status} />}</p>
                {m.status === 'FAILED' && m.errorText && <p className="mt-1 text-[10px] text-rose-700">{m.errorText}</p>}
              </div>
            </React.Fragment>
          );
        })}
      </div>
      {open ? (
        <form onSubmit={send} className="px-3 py-2.5 bg-[#F0F2F5]">
          {file && (
            <div className="mb-2 w-fit max-w-full flex items-center gap-2 rounded-xl bg-[#F4FBF6] border border-[#25D366]/30 px-3 py-2 text-xs font-bold text-[#172B50]">
              {file.type === 'application/pdf' ? <FileText className="w-4 h-4 shrink-0 text-rose-600" /> : <Image className="w-4 h-4 shrink-0 text-[#1D9BF0]" />}
              <span className="truncate">{file.name}</span>
              <button type="button" disabled={sending} onClick={() => setFile(null)} aria-label="Remove file" className="shrink-0 text-[#172B50]/60 hover:text-rose-600 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
          <div className="flex items-end gap-2">
          <AttachMenu disabled={sending} onFile={attach} onTemplate={() => setPicking(true)} />
          <button type="button" disabled={sending} onClick={bold} aria-label="Bold" title="Bold (Ctrl + B)" className="shrink-0 p-2 rounded-xl text-[#172B50]/70 hover:bg-white hover:text-[#128C7E] cursor-pointer disabled:opacity-50"><Bold className="w-4 h-4" /></button>
          <textarea ref={box} rows={1} value={text} maxLength={file ? 1024 : 4096} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); bold(); } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e); }} placeholder={file ? 'Add a caption…' : 'Type a reply… (Shift + Enter for a new line)'} aria-label="Reply" className="resize-none flex-1 min-w-0 px-4 py-2 text-[13px] bg-white rounded-3xl border-0 outline-none focus:ring-2 focus:ring-[#25D366]" />
          <button type="submit" disabled={sending || (!text.trim() && !file)} aria-label="Send" className="w-9 h-9 shrink-0 flex items-center justify-center rounded-full bg-[#25D366] text-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"><Send className="w-4 h-4" /></button>
          </div>
        </form>
      ) : (
        <div className="p-3 bg-[#F0F2F5] flex items-center justify-between gap-3">
          <p className="text-[11px] text-[#172B50]/70">{chat.lastInboundAt ? 'WhatsApp allows a reply only within 24 hours of their last message. After that, only a template can be sent.' : 'They have not written yet, so WhatsApp allows only a template until they do.'}</p>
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
  const [search, setSearch] = useState('');
  const { addToast } = useCrm();
  const [allowed, setAllowed] = useState(() => canNotify() && Notification.permission === 'granted');
  const allow = () => turnOnNotifications().then(
    () => { setAllowed(true); addToast('Notifications are on for this device', 'success'); },
    (error) => addToast(error.message, 'error'),
  );
  const asked = useSyncExternalStore(unreadStore.subscribe, wantedChat.peek);
  useEffect(() => {
    const chat = asked && query.data?.find((c) => c.phoneE164 === asked);
    if (!chat) return;
    wantedChat.take();
    setPicked(chat.id);
  }, [asked, query.data]);
  if (query.isLoading) return <Box className="p-4 text-xs text-[#172B50]/60">Loading…</Box>;
  if (!query.data) return <Box className="p-4 text-xs text-rose-700">{query.error.message}</Box>;
  const chats = query.data;
  if (chats.length === 0) return <Box className="p-4 text-xs text-[#172B50]/65">No messages yet. What you send to parents, and what they write to the academy&apos;s number, shows here.</Box>;
  const current = picked || chats[0].id;
  const wanted = search.trim().toLowerCase();
  const shown = wanted ? chats.filter((c) => [personName(c), c.phoneE164, ...c.kidNames].join(' ').toLowerCase().includes(wanted)) : chats;
  return (
    <Box className="overflow-hidden grid grid-cols-1 md:grid-cols-3 h-[70vh] min-h-[420px]">
      <div className={`${picked ? 'hidden md:flex' : 'flex'} flex-col min-h-0 border-r border-[#172B5010]`}>
        {!allowed && (
          <button type="button" onClick={allow} className="mx-2 mt-2 flex items-center justify-center gap-2 rounded-xl border border-[#25D366]/40 bg-[#E9FBF0] px-3 py-2 text-[11px] font-bold text-[#128C7E] cursor-pointer hover:bg-[#d8f8e4]">
            <BellRing className="w-4 h-4" /> Turn on notifications on this device
          </button>
        )}
        <label className="m-2 flex items-center gap-2 rounded-full bg-[#F0F2F5] px-3 py-1.5">
          <Search className="w-4 h-4 text-[#54656F]" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search chats" placeholder="Search name or number" className="flex-1 min-w-0 bg-transparent text-xs text-[#111B21] outline-none" />
        </label>
        <div className="flex-1 overflow-y-auto">
          {shown.map((c) => (
            <button key={c.id} type="button" onClick={() => setPicked(c.id)} className={`w-full text-left px-3 py-2.5 flex items-center gap-3 cursor-pointer ${c.id === current ? 'bg-[#F0F2F5]' : 'hover:bg-[#F5F6F6]'}`}>
              <Avatar name={personName(c)} />
              <span className="min-w-0 flex-1 border-b border-[#172B500A] pb-1.5">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-bold text-[#111B21] truncate">{personName(c)}{c.kidNames.length > 0 && <span className="font-semibold text-[#667781]"> · {c.kidNames.join(', ')}</span>}</span>
                  <span className="text-[10px] text-[#667781] shrink-0">{listTime(c.lastAt)}</span>
                </span>
                <span className="flex items-center justify-between gap-2 mt-0.5">
                  <span className="text-[12px] text-[#667781] flex items-center gap-1 min-w-0">{c.lastDirection === 'OUTBOUND' && <Ticks status={c.lastStatus} />}<span className="truncate">{c.lastBody ? formatWhatsApp(c.lastBody) : c.lastMediaType ? mediaWord(c.lastMediaType) : c.lastTemplateName}</span></span>
                  {c.unread > 0 && <span aria-label={`${c.unread} new`} className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#25D366] text-white text-[10px] font-black flex items-center justify-center shrink-0">{c.unread > 99 ? '99+' : c.unread}</span>}
                </span>
              </span>
            </button>
          ))}
          {shown.length === 0 && <p className="p-4 text-xs text-[#667781]">No chat matches.</p>}
        </div>
      </div>
      <div className={`${picked ? 'flex' : 'hidden md:flex'} md:col-span-2 flex-col min-h-0 bg-[#EFEAE2]`}>
        <Conversation key={current} id={current} onBack={() => setPicked(null)} />
      </div>
    </Box>
  );
}
