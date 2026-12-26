import React from 'react';

/** The kid's photo, or the first letter of the name when there is none. `size` holds the width and height classes. */
export default function KidAvatar({ student, size = 'w-8 h-8' }) {
  if (student.avatar) return <img src={student.avatar} alt="" className={`${size} rounded-xl object-cover ring-1 ring-[#172B5015] shrink-0`} />;
  return (
    <span aria-hidden="true" className={`${size} rounded-xl bg-[#FFF4E8] text-[#F4510B] font-black text-sm flex items-center justify-center shrink-0`}>
      {(student.name || 'K').charAt(0).toUpperCase()}
    </span>
  );
}
