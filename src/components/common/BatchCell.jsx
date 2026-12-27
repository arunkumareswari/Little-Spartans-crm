import React from 'react';
import { splitBatchName } from '../../features/people/kidAdapter';

/** A batch in a table: its name and its class days in an orange box. */
export default function BatchCell({ name, days }) {
  const batch = splitBatchName(name || '-', days);
  return (
    <>
      <span className="font-semibold text-[#172B50] block">{batch.name}</span>
      {batch.days && (
        <span className="block w-fit mt-0.5 px-1.5 py-px rounded-md text-[9px] leading-3 font-bold border border-[#F4510B] text-[#F4510B] whitespace-nowrap">
          {batch.days}
        </span>
      )}
    </>
  );
}
