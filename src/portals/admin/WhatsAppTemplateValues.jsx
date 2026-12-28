// Which value goes into each {{n}} of a template. Used by campaigns, automations and the Templates tab.
import React from 'react';
import AppSelect from '../../components/common/AppSelect';

/** [[source, label]] pairs; `rows` = [{ source, text }]. */
export default function WhatsAppTemplateValues({ rows, options, onChange, inputCls, labelCls }) {
  const setRow = (i, patch) => onChange(rows.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  return (
    <div className="space-y-2.5">
      <span className={labelCls}>Values in the message</span>
      {rows.map((p, i) => (
        <div key={i} className="grid grid-cols-[48px_1fr] gap-2 items-start">
          <span className="mt-2.5 text-[11px] font-black text-[#F4510B]">{`{{${i + 1}}}`}</span>
          <div className="space-y-1.5">
            <AppSelect className={inputCls} aria-label={`Value for {{${i + 1}}}`} value={p.source} onChange={(e) => setRow(i, { source: e.target.value })}>
              {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </AppSelect>
            {p.source === 'custom' && <input className={inputCls} maxLength={200} value={p.text || ''} onChange={(e) => setRow(i, { text: e.target.value })} placeholder="Same text for everyone" />}
          </div>
        </div>
      ))}
    </div>
  );
}
