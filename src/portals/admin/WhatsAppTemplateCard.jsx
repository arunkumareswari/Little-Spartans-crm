// One template, shown the way the parent sees it in the WhatsApp chat.
import React from 'react';
import { formatWhatsApp } from './whatsappText';
import { CheckCheck } from 'lucide-react';
import { WhatsAppIcon } from '../../components/common/WhatsAppButton';
import { AUTOMATION_TITLE, SOURCE_LABEL } from './WhatsAppAutomations';

/** The message with each {{n}} marked: the name of its value once it is set, else the number. */
function MessageText({ body, params }) {
  return formatWhatsApp(body, (text) => text.split(/(\{\{\d+\}\})/).map((part, i) => {
    const n = /^\{\{(\d+)\}\}$/.exec(part)?.[1];
    if (!n) return part;
    const p = params?.[Number(n) - 1];
    const label = p?.source === 'custom' ? p.text : SOURCE_LABEL[p?.source];
    return <span key={i} className="font-bold text-[#0B6E62]">{label || part}</span>;
  }));
}

export default function WhatsAppTemplateCard({ template: t, badge, onSetValues }) {
  const problem = t.rejectedReason ? `Meta: ${t.rejectedReason}` : t.header ? '' : t.unsupportedReason ? `Cannot be sent: ${t.unsupportedReason}` : '';
  return (
    <article aria-label={t.name} className="flex flex-col overflow-hidden rounded-2xl border border-[#172B5014] bg-white shadow-xs">
      <header className="flex items-center gap-2.5 bg-[#075E54] px-3.5 py-2.5 text-white">
        <span className="w-8 h-8 shrink-0 rounded-full bg-white text-[#25D366] flex items-center justify-center"><WhatsAppIcon className="w-5 h-5" /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-xs font-black truncate">{t.name}</h3>
          <p className="text-[10px] text-white/80">{t.category.charAt(0) + t.category.slice(1).toLowerCase()} · {t.language}</p>
        </div>
        {badge}
      </header>
      <div className="flex-1 bg-[#ECE5DD] px-3.5 py-4">
        <div className="ml-auto w-fit max-w-[92%] rounded-xl rounded-tr-none bg-[#DCF8C6] px-3 pt-2 pb-1.5 text-xs leading-relaxed text-[#172B50] shadow-sm">
          <p className="whitespace-pre-wrap break-words">{t.body ? <MessageText body={t.body} params={t.params} /> : '(no text)'}</p>
          <p aria-hidden="true" className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-[#172B50]/55">10:30 AM <CheckCheck className="w-3.5 h-3.5 text-[#1D9BF0]" strokeWidth={2.5} /></p>
        </div>
      </div>
      {(problem || t.header || (!t.unsupportedReason && t.paramCount > 0)) && (
        <footer className="flex items-center gap-3 px-3.5 py-2.5">
          {((t.header && !(t.fileLocked && !t.paramCount)) || (!t.unsupportedReason && t.paramCount > 0)) && (
            <button type="button" onClick={onSetValues} className="shrink-0 whitespace-nowrap px-3 py-1.5 rounded-xl border border-[#F4510B]/40 text-[#F4510B] text-xs font-bold cursor-pointer hover:bg-[#FFF4E8]">{t.header && !t.fileLocked ? (t.fileName ? 'Change file' : 'Add file') : t.params?.length ? 'Edit values' : 'Set values'}</button>
          )}
          {t.fileLocked && <p className="text-[11px] font-bold text-[#172B50]/65">{`In ${t.automations.map((k) => AUTOMATION_TITLE[k]).join(', ')} automation: file upload is off`}</p>}
          {t.header && !t.fileLocked && <p className="text-[11px] font-bold text-[#172B50]/65 truncate">{t.fileName || `No ${t.header === 'document' ? 'PDF' : t.header} added yet`}</p>}
          {problem && <p className="text-[11px] font-bold text-rose-700">{problem}</p>}
        </footer>
      )}
    </article>
  );
}
