// The demo date and time from the program's real classes at the centre (staff screens).
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { listDemoOpenings } from '../../services/demos';
import DemoSlotPicker from './DemoSlotPicker';

/** When the program has no class there yet, staff can still pick any day and time. */
export default function DemoClassPicker({ centerId, programId, disabled = false, ...picker }) {
  const ready = Boolean(centerId && programId) && !disabled;
  const query = useQuery({ queryKey: ['demos', 'openings', centerId, programId], queryFn: () => listDemoOpenings(centerId, programId), enabled: ready });
  const classes = query.data || [];
  const note = 'mt-1 text-[11px] text-[#172B50]/60';
  return (
    <div>
      <DemoSlotPicker {...picker} classes={classes.length > 0 ? classes : null} disabled={!ready || query.isLoading} />
      {ready && query.isLoading && <p className={note}>Loading class times...</p>}
      {ready && query.error && <p role="alert" className="mt-1 text-[11px] font-semibold text-red-600">Could not load the class times. {query.error.message}</p>}
      {ready && query.data && classes.length === 0 && <p className={note}>No class planned here for this program yet, so any date and time can be picked.</p>}
    </div>
  );
}
