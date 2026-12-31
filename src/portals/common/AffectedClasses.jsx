import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { coachRegister } from '../../services/coachAttendance';

/** The classes the coach is on in the leave days, so the person approving sees who needs a stand-in. */
export default function AffectedClasses({ coachId, from, to }) {
  const query = useQuery({ queryKey: ['coach-attendance', 'leave', coachId, from, to], queryFn: () => coachRegister(from, to || from, coachId) });
  if (query.isLoading) return <p className="text-xs text-[#172B50]/60">Checking classes...</p>;
  if (query.error) return <p className="text-xs text-rose-700">Could not check the classes: {query.error.message}</p>;
  const rows = [...(query.data || [])].sort((a, b) => new Date(a.session.startAt) - new Date(b.session.startAt));
  return (
    <div className="p-3 rounded-xl border border-[#F4510B30] bg-[#FFF4E8] text-[#172B50]">
      <p className="font-extrabold">{rows.length === 0 ? 'No class is affected on these days.' : `${rows.length} ${rows.length === 1 ? 'class is' : 'classes are'} affected`}</p>
      {rows.length > 0 && (
        <ul className="mt-1.5 space-y-1 max-h-28 overflow-y-auto">
          {rows.map((r) => (
            <li key={r.session.id}>{r.session.sessionDate.split('-').reverse().join('-')} · {r.session.batch.name} · {r.session.center.name}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
