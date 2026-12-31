// WhatsApp automations: messages that go on their own. Payment receipt and pack activated (when it happens),
// demo booked and demo date changed (when it happens), fee due reminder and overdue alert (a daily check after 9 AM). Contract: server whatsapp.routes.ts
import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlarmClock, AlertTriangle, ArrowLeft, BadgeCheck, CalendarCheck, CalendarClock, CheckCheck, Eye, Receipt, Save, Send, Settings2, XCircle } from 'lucide-react';
import AppSelect from '../../components/common/AppSelect';
import { listAutomations, listTemplates, updateAutomation } from '../../services/whatsapp';
import { useCrm } from '../../context/CrmContext';
import WhatsAppPhonePreview from './WhatsAppPhonePreview';
import WhatsAppTemplateValues from './WhatsAppTemplateValues';

const META = {
  PAYMENT_RECEIPT: { title: 'Payment receipt', when: 'Right after a payment is recorded.', icon: Receipt, tone: 'bg-emerald-50 text-emerald-600' },
  PACK_ACTIVATED: { title: 'Pack activated', when: 'When a kid’s pack becomes active (new or renewed).', icon: BadgeCheck, tone: 'bg-sky-50 text-sky-600' },
  FEE_DUE_REMINDER: { title: 'Fee due reminder', when: 'Days before the fee is due, once, after 9 AM.', icon: AlarmClock, tone: 'bg-amber-50 text-amber-600' },
  FEE_OVERDUE: { title: 'Fee overdue alert', when: 'Days after the due date if still unpaid, once, after 9 AM.', icon: AlertTriangle, tone: 'bg-rose-50 text-rose-600' },
  DEMO_BOOKED: { title: 'Demo confirmation', when: 'Right after a demo is booked.', icon: CalendarCheck, tone: 'bg-violet-50 text-violet-600' },
  DEMO_RESCHEDULED: { title: 'Demo date changed', when: 'Right after a demo is moved to another date or time.', icon: CalendarClock, tone: 'bg-indigo-50 text-indigo-600' },
};
export const SOURCE_LABEL = {
  parent_name: 'Parent name',
  kid_name: 'Kid name',
  amount_paid: 'Amount paid',
  receipt_no: 'Receipt number',
  paid_for: 'Paid for (plan)',
  start_date: 'Plan start date',
  period: 'Months paid for',
  paid_on: 'Paid on',
  program: 'Program',
  batch: 'Batch',
  location: 'Location',
  class_days: 'Class days and time',
  first_class: 'First class date',
  due_date: 'Due date',
  days_overdue: 'Days overdue',
  offer_name: 'Offer name',
  offer_discount: 'Offer discount',
  offer_ends: 'Offer last date',
  offer_code: 'Offer code',
  demo_date: 'Demo date',
  demo_time: 'Demo time',
  academy_name: 'Academy name',
  academy_phone: 'Academy phone',
  custom: 'Custom text',
};
export const SAMPLE = {
  parent_name: 'Priya', kid_name: 'Arjun', amount_paid: '3,000', receipt_no: 'LS-RCPT-2627-0042', paid_for: 'Monthly Plan', start_date: '5 Jan 2027', period: 'Jan–Mar 2027',
  paid_on: '5 Jan', program: 'Football', batch: 'Football U10', location: 'KK Nagar', class_days: 'Tue, Thu 5:00 PM', first_class: '7 Jan',
  due_date: '1 Feb', days_overdue: '9', demo_date: 'Thu 7 Jan', demo_time: '5:00 PM', academy_name: 'Little Spartans', academy_phone: '+91 98400 12345',
  offer_name: 'New Year Offer', offer_discount: '10%', offer_ends: '31 Jan', offer_code: 'NEW10',
};
const DAYS = { FEE_DUE_REMINDER: { min: 0, max: 30, label: 'Days before the due date' }, FEE_OVERDUE: { min: 8, max: 60, label: 'Days after the due date' } };
const ONCE_PER = { PAYMENT_RECEIPT: 'payment', PACK_ACTIVATED: 'pack', DEMO_BOOKED: 'demo', DEMO_RESCHEDULED: 'date change' };
const keyOf = (t) => `${t.name}|${t.language}`;
const inputCls = 'w-full px-3 py-2.5 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none';
const labelCls = 'block text-[11px] font-bold text-[#172B50] mb-1.5';

function Toggle({ on, disabled, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${on ? 'bg-[#25D366]' : 'bg-[#172B5026]'}`}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
    </button>
  );
}

function Editor({ automation: a, templates, onDone }) {
  const { addToast } = useCrm();
  const approved = templates.filter((t) => t.status === 'APPROVED' && (!t.unsupportedReason || (t.needsDocument && a.key === 'PAYMENT_RECEIPT')));
  const [templateKey, setTemplateKey] = useState(a.templateName ? `${a.templateName}|${a.templateLanguage}` : '');
  const [params, setParams] = useState(a.params);
  const [offset, setOffset] = useState(a.offsetDays);
  const [busy, setBusy] = useState(false);
  const template = approved.find((t) => keyOf(t) === templateKey);
  const n = template?.paramCount || 0;
  // What was chosen here, else what is saved on the template, else a guess.
  const usable = (p) => (p && a.sources.includes(p.source) ? p : null);
  const rows = Array.from({ length: n }, (_, i) => usable(params[i]) || usable(template.params?.[i]) || { source: a.sources[Math.min(i, a.sources.length - 2)], text: '' });
  const days = DAYS[a.key];
  const m = META[a.key];
  const ready = !!template && rows.every((p) => p.source !== 'custom' || p.text?.trim());

  const save = async (enabled) => {
    setBusy(true);
    try {
      await updateAutomation(a.key, {
        enabled,
        ...(template ? { templateName: template.name, language: template.language } : {}),
        params: rows.map((p) => (p.source === 'custom' ? { source: 'custom', text: p.text.trim() } : { source: p.source })),
        ...(days ? { offsetDays: Number(offset) } : {}),
      });
      addToast(enabled ? `${m.title} is on` : `${m.title} saved (off)`, 'success');
      onDone();
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <button type="button" onClick={onDone} className="inline-flex items-center gap-1.5 text-xs font-bold text-[#172B50] hover:text-[#F4510B] cursor-pointer">
        <ArrowLeft className="w-4 h-4" /> Back to automations
      </button>
      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-[#172B500F]">
          <span className={`w-10 h-10 rounded-xl flex items-center justify-center ${m.tone}`}><m.icon className="w-5 h-5" /></span>
          <div>
            <h2 className="text-base font-black text-[#172B50]">{m.title}</h2>
            <p className="text-[11px] text-[#172B50]/60">{m.when}</p>
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 p-5">
          <div className="rounded-2xl border border-[#172B5014] bg-[#FFFCF8] p-4 sm:p-5 space-y-4 min-w-0">
            <label className="block">
              <span className={labelCls}>Message template *</span>
              <AppSelect value={templateKey} onChange={(e) => { setTemplateKey(e.target.value); setParams([]); }}>
                <option value="">{approved.length ? 'Select a template…' : 'No approved templates yet'}</option>
                {approved.map((t) => <option key={keyOf(t)} value={keyOf(t)}>{`${t.name} (${t.language})`}</option>)}
              </AppSelect>
              {approved.length === 0 && <span className="block mt-1 text-[11px] text-rose-700">Sync templates on the Templates tab first. Only approved ones can be used.</span>}
            </label>
            {rows.length > 0 && <WhatsAppTemplateValues rows={rows} options={a.sources.map((s) => [s, SOURCE_LABEL[s] || s])} onChange={setParams} inputCls={inputCls} labelCls={labelCls} />}
            {days && (
              <label className="block max-w-[220px]">
                <span className={labelCls}>{days.label}</span>
                <input type="number" className={inputCls} min={days.min} max={days.max} value={offset} onChange={(e) => setOffset(e.target.value)} />
                <span className="block mt-1 text-[11px] text-[#172B50]/55">{days.min} to {days.max} days.</span>
              </label>
            )}
            <p className="text-[11px] text-[#172B50]/60">
              {a.key.startsWith('DEMO_') ? 'Goes to the enquiry’s parent with WhatsApp consent, once per ' : 'Goes to each kid’s primary parent with WhatsApp consent, once per '}
              {ONCE_PER[a.key] || 'due date'}.
              Only what happens after you turn it on is sent: nothing goes out for older payments or kids already late.
            </p>
          </div>
          <div className="lg:border-l lg:border-[#172B500F] lg:pl-6">
            <WhatsAppPhonePreview body={template?.body} values={rows.map((p) => (p.source === 'custom' ? p.text : SAMPLE[p.source]))} />
            <p className="mt-2 text-center text-[11px] text-[#172B50]/55">Shown with sample values.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-4 border-t border-[#172B500F]">
          <button type="button" onClick={onDone} className="px-4 py-2 rounded-xl border border-[#172B5018] text-[#172B50] text-xs font-bold cursor-pointer hover:bg-[#FFF9F2]">Cancel</button>
          <button type="button" disabled={busy || !ready} onClick={() => save(a.enabled)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#F4510B]/40 text-[#F4510B] text-xs font-bold cursor-pointer hover:bg-[#FFF4E8] disabled:opacity-50">
            <Save className="w-4 h-4" /> Save{a.enabled ? '' : ' (stay off)'}
          </button>
          {!a.enabled && (
            <button type="button" disabled={busy || !ready} onClick={() => save(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#1ebe5a] text-white text-xs font-bold cursor-pointer disabled:opacity-50">
              <Send className="w-4 h-4" /> Save and turn on
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function WhatsAppAutomations() {
  const { addToast } = useCrm();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(null);
  const [busyKey, setBusyKey] = useState('');
  const query = useQuery({ queryKey: ['whatsapp', 'automations'], queryFn: listAutomations });
  const templates = useQuery({ queryKey: ['whatsapp', 'templates'], queryFn: listTemplates });
  const items = query.data || [];
  const done = () => {
    setEditing(null);
    qc.invalidateQueries({ queryKey: ['whatsapp', 'automations'] });
  };

  const flip = async (a) => {
    if (!a.enabled && !a.templateName) {
      setEditing(a.key);
      return;
    }
    setBusyKey(a.key);
    try {
      await updateAutomation(a.key, { enabled: !a.enabled, ...(a.templateName ? { templateName: a.templateName, language: a.templateLanguage } : {}), params: a.params, offsetDays: a.offsetDays });
      addToast(`${META[a.key].title} is ${a.enabled ? 'off' : 'on'}`, 'success');
      done();
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setBusyKey('');
    }
  };

  const current = items.find((a) => a.key === editing);
  if (current) return <Editor automation={current} templates={templates.data || []} onDone={done} />;

  return (
    <div className="space-y-4">
      <p className="text-xs text-[#172B50]/65">Messages that go on their own. Each stays off until you pick an approved template and turn it on.</p>
      {query.isLoading && <p className="text-xs text-[#172B50]/60">Loading…</p>}
      {query.isError && <p className="text-xs text-rose-700">{query.error.message}</p>}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {items.map((a) => {
          const m = META[a.key];
          return (
            <div key={a.key} className="bg-white rounded-2xl border border-[#172B5014] shadow-xs p-5 space-y-4">
              <div className="flex items-start gap-3">
                <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${m.tone}`}><m.icon className="w-5 h-5" /></span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-black text-[#172B50]">{m.title}</h3>
                  <p className="text-[11px] text-[#172B50]/60">
                    {DAYS[a.key] ? `${a.offsetDays} ${a.key === 'FEE_OVERDUE' ? 'days after' : 'days before'} the due date, once, after 9 AM.` : m.when}
                  </p>
                </div>
                <Toggle on={a.enabled} disabled={busyKey === a.key} onChange={() => flip(a)} label={`${m.title} on or off`} />
              </div>
              <div className="flex items-center justify-between gap-2">
                {a.templateName ? (
                  <code className="px-2 py-1 rounded-lg bg-[#172B500A] border border-[#172B5014] text-[11px] text-[#172B50] truncate">{a.templateName}</code>
                ) : (
                  <span className="text-[11px] font-bold text-[#172B50]/50">No template yet</span>
                )}
                <button type="button" onClick={() => setEditing(a.key)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#F4510B]/40 bg-[#FFF4E8] text-[#F4510B] text-[11px] font-bold hover:bg-[#F4510B] hover:text-white cursor-pointer">
                  <Settings2 className="w-3.5 h-3.5" /> {a.templateName ? 'Edit' : 'Set up'}
                </button>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center">
                {[['Sent', a.last30.sent, Send, 'text-sky-600'], ['Delivered', a.last30.delivered, CheckCheck, 'text-emerald-600'], ['Read', a.last30.read, Eye, 'text-violet-600'], ['Failed', a.last30.failed, XCircle, 'text-rose-600']].map(([k, v, Icon, cls]) => (
                  <div key={k} className="rounded-xl bg-[#FFF9F2] border border-[#172B500F] py-2">
                    <p className={`text-base font-black ${cls}`}>{v}</p>
                    <p className="text-[10px] font-bold text-[#172B50]/55 flex items-center justify-center gap-1"><Icon className="w-3 h-3" /> {k}</p>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-[#172B50]/45">Last 30 days{a.last30.queued ? ` · ${a.last30.queued} waiting to send` : ''}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
