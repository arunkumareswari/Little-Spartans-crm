// Holidays: the coming ones first, then the past ones.
import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { todayLocalIso } from '../../../features/scheduling/batchAdapter';
import HolidayModal from '../HolidayModal';
import { Card, ReasonModal, primaryButton, rowButton } from './ui';

function Rows({ items, empty, onRemove }) {
  if (!items.length) return <p className="px-5 py-6 text-[13px] text-[#172B50]/60">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[13px] text-[#172B50]">
        <thead>
          <tr className="bg-[#F8FAFC] text-xs font-bold text-[#172B50]/70">
            {['Date', 'Holiday', 'For', 'Type', ''].map((head) => <th key={head || 'actions'} className="px-5 py-3">{head}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#172B5010]">
          {items.map((h) => (
            <tr key={h.id}>
              <td className="px-5 py-3 whitespace-nowrap">{h.date}</td>
              <td className="px-5 py-3 font-extrabold">{h.name}</td>
              <td className="px-5 py-3">{h.place}</td>
              <td className="px-5 py-3">{h.type}</td>
              <td className="px-5 py-3 text-right"><button type="button" aria-label={`Remove ${h.name}`} onClick={() => onRemove(h)} className={rowButton}>Remove</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function HolidaysTab({ api }) {
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null);
  const today = todayLocalIso();
  const coming = api.holidays.filter((h) => h.to >= today);
  const past = api.holidays.filter((h) => h.to < today).reverse();
  return (
    <div className="space-y-5">
      <Card title="Upcoming Holidays" actions={<button type="button" onClick={() => setAdding(true)} className={primaryButton}><Plus className="w-4 h-4" />Add Holiday</button>}>
        <Rows items={coming} empty="No upcoming holidays." onRemove={setRemoving} />
      </Card>
      {past.length > 0 && <Card title="Past Holidays"><Rows items={past} onRemove={setRemoving} /></Card>}
      {adding && <HolidayModal locations={api.locations.filter((c) => c.status === 'Active')} onSave={api.addAcademicHoliday} onClose={() => setAdding(false)} />}
      {removing && (
        <ReasonModal
          title={`Remove ${removing.name}?`}
          message="Upcoming classes it covered are restored."
          confirmLabel="Remove"
          onConfirm={(reason) => api.deleteAcademicHoliday(removing.id, reason)}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}
