// Save a template's values once; campaigns and automations then start with them.
import React, { useState } from 'react';
import { useCrm } from '../../context/CrmContext';
import Modal from '../../components/common/Modal';
import { saveTemplateMapping } from '../../services/whatsapp';
import WhatsAppTemplateValues from './WhatsAppTemplateValues';
import { SOURCE_LABEL } from './WhatsAppAutomations';

const inputCls = 'w-full px-3 py-2.5 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none';
const labelCls = 'block text-[11px] font-bold text-[#172B50] mb-1.5';

export default function WhatsAppTemplateMapping({ template, onClose, onSaved }) {
  const { addToast } = useCrm();
  const [rows, setRows] = useState(() => Array.from({ length: template.paramCount }, (_, i) => template.params?.[i] || { source: 'parent_name', text: '' }));
  const [busy, setBusy] = useState(false);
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
    <Modal isOpen onClose={onClose} title={template.name} maxWidth="max-w-[460px]" width="min(460px, calc(100vw - 32px))">
      <div className="space-y-4">
        <div className="rounded-xl bg-[#E9FBF0] border border-[#25D366]/25 px-3 py-2.5 text-xs text-[#172B50] whitespace-pre-wrap">{template.body}</div>
        <WhatsAppTemplateValues rows={rows} options={Object.entries(SOURCE_LABEL)} onChange={setRows} inputCls={inputCls} labelCls={labelCls} />
        <button type="button" disabled={busy || rows.some((p) => p.source === 'custom' && !p.text?.trim())} onClick={save} className="w-full py-2.5 rounded-xl bg-[#F4510B] text-white text-sm font-extrabold disabled:opacity-50 cursor-pointer">
          {busy ? 'Saving...' : 'Save values'}
        </button>
      </div>
    </Modal>
  );
}
