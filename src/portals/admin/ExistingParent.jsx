// A kid enrolled with a phone number already on record joins that parent: say so before saving.
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { lookupParent } from '../../services/kids';

export default function ExistingParent({ phone }) {
  const digits = String(phone || '').replace(/\D/g, '');
  const complete = digits.length === 10 || (digits.length === 12 && digits.startsWith('91'));
  const { data, error } = useQuery({ queryKey: ['parents', 'lookup', digits], queryFn: () => lookupParent(phone), enabled: complete, retry: false });
  if (!complete) return null;
  if (error) return <p role="alert" className="mt-1 text-[11px] font-semibold text-rose-700">{error.message}</p>;
  if (!data?.found) return null;
  const kids = data.kids.map((k) => `${k.firstName} (${k.code})`).join(', ');
  return (
    <p role="status" className="mt-1 text-[11px] font-semibold text-amber-700">
      This number is already {data.fullName}&apos;s{kids ? `, parent of ${kids}` : ''}. The kid is added under this parent; the name typed here is not used.
    </p>
  );
}
