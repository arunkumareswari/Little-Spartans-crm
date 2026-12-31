// Sends one of our approved templates to the person of a chat. Everything created in Meta shows here; only approved ones can be picked.
import { formatWhatsApp } from './whatsappText';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Modal from '../../components/common/Modal';
import AppSelect from '../../components/common/AppSelect';
import { getChatValues, listTemplates, sendReplyTemplate } from '../../services/whatsapp';
import { SOURCE_LABEL } from './WhatsAppAutomations';
import WhatsAppPhonePreview from './WhatsAppPhonePreview';

const NOT_READY = { PENDING: 'Waiting for Meta', REJECTED: 'Rejected by Meta', PAUSED: 'Paused by Meta', DISABLED: 'Turned off by Meta' };

/** What we already know about this kid or enquiry; the rest is typed in. */
function startValues(template, chat, person) {
  const known = { parent_name: chat.parentName || chat.leadName || chat.contactName || chat.profileName, kid_name: person ? person.name : chat.kidNames.join(', '), academy_name: 'Little Spartans', ...person?.values };
  return Array.from({ length: template.paramCount }, (_, i) => {
    const p = template.params?.[i];
    return (p?.source === 'custom' ? p.text : known[p?.source]) || '';
  });
}

/** Of a parent's kids and enquiries, the one we know most of this template's values for (a demo message: the one with the demo). */
function bestPerson(template, people) {
  const score = (p) => (template.params || []).filter(({ source }) => p.values[source]).length;
  return people.reduce((best, p, i) => (score(p) > score(people[best]) ? i : best), 0);
}

export default function WhatsAppSendTemplate({ chat, onClose, onSent }) {
  const query = useQuery({ queryKey: ['whatsapp', 'templates'], queryFn: listTemplates });
  const known = useQuery({ queryKey: ['whatsapp', 'chat-values', chat.id], queryFn: () => getChatValues(chat.id), gcTime: 0 });
  const people = known.data || [];
  const [picked, setPicked] = useState(null);
  const [person, setPerson] = useState(0);
  const [values, setValues] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const pick = (t) => {
    const best = bestPerson(t, people);
    setPicked(t);
    setPerson(best);
    setValues(startValues(t, chat, people[best]));
    setError('');
  };
  const send = async (e) => {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setError('');
    try {
      const sent = await sendReplyTemplate(chat.id, { templateName: picked.name, language: picked.language, params: values.map((v) => v.trim()) });
      onSent();
      if (sent.status === 'FAILED') setError(sent.errorText || 'The message was not sent.');
      else onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const templates = query.data || [];
  return (
    <Modal isOpen onClose={onClose} title={picked ? picked.name : 'Send a template'} {...(picked ? { maxWidth: 'max-w-[1080px]', width: 'min(1080px, calc(100vw - 32px))' } : {})}>
      {(query.isLoading || known.isLoading) && <p className="text-xs text-[#172B50]/60">Loading…</p>}
      {query.isError && <p className="text-xs text-rose-700">{query.error.message}</p>}
      {query.isSuccess && templates.length === 0 && <p className="text-xs text-[#172B50]/70">No templates yet. Open the Templates tab and press Sync from Meta.</p>}
      {known.isError && <p className="mb-2 text-xs text-rose-700">Could not load the details of this parent. Type them in, or close and try again.</p>}
      {!picked && !known.isLoading && (
        <div className="space-y-2">
          {templates.map((t) => {
            const why = t.unsupportedReason || (t.status !== 'APPROVED' && (NOT_READY[t.status] || t.status));
            return (
              <button key={`${t.name}|${t.language}`} type="button" disabled={!!why} onClick={() => pick(t)} className="w-full text-left rounded-xl border border-[#172B5018] px-3.5 py-2.5 enabled:cursor-pointer enabled:hover:bg-[#F4FBF6] enabled:hover:border-[#25D366] disabled:opacity-60 disabled:cursor-not-allowed">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-[#172B50] truncate">{t.name}</span>
                  {why && <span className="text-[10px] font-bold text-amber-700 shrink-0 max-w-[60%] text-right">{why}</span>}
                </span>
                <span className="block mt-1 text-[11px] text-[#172B50]/70 whitespace-pre-wrap">{formatWhatsApp(t.body)}</span>
              </button>
            );
          })}
        </div>
      )}
      {picked && (
        <div className="grid gap-6 md:grid-cols-[1fr_290px] lg:grid-cols-[1fr_360px]">
          <form onSubmit={send} className="space-y-3">
            {people.length > 1 && (
              <label className="block">
                <span className="block text-[11px] font-bold text-[#172B50] mb-1.5">Message about</span>
                <AppSelect
                  aria-label="Message about"
                  className="w-full px-3 py-2.5 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl"
                  value={String(person)}
                  onChange={(e) => {
                    setPerson(Number(e.target.value));
                    setValues(startValues(picked, chat, people[Number(e.target.value)]));
                  }}
                >
                  {people.map((p, i) => <option key={i} value={String(i)}>{`${p.name || 'No name'}${p.enquiry ? ' (enquiry)' : ''}`}</option>)}
                </AppSelect>
              </label>
            )}
            {values.map((v, i) => (
              <label key={i} className="block">
                <span className="block text-[11px] font-bold text-[#172B50] mb-1.5">{SOURCE_LABEL[picked.params?.[i]?.source] || 'Value'} {`{{${i + 1}}}`}</span>
                <input required maxLength={200} value={v} onChange={(e) => setValues(values.map((x, j) => (j === i ? e.target.value : x)))} className="w-full px-3 py-2.5 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#25D366] outline-none" />
              </label>
            ))}
            {error && <p className="text-xs font-bold text-rose-700">{error}</p>}
            <div className="flex justify-between gap-2 pt-1">
              <button type="button" onClick={() => setPicked(null)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#172B5025] text-[#172B50] text-xs font-bold cursor-pointer"><ArrowLeft className="w-3.5 h-3.5" /> Templates</button>
              <button type="submit" disabled={sending || values.some((v) => !v.trim())} className="px-5 py-2 rounded-xl bg-[#25D366] text-white text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">{sending ? 'Sending…' : 'Send'}</button>
            </div>
          </form>
          <WhatsAppPhonePreview heightCls="h-[min(520px,calc(100dvh-225px))] min-h-[340px]" body={picked.body} values={values.map((v) => v.trim())} />
        </div>
      )}
    </Modal>
  );
}
