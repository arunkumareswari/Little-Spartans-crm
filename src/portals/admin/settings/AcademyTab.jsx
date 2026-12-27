// The academy's name and contact details. The name, phone and email are printed on the fee receipts.
import React, { useState } from 'react';
import { useAcademyProfileApi } from '../../../features/reports/useAcademyProfileApi';
import { Card, ErrorNote, Field, inputClass, plainButton, primaryButton } from './ui';

const EMPTY = { name: 'Little Spartans Sports Academy', tagline: '', phone: '', email: '', website: '' };

export default function AcademyTab() {
  const { profile, loadError, updateAcademyGeneralInfo } = useAcademyProfileApi();
  const [changes, setChanges] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saved = { ...EMPTY, ...profile };
  const form = { ...saved, ...changes };
  const isChanged = Object.keys(changes).some((key) => changes[key].trim() !== saved[key]);

  const input = (key, props = {}) => (
    <input value={form[key]} onChange={(e) => { setChanges({ ...changes, [key]: e.target.value }); setError(''); }} className={inputClass} {...props} />
  );
  const save = async (e) => {
    e.preventDefault();
    const next = Object.fromEntries(Object.keys(EMPTY).map((key) => [key, form[key].trim()]));
    if (next.name.length < 2 || !next.email) return setError('Write the academy name and email.');
    if (next.website && !/^https?:\/\//i.test(next.website)) next.website = `https://${next.website}`;
    setBusy(true);
    const ok = await updateAcademyGeneralInfo(next);
    setBusy(false);
    if (ok) setChanges({});
    return undefined;
  };

  return (
    <Card title="Academy Details">
      <form onSubmit={save} noValidate className="p-5 space-y-4">
        {loadError && <ErrorNote>Could not load: {loadError.message}</ErrorNote>}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field name="Academy Name">{input('name', { maxLength: 120 })}</Field>
          <Field name="Tagline">{input('tagline', { maxLength: 200 })}</Field>
          <Field name="Phone">{input('phone', { type: 'tel', maxLength: 30 })}</Field>
          <Field name="Email">{input('email', { type: 'email', maxLength: 254 })}</Field>
          <Field name="Website">{input('website', { maxLength: 190 })}</Field>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex justify-end gap-2">
          {isChanged && <button type="button" onClick={() => { setChanges({}); setError(''); }} className={plainButton}>Cancel</button>}
          <button type="submit" disabled={!isChanged || busy || profile === undefined} className={primaryButton}>Save</button>
        </div>
      </form>
    </Card>
  );
}
