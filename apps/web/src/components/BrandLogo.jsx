import React from 'react';

export function BrandLogo({ size = 36, showWordmark = true, subtitle = null }) {
  return (
    <div className="flex items-center gap-3">
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        role="img"
        aria-label="NORTHACTIVE Logo"
        className="shrink-0"
      >
        <title>NORTHACTIVE</title>
        <defs>
          <linearGradient id="naGoldGrad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F6D992" />
            <stop offset="50%" stopColor="#DDA94B" />
            <stop offset="100%" stopColor="#B88228" />
          </linearGradient>
          <linearGradient id="naGoldDark" x1="8" y1="8" x2="32" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C89337" />
            <stop offset="100%" stopColor="#8F6319" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="38" height="38" rx="9" fill="#0B1324" stroke="url(#naGoldGrad)" strokeOpacity="0.4" />
        {/* Left & diagonal sculpted ribbon of N */}
        <path
          d="M10 30V11.5C10 10.67 10.67 10 11.5 10H14.2C14.78 10 15.31 10.3 15.6 10.8L24.5 24.8V10H29.5V28.5C29.5 29.33 28.83 30 28 30H25.3C24.72 30 24.19 29.7 23.9 29.2L15 15.2V30H10Z"
          fill="url(#naGoldGrad)"
        />
        <path d="M15 15.2L23.9 29.2L24.5 24.8L15.6 10.8L15 15.2Z" fill="url(#naGoldDark)" opacity="0.55" />
      </svg>

      {showWordmark && (
        <div className="leading-tight">
          <div className="text-base font-bold tracking-[0.14em] uppercase">
            <span className="text-[#F8F4EA]">NORTH</span>
            <span className="bg-gradient-to-r from-[#F6D992] via-[#E2B055] to-[#C99133] bg-clip-text text-transparent">
              ACTIVE
            </span>
          </div>
          {subtitle && <div className="text-[11px] tracking-wider text-slate-400">{subtitle}</div>}
        </div>
      )}
    </div>
  );
}
