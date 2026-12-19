// The Dashboard's compact KPI card: icon on the left, title and number beside it, a small chip, a wave at the bottom.
import React from 'react';
import { AnimatedCounter } from './KpiCard';

const THEMES = {
  orange: { cardBg: 'bg-[#FFF1E6]', iconBg: 'bg-[#FFE2CC]', iconColor: 'text-[#F4510B]', stroke: '#F4510B', chip: 'bg-[#F4510B]/10 text-[#C2410C]' },
  green: { cardBg: 'bg-[#ECFDF3]', iconBg: 'bg-[#D1FADF]', iconColor: 'text-[#16A34A]', stroke: '#16A34A', chip: 'bg-emerald-50 text-emerald-700' },
  amber: { cardBg: 'bg-[#FFF8E6]', iconBg: 'bg-[#FEF0C7]', iconColor: 'text-[#D97706]', stroke: '#D97706', chip: 'bg-amber-50 text-amber-700' },
  blue: { cardBg: 'bg-[#EAF4FF]', iconBg: 'bg-[#D6E9FF]', iconColor: 'text-[#2563EB]', stroke: '#2563EB', chip: 'bg-blue-50 text-blue-700' },
  red: { cardBg: 'bg-[#FEF0F0]', iconBg: 'bg-[#FEDADA]', iconColor: 'text-[#DC2626]', stroke: '#DC2626', chip: 'bg-red-50 text-red-700' },
  purple: { cardBg: 'bg-[#F3EAFE]', iconBg: 'bg-[#E5D3FD]', iconColor: 'text-[#9333EA]', stroke: '#9333EA', chip: 'bg-purple-50 text-purple-700' },
};
const WAVE = 'M0,26 Q25,18 50,22 T100,12 T150,18 T200,8';

export default function CompactKpiCard({ title, value, chip, icon: Icon, color = 'orange', onClick, active = false }) {
  const t = THEMES[color] || THEMES.orange;
  const fillId = `compactKpi-${color}`;
  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
      className={`${t.cardBg} rounded-2xl border shadow-xs overflow-hidden relative pt-4 px-4 pb-0 flex flex-col justify-between ${
        active ? 'border-[#F4510B] ring-2 ring-[#F4510B]/30' : 'border-[#172B5012]'
      } ${onClick ? 'cursor-pointer hover:shadow-md transition-shadow' : ''}`}
    >
      <div className="flex items-center gap-3.5 z-10">
        <div className={`w-11 h-11 rounded-xl ${t.iconBg} flex items-center justify-center shrink-0`}>
          <Icon className={`w-5 h-5 ${t.iconColor}`} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-[#172B50]/75 truncate">{title}</p>
          <div className="flex items-center gap-2 mt-0.5 min-w-0">
            <span className="text-2xl font-black text-[#172B50] leading-none">
              {typeof value === 'number' ? <AnimatedCounter value={value} /> : value}
            </span>
            {chip && <span className={`truncate px-2 py-0.5 rounded-full text-[10px] font-extrabold ${t.chip}`}>{chip}</span>}
          </div>
        </div>
      </div>
      <div className="mt-2 -mx-4 h-7">
        <svg viewBox="0 0 200 32" preserveAspectRatio="none" className="w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={t.stroke} stopOpacity="0.22" />
              <stop offset="100%" stopColor={t.stroke} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${WAVE} L200,32 L0,32 Z`} fill={`url(#${fillId})`} />
          <path d={WAVE} fill="none" stroke={t.stroke} strokeWidth="2.4" strokeLinecap="round" strokeOpacity="0.7" />
        </svg>
      </div>
    </div>
  );
}
