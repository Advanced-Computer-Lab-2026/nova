import React from 'react';

// Nova University at twilight, drawn in SVG (used until a campus photo exists, and under it as a fallback).
// Purely decorative: the parent figure carries the accessible label.
export default function CampusIllustration() {
  const windows = (x, y, cols, rows, w = 10, h = 7, gap = 4) => Array.from({ length: cols * rows }, (_, i) => {
    const c = i % cols; const r = Math.floor(i / cols);
    const lit = (c * 7 + r * 3) % 5 !== 0;
    return <rect key={`${x}-${y}-${i}`} x={x + c * (w + gap)} y={y + r * (h + gap)} width={w} height={h} rx="1" fill={lit ? 'url(#campus-window)' : '#3A3F7A'} opacity={lit ? 0.95 : 0.6} />;
  });
  return (
    <svg className="campus-illustration" viewBox="0 0 800 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="campus-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1B2A6B" /><stop offset=".45" stopColor="#40307A" /><stop offset=".75" stopColor="#8C4C86" /><stop offset="1" stopColor="#E0838E" />
        </linearGradient>
        <radialGradient id="campus-glow" cx=".72" cy=".78" r=".55"><stop offset="0" stopColor="#FFC49A" stopOpacity=".85" /><stop offset="1" stopColor="#FFC49A" stopOpacity="0" /></radialGradient>
        <linearGradient id="campus-window" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFE3A6" /><stop offset="1" stopColor="#F2B45E" /></linearGradient>
        <linearGradient id="campus-glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4C5BB0" /><stop offset="1" stopColor="#262D6E" /></linearGradient>
        <linearGradient id="campus-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#C9D4FF" /><stop offset=".5" stopColor="#8E7BE0" /><stop offset="1" stopColor="#FFB48A" /></linearGradient>
        <linearGradient id="campus-plaza" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6A4D8C" /><stop offset="1" stopColor="#1F2258" /></linearGradient>
        <linearGradient id="campus-trail" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#FF8AC6" stopOpacity="0" /><stop offset=".5" stopColor="#FF9ACB" /><stop offset="1" stopColor="#FFC98F" stopOpacity="0" /></linearGradient>
        <filter id="campus-soft"><feGaussianBlur stdDeviation="6" /></filter>
        <filter id="campus-cloud"><feTurbulence type="fractalNoise" baseFrequency="0.004 0.012" numOctaves="4" seed="3" /><feColorMatrix values="0 0 0 0 1  0 0 0 0 .75  0 0 0 0 .85  0 0 0 2.2 -1.2" /></filter>
      </defs>

      <rect width="800" height="360" fill="url(#campus-sky)" />
      <rect width="800" height="360" fill="url(#campus-glow)" />
      <rect width="800" height="230" filter="url(#campus-cloud)" opacity=".55" />
      {/* Planet and its ring */}
      <circle cx="660" cy="40" r="120" fill="#8E95E6" opacity=".35" />
      <circle cx="660" cy="40" r="120" fill="none" stroke="#FFD8E6" strokeOpacity=".5" strokeWidth="2" />
      <ellipse cx="660" cy="40" rx="190" ry="34" fill="none" stroke="#FFC49A" strokeOpacity=".55" strokeWidth="3" transform="rotate(-14 660 40)" />
      {/* Stars */}
      {[[60, 30], [140, 70], [230, 24], [320, 60], [420, 18], [500, 80], [90, 120], [380, 110], [560, 140]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.3" fill="#FFFFFF" opacity=".85" />)}

      {/* Back buildings */}
      <path d="M0 230 L0 196 Q60 180 120 192 L120 230 Z" fill="#2B2F72" opacity=".9" />
      <rect x="60" y="150" width="90" height="80" rx="6" fill="url(#campus-glass)" />
      {windows(68, 160, 6, 5)}
      {/* The curved ring structure (from the reference) */}
      <ellipse cx="470" cy="150" rx="150" ry="78" fill="none" stroke="url(#campus-ring)" strokeWidth="12" transform="rotate(-22 470 150)" />
      <ellipse cx="470" cy="150" rx="150" ry="78" fill="none" stroke="#FFFFFF" strokeOpacity=".35" strokeWidth="2" transform="rotate(-22 470 150)" />
      <rect x="555" y="70" width="16" height="160" rx="3" fill="#353C88" />
      <rect x="560" y="130" width="120" height="100" rx="8" fill="url(#campus-glass)" />
      {windows(570, 142, 8, 6)}
      {/* Main hall: tiered glass with gold light */}
      <path d="M170 230 L170 176 Q300 150 450 168 L450 230 Z" fill="url(#campus-glass)" />
      <path d="M150 182 Q300 150 470 170" stroke="#C9D4FF" strokeOpacity=".7" strokeWidth="5" fill="none" />
      {windows(184, 184, 17, 3, 12, 9, 3)}
      <path d="M240 160 Q330 136 430 150 L430 160 Q330 146 240 170 Z" fill="#5C6BC0" opacity=".9" />
      {/* Trees */}
      {[[40, 222], [150, 226], [470, 224], [700, 222], [760, 226]].map(([x, y]) => <g key={x}><rect x={x - 1.5} y={y - 6} width="3" height="10" fill="#1E1C4A" /><circle cx={x} cy={y - 12} r="10" fill="#22285E" /></g>)}

      {/* Plaza with reflections and light trails */}
      <rect y="230" width="800" height="130" fill="url(#campus-plaza)" />
      <rect x="170" y="232" width="280" height="60" fill="#F2B45E" opacity=".18" filter="url(#campus-soft)" />
      <rect x="560" y="232" width="120" height="70" fill="#F2B45E" opacity=".16" filter="url(#campus-soft)" />
      <path d="M-20 330 C 220 270, 520 262, 820 300" stroke="url(#campus-trail)" strokeWidth="2.5" fill="none" />
      <path d="M-20 352 C 260 300, 560 296, 820 336" stroke="url(#campus-trail)" strokeWidth="1.6" fill="none" />
      <path d="M120 360 C 360 318, 620 316, 820 352" stroke="url(#campus-trail)" strokeWidth="1" fill="none" />
      <rect y="230" width="800" height="2" fill="#FFD9B0" opacity=".5" />
    </svg>
  );
}
