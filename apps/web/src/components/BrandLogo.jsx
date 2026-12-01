import React from 'react';

export function BrandLogo({ size = 38, showWordmark = true, subtitle = null }) {
  return (
    <div className="flex items-center gap-3">
      <div
        className="relative flex shrink-0 items-center justify-center rounded-xl"
        style={{
          width: size,
          height: size,
          boxShadow: '0 0 24px -4px rgba(226, 176, 85, 0.32)'
        }}
      >
        <svg
          width={size}
          height={size}
          viewBox="0 0 40 40"
          fill="none"
          role="img"
          aria-label="NORTHACTIVE Logo"
        >
          <title>NORTHACTIVE</title>
          <defs>
            <linearGradient id="naGoldGrad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FAEAAC" />
              <stop offset="45%" stopColor="#E2B055" />
              <stop offset="100%" stopColor="#B88024" />
            </linearGradient>
            <linearGradient id="naGoldDark" x1="8" y1="8" x2="32" y2="32" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#C89337" />
              <stop offset="100%" stopColor="#7C5312" />
            </linearGradient>
          </defs>
          <rect
            x="1"
            y="1"
            width="38"
            height="38"
            rx="10"
            fill="#081020"
            stroke="url(#naGoldGrad)"
            strokeOpacity="0.55"
          />
          <path
            d="M10.5 30V11.5C10.5 10.67 11.17 10 12 10H14.5C15.08 10 15.61 10.3 15.9 10.8L24.5 24.6V10H29.5V28.5C29.5 29.33 28.83 30 28 30H25.5C24.92 30 24.39 29.7 24.1 29.2L15.5 15.4V30H10.5Z"
            fill="url(#naGoldGrad)"
          />
          <path d="M15.5 15.4L24.1 29.2L24.5 24.6L15.9 10.8L15.5 15.4Z" fill="url(#naGoldDark)" opacity="0.6" />
        </svg>
      </div>

      {showWordmark && (
        <div className="leading-tight">
          <div className="text-base font-bold tracking-[0.16em] uppercase">
            <span className="text-[#F8F4EA]">NORTH</span>
            <span className="bg-gradient-to-r from-[#FAEAAC] via-[#E2B055] to-[#C99133] bg-clip-text text-transparent">
              ACTIVE
            </span>
          </div>
          {subtitle && <div className="text-[11px] tracking-wider text-slate-400">{subtitle}</div>}
        </div>
      )}
    </div>
  );
}
