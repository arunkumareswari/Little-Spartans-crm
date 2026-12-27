// The academy's locations: name, address, phone and whether new batches can use it.
import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import Modal from '../../../components/common/Modal';
import { Card, ErrorNote, Field, ReasonModal, RowMenu, inputClass, plainButton, primaryButton } from './ui';

const TYPES = ['Center', 'School'];
const addressOf = (c) => [c.address, c.city].map((part) => (part || '').trim().replace(/,+$/, '')).filter(Boolean).join(', ');

/** Only what the form shows is changed; the location's other saved details go back as they were. */
function LocationModal({ location, onSave, onClose }) {
  const [form, setForm] = useState(() => ({
    name: '', address: '', contactPhone: '', courts: [], ...location,
    programTypes: location?.programTypes?.length ? location.programTypes : [TYPES[0]],
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch) => { setForm({ ...form, ...patch }); setError(''); };
  const toggleType = (type) => {
    const next = form.programTypes.includes(type) ? form.programTypes.filter((t) => t !== type) : [...form.programTypes, type];
    if (next.length) set({ programTypes: next });
  };
  const save = async (e) => {
    e.preventDefault();
    if (form.name.trim().length < 2) return setError('Write the location name.');
    setBusy(true);
    const result = await onSave({ ...form, name: form.name.trim(), address: form.address.trim() });
    setBusy(false);
    if (!result.success) return setError(result.error);
    return onClose();
  };
  return (
    <Modal isOpen onClose={onClose} title={location ? 'Edit Location' : 'Add Location'} width="min(520px, calc(100vw - 32px))" maxWidth="max-w-[520px]">
      <form onSubmit={save} noValidate className="space-y-4">
        <Field name="Location Name"><input value={form.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} className={inputClass} /></Field>
        <Field name="Address"><textarea rows={3} value={form.address} maxLength={500} onChange={(e) => set({ address: e.target.value })} className={inputClass} /></Field>
        <Field name="Phone"><input type="tel" value={form.contactPhone} maxLength={20} onChange={(e) => set({ contactPhone: e.target.value })} className={inputClass} /></Field>
        <div role="group" aria-label="Location Type">
          <span className="block text-xs font-bold text-[#172B50] mb-1">Location Type</span>
          <div className="grid grid-cols-2 gap-2">
            {TYPES.map((type) => {
              const on = form.programTypes.includes(type);
              return (
                <button key={type} type="button" aria-pressed={on} onClick={() => toggleType(type)} className={`px-3 py-2 rounded-xl border text-[13px] font-bold cursor-pointer ${on ? 'bg-[#FFF4E8] border-[#F4510B] text-[#F4510B]' : 'bg-white border-[#172B5022] text-[#172B50]'}`}>
                  {type}
                </button>
              );
            })}
          </div>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={plainButton}>Cancel</button>
          <button type="submit" disabled={busy} className={primaryButton}>Save</button>
        </div>
      </form>
    </Modal>
  );
}

export default function LocationsTab({ api }) {
  const [editing, setEditing] = useState(null); // {} = a new one
  const [changing, setChanging] = useState(null); // the location to activate or deactivate
  const isActive = changing?.status === 'Active';
  return (
    <Card
      title={`Locations (${api.locations.length})`}
      actions={<button type="button" onClick={() => setEditing({})} className={primaryButton}><Plus className="w-4 h-4" />Add Location</button>}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px] text-[#172B50]">
          <thead>
            <tr className="bg-[#F8FAFC] text-xs font-bold text-[#172B50]/70">
              {['Location', 'Address', 'Phone', 'Type', 'Status', ''].map((head) => <th key={head || 'actions'} className="px-5 py-3">{head}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#172B5010]">
            {api.locations.map((c) => (
              <tr key={c.id}>
                <td className="px-5 py-3 font-extrabold whitespace-nowrap">{c.name}</td>
                <td className="px-5 py-3 min-w-[220px]">{addressOf(c) || '—'}</td>
                <td className="px-5 py-3 whitespace-nowrap">{c.contactPhone || '—'}</td>
                <td className="px-5 py-3 whitespace-nowrap font-bold">{c.programTypes.join(', ') || '—'}</td>
                <td className="px-5 py-3">
                  <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${c.status === 'Active' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>{c.status}</span>
                </td>
                <td className="px-5 py-3 text-right">
                  <RowMenu label={`Options for ${c.name}`} items={[['Edit', () => setEditing(c)], [c.status === 'Active' ? 'Deactivate' : 'Activate', () => setChanging(c)]]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <LocationModal
          location={editing.id ? editing : null}
          onSave={(form) => (editing.id ? api.updateLocation(editing.id, form) : api.addLocation(form))}
          onClose={() => setEditing(null)}
        />
      )}
      {changing && (
        <ReasonModal
          title={`${isActive ? 'Deactivate' : 'Activate'} ${changing.name}?`}
          message={isActive ? 'New batches cannot be added here. A location that still has open batches cannot be deactivated.' : 'New batches can be added here again.'}
          confirmLabel={isActive ? 'Deactivate' : 'Activate'}
          onConfirm={(reason) => api.toggleLocationStatus(changing.id, reason)}
          onClose={() => setChanging(null)}
        />
      )}
    </Card>
  );
}
