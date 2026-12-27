// Who changed what, in plain words. Logins are a separate list so they do not hide the changes.
import React, { useState } from 'react';
import { Download } from 'lucide-react';
import AppSelect from '../../../components/common/AppSelect';
import { when } from '../../../features/access/auditText';
import { useSettingsAuditApi } from '../../../features/access/useSettingsAuditApi';
import { csvLine } from '../../../features/reports/exportOptions';
import { todayLocalIso } from '../../../features/scheduling/batchAdapter';
import { Card, ErrorNote, inputClass, rowButton } from './ui';

export default function ActivityTab() {
  const [show, setShow] = useState('changes');
  const [search, setSearch] = useState('');
  const { logs, isLoading, loadError } = useSettingsAuditApi(show);
  const q = search.trim().toLowerCase();
  const rows = logs.filter((l) => `${l.user} ${l.action} ${l.reason}`.toLowerCase().includes(q));

  const download = () => {
    // R2-03: csvLine quotes each cell and stops text from running as a spreadsheet formula.
    const lines = [csvLine(['Date & Time', 'Who', 'Role', 'What', 'Reason']), ...rows.map((l) => csvLine([when(l.timestamp), l.user, l.role, l.action, l.reason]))];
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `Activity_${todayLocalIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card
      title="Activity History"
      actions={(
        <>
          <input type="search" aria-label="Search activity" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className={`${inputClass} !w-52`} />
          <AppSelect aria-label="Show" value={show} onChange={(e) => setShow(e.target.value)} className={`${inputClass} !w-36`}>
            <option value="changes">Changes</option>
            <option value="logins">Logins</option>
          </AppSelect>
          <button type="button" disabled={!rows.length} onClick={download} className={`${rowButton} inline-flex items-center gap-1.5 !py-2 disabled:opacity-50`}><Download className="w-3.5 h-3.5" />Download</button>
        </>
      )}
    >
      {loadError && <div className="p-5"><ErrorNote>Could not load: {loadError.message}</ErrorNote></div>}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px] text-[#172B50]">
          <thead>
            <tr className="bg-[#F8FAFC] text-xs font-bold text-[#172B50]/70">
              {['Date & Time', 'Who', 'What', 'Reason'].map((head) => <th key={head} className="px-5 py-3">{head}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#172B5010]">
            {rows.map((l) => (
              <tr key={l.id}>
                <td className="px-5 py-3 whitespace-nowrap">{when(l.timestamp)}</td>
                <td className="px-5 py-3 whitespace-nowrap">{l.user}</td>
                <td className="px-5 py-3 font-bold">{l.action}</td>
                <td className="px-5 py-3">{l.reason || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && !loadError && <p className="px-5 py-6 text-[13px] text-[#172B50]/60">{isLoading ? 'Loading…' : 'Nothing to show.'}</p>}
    </Card>
  );
}
