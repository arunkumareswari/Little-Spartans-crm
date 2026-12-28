// Save a template's values once; campaigns and automations then start with them.
import React, { useState } from 'react';
import { useCrm } from '../../context/CrmContext';
import Modal from '../../components/common/Modal';
import { saveTemplateMapping } from '../../services/whatsapp';
import WhatsAppTemplateValues from './WhatsAppTemplateValues';
import WhatsAppPhonePreview from './WhatsAppPhonePreview';
import { SAMPLE, SOURCE_LABEL } from './WhatsAppAutomations';

const inputCls = 'w-full px-3 py-2.5 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none';
const labelCls = 'block text-[11px] font-bold text-[#172B50] mb-1.5';

// What each {{n}} means in our own templates (docs: the texts sent to Meta).
const MEANING = {
  demo_confirmation: ['parent_name', 'kid_name', 'demo_date', 'demo_time', 'location'],
  demo_rescheduled: ['parent_name', 'kid_name', 'demo_date', 'demo_time', 'location'],
  class_welcome: ['parent_name', 'kid_name', 'program', 'class_days', 'location', 'first_class'],
  fee_received: ['parent_name', 'amount_paid', 'kid_name', 'paid_for', 'paid_on', 'receipt_no'],
  fee_due: ['parent_name', 'kid_name', 'program', 'due_date'],
  fee_overdue: ['parent_name', 'kid_name', 'program', 'due_date'],
};
const hintOf = (source) => (SAMPLE[source] ? { label: SOURCE_LABEL[source], example: SAMPLE[source] } : null);

export default function WhatsAppTemplateMapping({ template, onClose, onSaved }) {
  const { addToast } = useCrm();
  // Our own templates start with the right values already picked; the Admin checks and saves.
  const meaning = MEANING[template.name]?.length === template.paramCount ? MEANING[template.name] : null;
  const [rows, setRows] = useState(() => Array.from({ length: template.paramCount }, (_, i) => template.params?.[i] || { source: meaning?.[i] || '', text: '' }));
  const [busy, setBusy] = useState(false);
  const ready = rows.every((p) => (p.source === 'custom' ? p.text?.trim() : p.source));
  // Another template: the example of the value picked.
  const hints = rows.map((p, i) => (meaning ? hintOf(meaning[i]) : p.source && hintOf(p.source)));
  const save = async () => {
    setBusy(true);
    try {
      const params = rows.map((p) => (p.source === 'custom' ? { source: 'custom', text: (p.text || '').trim() } : { source: p.source }));
      onSaved(await saveTemplateMapping({ name: template.name, language: template.language, params }));
      addToast('Values saved', 'success');
      onClose();
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal isOpen onClose={onClose} title={template.name} maxWidth="max-w-[1080px]" width="min(1080px, calc(100vw - 32px))">
      <div className="grid gap-6 md:grid-cols-[1fr_290px] lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <WhatsAppTemplateValues rows={rows} options={[['', 'Choose a value'], ...Object.entries(SOURCE_LABEL)]} onChange={setRows} inputCls={inputCls} labelCls={labelCls} hints={hints} />
          <button type="button" disabled={busy || !ready} onClick={save} className="w-full py-2.5 rounded-xl bg-[#F4510B] text-white text-sm font-extrabold disabled:opacity-50 cursor-pointer">
            {busy ? 'Saving...' : 'Save values'}
          </button>
        </div>
        <div>
          <WhatsAppPhonePreview heightCls="h-[min(520px,calc(100dvh-225px))] min-h-[340px]" body={template.body} values={rows.map((p) => (p.source === 'custom' ? p.text : SAMPLE[p.source]))} />
          <p className="mt-2 text-center text-[11px] text-[#172B50]/55">Shown with sample values.</p>
        </div>
      </div>
    </Modal>
  );
}
