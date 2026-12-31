// The template and its values for a test message: hello_world, or any approved template we have synced.
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import AppSelect from '../../components/common/AppSelect';
import { listTemplates } from '../../services/whatsapp';
import { SAMPLE } from './WhatsAppAutomations';

export const HELLO = { templateName: 'hello_world', language: 'en_US', params: [] };
const keyOf = (name, language) => `${name}|${language}`;

export default function WhatsAppTestTemplate({ value, onChange, disabled, inputCls, labelCls }) {
  const query = useQuery({ queryKey: ['whatsapp', 'templates'], queryFn: listTemplates });
  const usable = (query.data || []).filter((t) => t.status === 'APPROVED' && !t.unsupportedReason && t.name !== HELLO.templateName);

  const pick = (key) => {
    const t = usable.find((x) => keyOf(x.name, x.language) === key);
    if (!t) return onChange(HELLO);
    // Start from the saved values, filled with sample data the Admin can change.
    const params = Array.from({ length: t.paramCount }, (_, i) => {
      const saved = t.params?.[i];
      return (saved?.source === 'custom' ? saved.text : SAMPLE[saved?.source]) || '';
    });
    return onChange({ templateName: t.name, language: t.language, params });
  };

  return (
    <>
      <label className="block">
        <span className={labelCls}>Approved template</span>
        <AppSelect className={inputCls} aria-label="Approved template" disabled={disabled} value={keyOf(value.templateName, value.language)} onChange={(e) => pick(e.target.value)}>
          <option value={keyOf(HELLO.templateName, HELLO.language)}>hello_world (en_US)</option>
          {usable.map((t) => <option key={keyOf(t.name, t.language)} value={keyOf(t.name, t.language)}>{`${t.name} (${t.language})`}</option>)}
        </AppSelect>
      </label>
      {value.params.map((p, i) => (
        <label key={i} className="block">
          <span className={labelCls}>{`Value for {{${i + 1}}}`}</span>
          <input className={inputCls} required maxLength={200} disabled={disabled} value={p} onChange={(e) => onChange({ ...value, params: value.params.map((x, j) => (j === i ? e.target.value : x)) })} />
        </label>
      ))}
    </>
  );
}
