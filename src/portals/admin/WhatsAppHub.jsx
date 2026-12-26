// The WhatsApp page, opened from the WhatsApp button on the right of the Admin page headers.
// Inbox → Templates → Campaigns → Automations → Connection. Inbox still shows sample data; the rest is live.
import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Copy, FileText, Inbox, Megaphone, Plug, RefreshCw, Send, Unplug, XCircle, Zap } from 'lucide-react';
import { checkConnection, disconnect, getConnection, listTemplates, saveConnection, sendTestMessage, syncTemplates } from '../../services/whatsapp';
import { useCrm } from '../../context/CrmContext';
import PageHeader from '../../components/common/PageHeader';
import { WhatsAppIcon } from '../../components/common/WhatsAppButton';
import WhatsAppCampaigns from './WhatsAppCampaigns';
import WhatsAppAutomations from './WhatsAppAutomations';
import WhatsAppTemplateMapping from './WhatsAppTemplateMapping';

const TABS = [
  { id: 'inbox', label: 'Inbox', icon: Inbox, badge: 2 },
  { id: 'templates', label: 'Templates', icon: FileText },
  { id: 'campaigns', label: 'Campaigns', icon: Megaphone },
  { id: 'automations', label: 'Automations', icon: Zap },
  { id: 'connection', label: 'Connection', icon: Plug },
];
const SAMPLE_TABS = new Set(['inbox']);

const CHATS = [
  { name: 'Meera Kumar', kid: 'Asha', last: 'Thank you, received the receipt 👍', time: '5:12 PM', unread: 1 },
  { name: 'Ravi Shankar', kid: 'Arjun', last: 'Can we shift to the Saturday batch?', time: '3:40 PM', unread: 1 },
  { name: 'Priya Nair', kid: 'Diya', last: 'Ok noted', time: 'Yesterday', unread: 0 },
];

const STATUS_TONE = {
  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  Read: 'bg-sky-50 text-sky-700 border-sky-200',
  Delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Failed: 'bg-rose-50 text-rose-700 border-rose-200',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Scheduled: 'bg-sky-50 text-sky-700 border-sky-200',
  Cancelled: 'bg-slate-50 text-slate-600 border-slate-200',
  Paused: 'bg-amber-50 text-amber-700 border-amber-200',
  Disabled: 'bg-slate-50 text-slate-600 border-slate-200',
  Sending: 'bg-amber-50 text-amber-700 border-amber-200',
};
const Badge = ({ text }) => <span className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${STATUS_TONE[text] || ''}`}>{text}</span>;
const word = (s) => s.charAt(0) + s.slice(1).toLowerCase();
const Card = ({ children, className = '' }) => <div className={`bg-white rounded-2xl border border-[#172B5014] shadow-xs p-4 sm:p-5 ${className}`}>{children}</div>;

function Templates() {
  const { addToast } = useCrm();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['whatsapp', 'templates'], queryFn: listTemplates });
  const [syncing, setSyncing] = useState(false);
  const [mapping, setMapping] = useState(null);
  const sync = async () => {
    setSyncing(true);
    try {
      const items = await syncTemplates();
      qc.setQueryData(['whatsapp', 'templates'], items);
      addToast(`${items.length} template${items.length === 1 ? '' : 's'} synced from Meta`, 'success');
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setSyncing(false);
    }
  };
  const items = query.data || [];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-[#172B50]/65">Templates are created and approved in Meta&apos;s WhatsApp Manager. Sync to bring them here.</p>
        <button type="button" disabled={syncing} onClick={sync} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F4510B] hover:bg-[#d84306] disabled:opacity-60 text-white text-xs font-bold cursor-pointer">
          <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} /> {syncing ? 'Syncing…' : 'Sync from Meta'}
        </button>
      </div>
      {query.isLoading && <Card className="text-xs text-[#172B50]/60">Loading…</Card>}
      {query.isError && <Card className="text-xs text-rose-700">{query.error.message}</Card>}
      {query.isSuccess && items.length === 0 && <Card className="text-xs text-[#172B50]/65">No templates yet. Connect WhatsApp, then press Sync from Meta.</Card>}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {items.map((t) => (
          <Card key={`${t.name}-${t.language}`} className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-[#172B50] truncate">{t.name}</h3>
              <Badge text={word(t.status)} />
            </div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#172B50]/55">{word(t.category)} · {t.language}</p>
            <div className="rounded-xl bg-[#E9FBF0] border border-[#25D366]/25 px-3 py-2.5 text-xs text-[#172B50] leading-relaxed whitespace-pre-wrap">{t.body || '(no text)'}</div>
            {t.rejectedReason && <p className="text-[11px] font-bold text-rose-700">Meta: {t.rejectedReason}</p>}
            {t.unsupportedReason && <p className="text-[11px] font-bold text-rose-700">Cannot be sent: {t.unsupportedReason}</p>}
            {!t.unsupportedReason && t.paramCount > 0 && (
              <button type="button" onClick={() => setMapping(t)} className="px-3 py-1.5 rounded-xl border border-[#F4510B]/40 text-[#F4510B] text-xs font-bold cursor-pointer hover:bg-[#FFF4E8]">
                {t.params?.length ? 'Edit values' : 'Set values'}
              </button>
            )}
          </Card>
        ))}
      </div>
      {mapping && <WhatsAppTemplateMapping template={mapping} onClose={() => setMapping(null)} onSaved={(list) => qc.setQueryData(['whatsapp', 'templates'], list)} />}
    </div>
  );
}

function InboxView() {
  const [open, setOpen] = useState(0);
  const chat = CHATS[open];
  return (
    <Card className="!p-0 overflow-hidden grid grid-cols-1 md:grid-cols-3 min-h-[420px]">
      <div className="border-r border-[#172B5010]">
        {CHATS.map((c, i) => (
          <button key={c.name} type="button" onClick={() => setOpen(i)} className={`w-full text-left px-4 py-3 border-b border-[#172B500A] cursor-pointer ${i === open ? 'bg-[#FFF4E8]' : 'hover:bg-[#FFF9F2]'}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-[#172B50] truncate">{c.name} <span className="font-semibold text-[#172B50]/55">· {c.kid}</span></span>
              <span className="text-[10px] text-[#172B50]/50 shrink-0">{c.time}</span>
            </div>
            <div className="flex items-center justify-between gap-2 mt-0.5">
              <span className="text-[11px] text-[#172B50]/65 truncate">{c.last}</span>
              {c.unread > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#25D366] text-white text-[10px] font-black flex items-center justify-center">{c.unread}</span>}
            </div>
          </button>
        ))}
      </div>
      <div className="md:col-span-2 flex flex-col bg-[#F7FBF8]">
        <div className="px-4 py-3 border-b border-[#172B5010] bg-white">
          <p className="text-sm font-black text-[#172B50]">{chat.name}</p>
          <p className="text-[11px] text-[#172B50]/60">Parent of {chat.kid} · free replies open for 24 hours after their last message</p>
        </div>
        <div className="flex-1 p-4 space-y-2">
          <div className="max-w-[75%] ml-auto rounded-2xl rounded-tr-sm bg-[#DCF8C6] px-3 py-2 text-xs text-[#172B50]">Hi {chat.name.split(' ')[0]}, we received the payment. Receipt LS-RCPT-2627-0012.</div>
          <div className="max-w-[75%] rounded-2xl rounded-tl-sm bg-white border border-[#172B500F] px-3 py-2 text-xs text-[#172B50]">{chat.last}</div>
        </div>
        <div className="p-3 border-t border-[#172B5010] bg-white flex gap-2">
          <input type="text" placeholder="Type a reply…" className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#172B5018] outline-none focus:ring-2 focus:ring-[#25D366]" />
          <button type="button" className="px-3 py-2 rounded-xl bg-[#25D366] text-white cursor-pointer" aria-label="Send"><Send className="w-4 h-4" /></button>
        </div>
      </div>
    </Card>
  );
}


const CONN_TONE = {
  CONNECTED: { label: 'Connected', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  ERROR: { label: 'Needs attention', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  NOT_CONNECTED: { label: 'Not connected', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
};
const inputCls = 'w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#25D366] outline-none';
const labelCls = 'block text-[11px] font-bold text-[#172B50] mb-1';

function CopyRow({ label, value }) {
  const { addToast } = useCrm();
  return (
    <div>
      <p className={labelCls}>{label}</p>
      <div className="flex items-center gap-2">
        <code className="flex-1 min-w-0 truncate px-3 py-2 text-[11px] rounded-xl bg-[#FFF9F2] border border-[#172B500F] text-[#172B50]">{value}</code>
        <button
          type="button"
          aria-label={`Copy ${label}`}
          onClick={() => navigator.clipboard?.writeText(value).then(() => addToast(`${label} copied`, 'success'), () => addToast('Could not copy. Select the text and copy it.', 'error'))}
          className="p-2 rounded-xl border border-[#172B5018] text-[#172B50] hover:bg-[#E9FBF0] hover:text-[#128C7E] cursor-pointer"
        >
          <Copy className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function Connection() {
  const { addToast } = useCrm();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['whatsapp', 'connection'], queryFn: getConnection });
  const conn = query.data;
  const [form, setForm] = useState({ phoneNumberId: '', wabaId: '', accessToken: '', appSecret: '' });
  const [busy, setBusy] = useState('');
  const [test, setTest] = useState({ to: '', templateName: 'hello_world' });
  const [testResult, setTestResult] = useState(null);
  const [askDisconnect, setAskDisconnect] = useState(false);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (conn) setForm((f) => ({ ...f, phoneNumberId: conn.phoneNumberId || '', wabaId: conn.wabaId || '' }));
  }, [conn]);

  const run = async (name, fn, ok) => {
    setBusy(name);
    try {
      const result = await fn();
      if (result && 'webhookUrl' in result) qc.setQueryData(['whatsapp', 'connection'], result);
      if (ok) addToast(typeof ok === 'function' ? ok(result) : ok, 'success');
      return result;
    } catch (error) {
      addToast(error.message, 'error');
      return null;
    } finally {
      setBusy('');
    }
  };

  const save = (e) => {
    e.preventDefault();
    const body = { phoneNumberId: form.phoneNumberId.trim(), wabaId: form.wabaId.trim() };
    if (form.accessToken.trim()) body.accessToken = form.accessToken.trim();
    if (form.appSecret.trim()) body.appSecret = form.appSecret.trim();
    run('save', () => saveConnection(body), (r) => (r.status === 'CONNECTED' ? 'WhatsApp connected' : 'Saved, but WhatsApp did not accept it. See the reason above.'))
      .then((r) => r && setForm((f) => ({ ...f, accessToken: '', appSecret: '' })));
  };

  const sendTest = (e) => {
    e.preventDefault();
    setTestResult(null);
    run('test', () => sendTestMessage({ to: test.to, templateName: test.templateName || 'hello_world' })).then((r) => r && setTestResult(r));
  };

  if (query.isLoading) return <Card className="text-xs text-[#172B50]/60">Loading…</Card>;
  if (query.isError) return <Card className="text-xs text-rose-700">{query.error.message}</Card>;
  const tone = CONN_TONE[conn.status];
  const connected = conn.status === 'CONNECTED';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 space-y-4">
        <Card className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#E9FBF0] text-[#128C7E] flex items-center justify-center"><WhatsAppIcon className="w-6 h-6" /></div>
            <div className="min-w-0">
              <h3 className="text-sm font-black text-[#172B50]">WhatsApp Business number</h3>
              <p className="text-xs text-[#172B50]/65">{connected ? `${conn.verifiedName || 'Your business'} · ${conn.displayPhone || ''}` : 'Messages go out from this number through the WhatsApp Business Platform.'}</p>
            </div>
            <span className={`ml-auto px-2.5 py-1 rounded-full text-[10px] font-extrabold border ${tone.cls}`}>{tone.label}</span>
          </div>
          {conn.lastError && <p className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700">{conn.lastError}</p>}
          {connected && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              {[['Number', conn.displayPhone || '—'], ['Name on WhatsApp', conn.verifiedName || '—'], ['Quality', conn.qualityRating || '—']].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-[#FFF9F2] border border-[#172B500F] px-3 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#172B50]/55">{k}</p>
                  <p className="font-bold text-[#172B50] mt-0.5">{v}</p>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={save} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className={labelCls}>Phone number ID</span>
              <input className={inputCls} required inputMode="numeric" value={form.phoneNumberId} onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })} placeholder="From Meta: WhatsApp › API setup" />
            </label>
            <label className="block">
              <span className={labelCls}>WhatsApp Business account ID</span>
              <input className={inputCls} required inputMode="numeric" value={form.wabaId} onChange={(e) => setForm({ ...form, wabaId: e.target.value })} placeholder="From Meta: WhatsApp › API setup" />
            </label>
            <label className="block">
              <span className={labelCls}>Access token</span>
              <input className={inputCls} type="password" autoComplete="off" required={!conn.hasAccessToken} value={form.accessToken} onChange={(e) => setForm({ ...form, accessToken: e.target.value })} placeholder={conn.hasAccessToken ? 'Saved. Leave empty to keep it' : 'A permanent (system user) token'} />
            </label>
            <label className="block">
              <span className={labelCls}>App secret</span>
              <input className={inputCls} type="password" autoComplete="off" required={!conn.hasAppSecret} value={form.appSecret} onChange={(e) => setForm({ ...form, appSecret: e.target.value })} placeholder={conn.hasAppSecret ? 'Saved. Leave empty to keep it' : 'Meta app › Settings › Basic'} />
            </label>
            <div className="sm:col-span-2 flex flex-wrap gap-2">
              <button type="submit" disabled={!!busy} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#1ebe5a] disabled:opacity-60 text-white text-xs font-bold cursor-pointer">
                <Plug className="w-4 h-4" /> {busy === 'save' ? 'Connecting…' : connected ? 'Save changes' : 'Connect WhatsApp'}
              </button>
              {(conn.hasAccessToken || conn.phoneNumberId) && (
                <>
                  <button type="button" disabled={!!busy} onClick={() => run('check', checkConnection, (r) => (r.status === 'CONNECTED' ? 'WhatsApp is connected' : 'WhatsApp did not answer. See the reason above.'))} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#172B5018] text-[#172B50] hover:bg-[#FFF4E8] disabled:opacity-60 text-xs font-bold cursor-pointer">
                    <RefreshCw className={`w-4 h-4 ${busy === 'check' ? 'animate-spin' : ''}`} /> Check again
                  </button>
                  <button type="button" disabled={!!busy} onClick={() => setAskDisconnect(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-60 text-xs font-bold cursor-pointer">
                    <Unplug className="w-4 h-4" /> Disconnect
                  </button>
                </>
              )}
            </div>
          </form>
          {askDisconnect && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run('disconnect', () => disconnect(reason), 'WhatsApp disconnected').then((r) => r && (setAskDisconnect(false), setReason('')));
              }}
              className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 space-y-2"
            >
              <p className="text-xs font-bold text-rose-800">Disconnect WhatsApp? Messages stop going out until you connect again.</p>
              <input className={inputCls} required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (for the activity log)" />
              <div className="flex gap-2">
                <button type="submit" disabled={!!busy} className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer">Disconnect</button>
                <button type="button" onClick={() => setAskDisconnect(false)} className="px-4 py-2 rounded-xl border border-[#172B5018] text-[#172B50] text-xs font-bold cursor-pointer">Cancel</button>
              </div>
            </form>
          )}
        </Card>

        <Card className="space-y-3">
          <h3 className="text-sm font-black text-[#172B50]">Webhook (paste these into Meta)</h3>
          <p className="text-[11px] text-[#172B50]/65">Meta app › WhatsApp › Configuration › Webhook: paste both, then subscribe to the <b>messages</b> field. This is how delivery ticks and parents&apos; replies reach us.</p>
          <CopyRow label="Callback URL" value={conn.webhookUrl} />
          <CopyRow label="Verify token" value={conn.verifyToken} />
        </Card>
      </div>

      <div className="space-y-4">
        <Card className="space-y-3">
          <h3 className="text-sm font-black text-[#172B50]">Send a test message</h3>
          <form onSubmit={sendTest} className="space-y-2.5">
            <label className="block">
              <span className={labelCls}>To (mobile number)</span>
              <input className={inputCls} required value={test.to} onChange={(e) => setTest({ ...test, to: e.target.value })} placeholder="+91 98400 12345" disabled={!connected} />
            </label>
            <label className="block">
              <span className={labelCls}>Approved template</span>
              <input className={inputCls} value={test.templateName} onChange={(e) => setTest({ ...test, templateName: e.target.value })} disabled={!connected} />
            </label>
            <button type="submit" disabled={!connected || !!busy} className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#172B50] hover:bg-[#0f1f3a] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer">
              <Send className="w-4 h-4" /> {busy === 'test' ? 'Sending…' : 'Send test'}
            </button>
            {!connected && <p className="text-[11px] text-[#172B50]/60">Connect WhatsApp first.</p>}
          </form>
          {testResult && (
            <div className={`rounded-xl border px-3 py-2 text-[11px] font-bold ${testResult.status === 'FAILED' ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700'}`}>
              <p className="flex items-center gap-1.5">
                {testResult.status === 'FAILED' ? <XCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
                {testResult.status === 'SENT' ? 'Sent. Check the phone.' : testResult.status === 'QUEUED' ? 'Waiting to send. It will be retried shortly.' : 'Not sent.'}
              </p>
              {testResult.errorText && <p className="mt-1 font-semibold">{testResult.errorText}</p>}
            </div>
          )}
        </Card>
        <Card className="space-y-2.5">
          <h3 className="text-sm font-black text-[#172B50]">Before you connect</h3>
          {['A Meta Business account, verified', 'A Meta app with WhatsApp added', 'A number not used on the WhatsApp app', 'A permanent access token (system user)'].map((t, i) => (
            <div key={t} className="flex items-start gap-2 text-xs text-[#172B50]">
              <span className="w-5 h-5 rounded-full bg-[#FFF4E8] text-[#F4510B] text-[10px] font-black flex items-center justify-center shrink-0">{i + 1}</span>
              <span className="font-semibold">{t}</span>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}

export default function WhatsAppHub() {
  const { activeSubTab, setActiveSubTab } = useCrm();
  const tab = TABS.some((t) => t.id === activeSubTab) ? activeSubTab : 'inbox';
  const Body = { inbox: InboxView, templates: Templates, campaigns: WhatsAppCampaigns, automations: WhatsAppAutomations, connection: Connection }[tab];
  return (
    <div className="space-y-4">
      <PageHeader title="WhatsApp Automation" icon={(p) => <WhatsAppIcon {...p} />} />
      {SAMPLE_TABS.has(tab) && (
        <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-800">
          Sample data: this tab is not connected yet. Connection is live.
        </div>
      )}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => {
          const Icon = t.icon;
          const on = t.id === tab;
          return (
            <button key={t.id} type="button" onClick={() => setActiveSubTab(t.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                on ? 'bg-[#172B50] text-white shadow-xs' : 'bg-white text-[#172B50]/75 border border-[#172B5015] hover:bg-[#E9FBF0] hover:text-[#128C7E]'
              }`}>
              <Icon className="w-4 h-4" />
              {t.label}
              {t.badge && <span className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black flex items-center justify-center ${on ? 'bg-[#25D366] text-white' : 'bg-[#25D366] text-white'}`}>{t.badge}</span>}
            </button>
          );
        })}
      </div>
      <Body />
    </div>
  );
}
