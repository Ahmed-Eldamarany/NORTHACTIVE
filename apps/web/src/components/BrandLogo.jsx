import React from 'react';
import { motion } from 'framer-motion';

/**
 * Sleek, architectural sculpted-ribbon "N" monogram with a North-Apex accent.
 */
export function BrandLogo({ size = 40, showWordmark = true, subtitle = null, animated = false }) {
  const SvgWrapper = animated ? motion.svg : 'svg';
  const wrapperProps = animated
    ? {
        whileHover: { scale: 1.05, rotate: 1 },
        transition: { type: 'spring', stiffness: 320, damping: 20 }
      }
    : {};

  return (
    <div className="flex items-center gap-3.5">
      <div
        className="relative flex shrink-0 items-center justify-center rounded-xl"
        style={{
          width: size,
          height: size,
          boxShadow: '0 0 28px -4px rgba(226, 176, 85, 0.38)'
        }}
      >
        <SvgWrapper
          width={size}
          height={size}
          viewBox="0 0 44 44"
          fill="none"
          role="img"
          aria-label="NORTHACTIVE Logo"
          {...wrapperProps}
        >
          <title>NORTHACTIVE</title>
          <defs>
            <linearGradient id="naRibbonGold" x1="6" y1="6" x2="38" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFF2B8" />
              <stop offset="45%" stopColor="#E4B257" />
              <stop offset="100%" stopColor="#A9701B" />
            </linearGradient>
            <linearGradient id="naRibbonShadow" x1="12" y1="10" x2="32" y2="34" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#C99034" />
              <stop offset="100%" stopColor="#6D460B" />
            </linearGradient>
            <linearGradient id="naFrame" x1="0" y1="0" x2="44" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FAEAAC" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#9E6A1A" stopOpacity="0.2" />
            </linearGradient>
          </defs>

          {/* Deep Obsidian Frame */}
          <rect x="1.5" y="1.5" width="41" height="41" rx="11" fill="#070E1C" stroke="url(#naFrame)" strokeWidth="1.2" />

          {/* Left Sharp Architectural Pillar */}
          <path d="M11 33.5V12.5L15.8 9.5V31L11 33.5Z" fill="url(#naRibbonGold)" />

          {/* Right Sharp Architectural Pillar with North-Apex */}
          <path d="M28.2 34.5V13L33 10.5V31.5L28.2 34.5Z" fill="url(#naRibbonGold)" />

          {/* Sculpted Sweeping Diagonal Ribbon */}
          <path d="M11 12.5L15.8 9.5L33 31.5L28.2 34.5L11 12.5Z" fill="url(#naRibbonGold)" />
          <path d="M15.8 18.6L28.2 34.5L28.2 25.4L15.8 9.5V18.6Z" fill="url(#naRibbonShadow)" opacity="0.45" />

          {/* North Star Apex */}
          <path d="M30.6 5.8L31.4 7.7L33.3 8.5L31.4 9.3L30.6 11.2L29.8 9.3L27.9 8.5L29.8 7.7L30.6 5.8Z" fill="#FFF2B8" />
        </SvgWrapper>
      </div>

      {showWordmark && (
        <div className="leading-tight">
          <div className="text-base font-bold tracking-[0.18em] uppercase">
            <span className="text-[#F8F4EA]">NORTH</span>
            <span className="bg-gradient-to-r from-[#FFF2B8] via-[#E4B257] to-[#C0882B] bg-clip-text text-transparent">
              ACTIVE
            </span>
          </div>
          {subtitle && <div className="text-[11px] tracking-wider text-slate-400">{subtitle}</div>}
        </div>
      )}
    </div>
  );
}
