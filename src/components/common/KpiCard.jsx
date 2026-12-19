import React, { useState, useEffect, useRef } from 'react';
import { Sparkles } from 'lucide-react';

export function AnimatedCounter({ value, duration = 1000, padZero = false }) {
  const parseValue = (val) => {
    if (val === null || val === undefined || val === '') return null;
    const str = String(val).trim();
    const cleaned = str.replace(/,/g, '');
    const match = cleaned.match(/^([^0-9.-]*)(-?[0-9]+(?:\.[0-9]+)?)(.*)$/);
    if (!match) return null;

    const prefix = match[1] || '';
    const num = parseFloat(match[2]);
    const suffix = match[3] || '';
    if (isNaN(num)) return null;

    const decParts = match[2].split('.');
    const decimals = decParts.length > 1 ? decParts[1].length : 0;
    const isZeroPadded = padZero || (match[2].length > 1 && match[2].startsWith('0') && !match[2].startsWith('0.'));
    const isCurrency = prefix.includes('₹') || prefix.includes('$') || prefix.toLowerCase().includes('rs');

    return { prefix, num, suffix, decimals, isZeroPadded, isCurrency, raw: str };
  };

  const formatNumber = (num, parsed) => {
    const { prefix, suffix, decimals, isZeroPadded, isCurrency } = parsed;
    let formatted = decimals > 0 ? num.toFixed(decimals) : String(Math.round(num));

    if (isCurrency) {
      const intPart = Math.round(num);
      formatted = intPart.toLocaleString('en-IN');
    } else if (isZeroPadded && Math.round(num) < 10 && Math.round(num) >= 0) {
      formatted = `0${Math.round(num)}`;
    }

    return `${prefix}${formatted}${suffix}`;
  };

  const parsedTarget = parseValue(value);
  const [displayValue, setDisplayValue] = useState(() => {
    if (!parsedTarget) return String(value ?? '');
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return formatNumber(parsedTarget.num, parsedTarget);
    return formatNumber(0, parsedTarget);
  });

  const prevNumRef = useRef(null);
  const animFrameRef = useRef(null);

  useEffect(() => {
    if (!parsedTarget) {
      setDisplayValue(String(value ?? ''));
      prevNumRef.current = null;
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const targetNum = parsedTarget.num;

    // Check if user prefers reduced motion
    if (prefersReducedMotion) {
      setDisplayValue(formatNumber(targetNum, parsedTarget));
      prevNumRef.current = targetNum;
      return;
    }

    // Prevent unnecessary repeated animations during normal component re-renders
    if (prevNumRef.current !== null && prevNumRef.current === targetNum) {
      return;
    }

    // Determine starting number: animate from previous value if available, else from 0
    const startNum = prevNumRef.current !== null ? prevNumRef.current : 0;
    const diff = targetNum - startNum;

    // If no change, ensure correct formatting and exit
    if (diff === 0 && prevNumRef.current !== null) {
      setDisplayValue(formatNumber(targetNum, parsedTarget));
      return;
    }

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
    }

    let startTimestamp = null;
    const animDuration = Math.max(400, duration);

    const step = (timestamp) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const elapsed = timestamp - startTimestamp;
      const progress = Math.min(elapsed / animDuration, 1);

      // Smooth ease-out cubic curve (dynamic start, gentle deceleration to stop)
      const ease = 1 - Math.pow(1 - progress, 3);
      const current = startNum + diff * ease;

      setDisplayValue(formatNumber(current, parsedTarget));

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        setDisplayValue(formatNumber(targetNum, parsedTarget));
        prevNumRef.current = targetNum;
        animFrameRef.current = null;
      }
    };

    animFrameRef.current = requestAnimationFrame(step);

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [value, duration, padZero]);

  return <>{displayValue}</>;
}

const COLOR_THEMES = {
  orange: {
    bgGradient: 'bg-gradient-to-br from-[#FFF5ED] via-[#FFF9F5] to-white',
    border: 'border-[#FED7AA]/70',
    iconBg: 'bg-[#FFE2D1]',
    iconColor: 'text-[#F4510B]',
    waveColor: '#F4510B',
    hoverRing: 'group-hover:border-[#F4510B]/50',
    shadow: 'shadow-[0_8px_25px_rgba(244,81,11,0.06)]',
  },
  blue: {
    bgGradient: 'bg-gradient-to-br from-[#F0F7FF] via-[#F8FBFF] to-white',
    border: 'border-[#BAE6FD]/70',
    iconBg: 'bg-[#D6ECFF]',
    iconColor: 'text-[#0284C7]',
    waveColor: '#0284C7',
    hoverRing: 'group-hover:border-[#0284C7]/50',
    shadow: 'shadow-[0_8px_25px_rgba(2,132,199,0.06)]',
  },
  green: {
    bgGradient: 'bg-gradient-to-br from-[#F0FDF4] via-[#F8FDF9] to-white',
    border: 'border-[#BBF7D0]/70',
    iconBg: 'bg-[#DCFCE7]',
    iconColor: 'text-[#16A34A]',
    waveColor: '#16A34A',
    hoverRing: 'group-hover:border-[#16A34A]/50',
    shadow: 'shadow-[0_8px_25px_rgba(22,163,74,0.06)]',
  },
  purple: {
    bgGradient: 'bg-gradient-to-br from-[#FAF5FF] via-[#FCF9FF] to-white',
    border: 'border-[#E9D5FF]/70',
    iconBg: 'bg-[#F3E8FF]',
    iconColor: 'text-[#9333EA]',
    waveColor: '#9333EA',
    hoverRing: 'group-hover:border-[#9333EA]/50',
    shadow: 'shadow-[0_8px_25px_rgba(147,51,234,0.06)]',
  },
};

export default function KpiCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  trendLabel,
  color = 'orange',
  highlight = false,
  onClick,
  compact = true, // the Dashboard card size (every page uses it)
}) {
  const theme = COLOR_THEMES[color] || COLOR_THEMES.orange;

  // Floating 3D mouse physics
  const [tilt, setTilt] = useState({
    rotateX: 0,
    rotateY: 0,
    glareX: 50,
    glareY: 50,
    isHovered: false,
  });

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const rotateX = (0.5 - y) * 12;
    const rotateY = (x - 0.5) * 12;

    setTilt({
      rotateX: Number(rotateX.toFixed(2)),
      rotateY: Number(rotateY.toFixed(2)),
      glareX: Number((x * 100).toFixed(1)),
      glareY: Number((y * 100).toFixed(1)),
      isHovered: true,
    });
  };

  const handleMouseLeave = () => {
    setTilt({
      rotateX: 0,
      rotateY: 0,
      glareX: 50,
      glareY: 50,
      isHovered: false,
    });
  };

  // Format trend string e.g. "+12%" or "12%" -> "↑ 12%"
  let trendText = null;
  let isPositiveTrend = true;

  if (trend !== undefined && trend !== null && trend !== '') {
    const rawNum = typeof trend === 'number' ? trend : parseFloat(String(trend).replace('%', ''));
    isPositiveTrend = isNaN(rawNum) || rawNum >= 0;
    const absVal = isNaN(rawNum) ? String(trend) : `${Math.abs(rawNum)}%`;
    trendText = `${isPositiveTrend ? '↑' : '↓'} ${absVal}`;
  }

  const transformStyle = tilt.isHovered
    ? `perspective(800px) rotateX(${tilt.rotateX}deg) rotateY(${tilt.rotateY}deg) translateY(-6px) scale(1.025)`
    : 'perspective(800px) rotateX(0deg) rotateY(0deg) translateY(0px) scale(1)';

  return (
    <div
      onClick={onClick}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setTilt((prev) => ({ ...prev, isHovered: true }))}
      onMouseLeave={handleMouseLeave}
      className={`group relative overflow-hidden ${compact ? 'rounded-2xl p-4' : 'rounded-[24px] p-5'} border ${theme.border} ${theme.bgGradient} ${theme.shadow} ${
        theme.hoverRing
      } select-none will-change-transform ${
        onClick ? 'cursor-pointer' : ''
      } ${highlight ? 'ring-2 ring-[#F4510B]' : ''}`}
      style={{
        transform: transformStyle,
        transition: tilt.isHovered
          ? 'transform 0.08s ease-out, box-shadow 0.2s ease-out'
          : 'transform 0.45s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.45s ease',
        transformStyle: 'preserve-3d',
      }}
    >
      {/* Dynamic Specular Spotlight Glare on Hover */}
      {tilt.isHovered && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[24px] z-20 transition-opacity duration-200"
          style={{
            background: `radial-gradient(circle at ${tilt.glareX}% ${tilt.glareY}%, rgba(255, 255, 255, 0.4) 0%, rgba(244, 81, 11, 0.06) 50%, transparent 80%)`,
          }}
        />
      )}

      <div
        className={`relative z-10 flex items-center ${compact ? 'gap-3.5' : 'gap-4'}`}
        style={{
          transform: tilt.isHovered ? 'translateZ(8px)' : 'translateZ(0px)',
          transition: 'transform 0.2s ease',
        }}
      >
        {/* Left: Squircle pastel icon container */}
        {Icon && (
          <div
            className={`${compact ? 'w-11 h-11 rounded-xl' : 'w-13 h-13 sm:w-14 sm:h-14 rounded-2xl'} ${theme.iconBg} flex items-center justify-center shrink-0 shadow-xs transition-transform duration-300 group-hover:scale-110`}
          >
            <Icon className={`${compact ? 'w-5 h-5' : 'w-6 h-6 sm:w-7 sm:h-7'} ${theme.iconColor}`} />
          </div>
        )}

        {/* Right: Numbers, Trend & Title */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className={`${compact ? 'text-2xl' : 'text-2xl sm:text-3xl'} font-black text-[#172B50] tracking-tight leading-none`}>
              <AnimatedCounter value={value} />
            </h3>

            {trendText && (
              <span
                className={`inline-flex items-center text-xs sm:text-[13px] font-extrabold shrink-0 ${
                  isPositiveTrend ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {trendText}
              </span>
            )}

            {!trendText && highlight && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold bg-[#F4510B] text-white animate-pulse">
                <Sparkles className="w-2.5 h-2.5" />
                LIVE
              </span>
            )}
          </div>

          <p className="text-xs sm:text-[13px] font-bold text-[#172B50]/80 tracking-tight mt-1 truncate">
            {title}
          </p>

          {subtitle && (
            <p className="text-[10.5px] font-semibold text-[#172B50]/55 truncate mt-0.5">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {/* Elegant bottom-right curved glowing wave sparkline SVG */}
      <svg
        className={`absolute right-0 bottom-0 ${compact ? 'w-24 h-9' : 'w-28 h-12'} pointer-events-none opacity-85 transition-opacity duration-300 group-hover:opacity-100`}
        viewBox="0 0 120 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`kpi-wave-${color}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={theme.waveColor} stopOpacity="0" />
            <stop offset="30%" stopColor={theme.waveColor} stopOpacity="0.25" />
            <stop offset="70%" stopColor={theme.waveColor} stopOpacity="0.75" />
            <stop offset="100%" stopColor={theme.waveColor} stopOpacity="1" />
          </linearGradient>
          <filter id={`kpi-glow-${color}`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>
        <path
          d="M0 38 C35 38, 55 35, 75 28 C95 21, 108 10, 120 4"
          stroke={`url(#kpi-wave-${color})`}
          strokeWidth="2.75"
          strokeLinecap="round"
          fill="none"
          filter={`url(#kpi-glow-${color})`}
        />
      </svg>
    </div>
  );
}
