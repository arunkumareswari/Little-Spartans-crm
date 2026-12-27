// The parent terms and the do's and don'ts. Every change is saved at once.
import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import Modal from '../../components/common/Modal';
import { useTermsApi } from '../../features/access/useTermsApi';
import { Card, ErrorNote, Field, inputClass, plainButton, primaryButton, rowButton } from './settings/ui';

const NAMES = { section: 'Section', dos: 'Do', donts: "Don't" };

/** One section (title + one point per line), or one do / don't. */
function TermsModal({ kind, item, onSave, onClose }) {
  const [title, setTitle] = useState(item?.title || '');
  const [body, setBody] = useState(kind === 'section' ? (item?.points || []).join('\n') : item?.text || '');
  const [error, setError] = useState('');
  const submit = (e) => {
    e.preventDefault();
    const points = body.split('\n').map((p) => p.trim()).filter(Boolean);
    if (kind === 'section' && !title.trim()) return setError('Write the title.');
    if (!points.length) return setError(kind === 'section' ? 'Write at least one point.' : 'Write the rule.');
    onSave(kind === 'section' ? { title: title.trim(), points } : points.join(' '));
    return onClose();
  };
  return (
    <Modal isOpen onClose={onClose} title={`${item ? 'Edit' : 'Add'} ${NAMES[kind]}`}>
      <form onSubmit={submit} className="space-y-4">
        {kind === 'section' && <Field name="Title"><input value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} /></Field>}
        <Field name={kind === 'section' ? 'Points (one per line)' : 'Rule'}>
          <textarea rows={kind === 'section' ? 9 : 3} value={body} onChange={(e) => setBody(e.target.value)} className={`${inputClass} leading-relaxed`} />
        </Field>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={plainButton}>Cancel</button>
          <button type="submit" className={primaryButton}>Save</button>
        </div>
      </form>
    </Modal>
  );
}

export default function TermsManagementModule() {
  const api = useTermsApi();
  const [tab, setTab] = useState('terms');
  const [editing, setEditing] = useState(null); // { kind, item, index }
  const [removing, setRemoving] = useState(null); // { name, run }
  const sections = api.termsDocument.sections;

  const save = (value) => {
    const { kind, item, index } = editing;
    if (kind === 'section') return item ? api.updateTermsSection(item.number, value) : api.addTermsSection(value);
    return item ? api.updateConductRule(kind, index, value) : api.addConductRule(kind, value);
  };
  const buttons = (name, edit, remove) => (
    <div className="flex gap-2 shrink-0">
      <button type="button" aria-label={`Edit ${name}`} onClick={() => setEditing(edit)} className={rowButton}>Edit</button>
      <button type="button" aria-label={`Remove ${name}`} onClick={() => setRemoving({ name, run: remove })} className={rowButton}>Remove</button>
    </div>
  );
  const addButton = (kind, label) => <button type="button" onClick={() => setEditing({ kind })} className={primaryButton}><Plus className="w-4 h-4" />{label}</button>;
  const switcher = (
    <span className="inline-flex gap-2">
      {[['terms', 'Terms & Conditions'], ['rules', "Do's & Don'ts"]].map(([id, label]) => (
        <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className={`px-3 py-1.5 rounded-lg border text-[13px] font-bold cursor-pointer ${tab === id ? 'bg-[#FFF4E8] border-[#F4510B] text-[#F4510B]' : 'border-[#172B5015] text-[#172B50]'}`}>{label}</button>
      ))}
    </span>
  );

  return (
    <div className="space-y-5">
      {api.loadError && <ErrorNote>Could not load: {api.loadError.message}</ErrorNote>}
      <Card title={switcher} actions={tab === 'terms' && addButton('section', 'Add Section')}>
        {tab === 'terms' ? (
          <div className="divide-y divide-[#172B5010]">
            {sections.map((s) => (
              <div key={s.number} className="px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-sm font-extrabold text-[#172B50]">{s.number}. {s.title}</h3>
                  {buttons(s.title, { kind: 'section', item: s }, () => api.deleteTermsSection(s.number))}
                </div>
                <ul className="mt-2 pl-5 space-y-1 list-disc marker:text-[#F4510B] text-[13px] text-[#172B50]/85 leading-relaxed">
                  {s.points.map((p, i) => <li key={i}>{p}</li>)}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 lg:divide-x divide-[#172B5010]">
            {[['dos', "Do's", 'Add Do'], ['donts', "Don'ts", "Add Don't"]].map(([kind, title, addLabel]) => (
              <div key={kind} className="p-5">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-extrabold text-[#172B50]">{title}</h3>
                  {addButton(kind, addLabel)}
                </div>
                <ol className="divide-y divide-[#172B5010]">
                  {api.dosDontsDocument[kind].map((text, index) => (
                    <li key={`${index}-${text}`} className="py-2.5 flex items-start justify-between gap-3 text-[13px] text-[#172B50] leading-relaxed">
                      <span>{index + 1}. {text}</span>
                      {buttons(`${NAMES[kind]} ${index + 1}`, { kind, item: { text }, index }, () => api.deleteConductRule(kind, index))}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        )}
      </Card>
      {editing && <TermsModal kind={editing.kind} item={editing.item} onSave={save} onClose={() => setEditing(null)} />}
      {removing && (
        <Modal isOpen onClose={() => setRemoving(null)} title={`Remove ${removing.name}?`} width="min(420px, calc(100vw - 32px))" maxWidth="max-w-[420px]">
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRemoving(null)} className={plainButton}>Cancel</button>
            <button type="button" onClick={() => { removing.run(); setRemoving(null); }} className={primaryButton}>Remove</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
