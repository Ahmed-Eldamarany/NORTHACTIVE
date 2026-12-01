import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  Building2,
  Database,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  TrendingUp
} from 'lucide-react';
import { api } from '../lib/api.js';
import { BrandLogo } from './BrandLogo.jsx';

const PILLARS = [
  { label: 'Connect', icon: Link2 },
  { label: 'Collect', icon: Database },
  { label: 'Understand', icon: BarChart3 },
  { label: 'Operate', icon: Building2 },
  { label: 'Decide', icon: Sparkles }
];

const DEMO_ORG_ID = 'f2cec3d3-8f9d-4259-95ea-0a8178b88588';
const DEMO_EMAIL = 'admin@northactive.internal';
const DEMO_PASS = 'Northactive!2026';

export function LoginView({ onAuthenticated }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgId, setOrgId] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const auth = await api.login(email.trim(), password);
      const workspaces = await api.listWorkspaces(auth.accessToken, orgId.trim());
      onAuthenticated({
        token: auth.accessToken,
        user: auth.user,
        orgId: orgId.trim(),
        workspaces
      });
    } catch (err) {
      setError(err.message || 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemoCredentials() {
    setOrgId(DEMO_ORG_ID);
    setEmail(DEMO_EMAIL);
    setPassword(DEMO_PASS);
    setError('');
  }

  return (
    <div className="grid w-full items-center gap-8 lg:grid-cols-12 lg:gap-10">
      {/* Left: Luxury Brand Showcase */}
      <motion.section
        aria-label="Platform Overview"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="na-glass-card relative overflow-hidden rounded-3xl p-8 sm:p-10 lg:col-span-7"
      >
        {/* Subtle warm ambient corner glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#E2B055]/10 blur-3xl"
        />

        {/* Top Eyebrow */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.22em] text-[#E2B055] uppercase">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>01 / NORTHACTIVE PLATFORM</span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            <span>Core OS Active</span>
          </div>
        </div>

        {/* Monogram + Wordmark */}
        <div className="mt-8">
          <BrandLogo size={50} showWordmark={false} />
          <h1 className="mt-5 text-3xl font-extrabold tracking-[0.07em] sm:text-5xl">
            <span className="text-[#F8F4EA]">NORTH</span>
            <span className="bg-gradient-to-r from-[#FAEAAC] via-[#E2B055] to-[#C88D2B] bg-clip-text text-transparent">
              ACTIVE
            </span>
          </h1>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-slate-300">
            A Unified Business Operations &amp; AI Platform for Every Business — turning fragmented
            spreadsheets, documents, and branch data into executive intelligence.
          </p>
          <div className="mt-4 h-0.5 w-16 rounded-full bg-gradient-to-r from-[#FAEAAC] to-[#B88024]" />
        </div>

        {/* 5 Operational Pillars */}
        <div className="mt-6 flex flex-wrap gap-2">
          {PILLARS.map((pillar, idx) => {
            const Icon = pillar.icon;
            return (
              <motion.div
                key={pillar.label}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 + idx * 0.06, duration: 0.35 }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2B055]/20 bg-[#050A14]/75 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[#E2B055]/50 hover:text-[#FAEAAC]"
              >
                <Icon className="h-3.5 w-3.5 text-[#E2B055]" aria-hidden="true" />
                <span>{pillar.label}</span>
              </motion.div>
            );
          })}
        </div>

        {/* Animated Golden Trajectory & Lit Architectural Skyline */}
        <div className="mt-8">
          <svg viewBox="0 0 560 132" fill="none" aria-hidden="true" className="w-full">
            <defs>
              <linearGradient id="naHorizon" x1="0" y1="118" x2="560" y2="118" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#E2B055" stopOpacity="0.04" />
                <stop offset="50%" stopColor="#FAEAAC" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#E2B055" stopOpacity="0.08" />
              </linearGradient>
              <linearGradient id="naArc" x1="35" y1="98" x2="515" y2="16" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#E2B055" stopOpacity="0.2" />
                <stop offset="65%" stopColor="#FAEAAC" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#E2B055" stopOpacity="0.55" />
              </linearGradient>
              <linearGradient id="naTowerFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#132240" />
                <stop offset="100%" stopColor="#070E1C" />
              </linearGradient>
            </defs>

            {/* Animated Golden Growth Curve */}
            <motion.path
              d="M32 96 Q 265 74 515 16"
              stroke="url(#naArc)"
              strokeWidth="2"
              strokeLinecap="round"
              initial={{ pathLength: 0, opacity: 0.3 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
            />

            {/* Milestone Glowing Nodes */}
            {[
              { cx: 155, cy: 81, r: 3, delay: 0.45 },
              { cx: 295, cy: 61, r: 3.5, delay: 0.65 },
              { cx: 430, cy: 34, r: 4, delay: 0.85 }
            ].map((node) => (
              <motion.circle
                key={node.cx}
                cx={node.cx}
                cy={node.cy}
                r={node.r}
                fill="#FAEAAC"
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: node.delay, duration: 0.35 }}
              />
            ))}

            {/* Architectural Skyline (Shop -> Clinic -> Restaurant -> Factory -> Enterprise Towers) */}
            <rect x="34" y="96" width="24" height="20" rx="1.5" stroke="#E2B055" strokeOpacity="0.55" fill="url(#naTowerFill)" />
            <rect x="41" y="102" width="10" height="5" fill="#E2B055" fillOpacity="0.45" />

            <rect x="86" y="88" width="28" height="28" rx="1.5" stroke="#E2B055" strokeOpacity="0.6" fill="url(#naTowerFill)" />
            <path d="M98 94H102M100 92V96" stroke="#FAEAAC" strokeWidth="1.4" />

            <rect x="148" y="80" width="30" height="36" rx="1.5" stroke="#E2B055" strokeOpacity="0.65" fill="url(#naTowerFill)" />
            <rect x="155" y="87" width="6" height="5" fill="#FAEAAC" fillOpacity="0.55" />
            <rect x="165" y="87" width="6" height="5" fill="#E2B055" fillOpacity="0.35" />

            <path d="M210 116V82L226 73V82L242 73V116Z" stroke="#E2B055" strokeOpacity="0.7" fill="url(#naTowerFill)" />
            <rect x="218" y="92" width="16" height="6" fill="#E2B055" fillOpacity="0.4" />

            <rect x="284" y="64" width="34" height="52" rx="1.5" stroke="#E2B055" strokeOpacity="0.75" fill="url(#naTowerFill)" />
            <rect x="292" y="72" width="6" height="4" fill="#FAEAAC" fillOpacity="0.65" />
            <rect x="304" y="72" width="6" height="4" fill="#E2B055" fillOpacity="0.4" />
            <rect x="292" y="82" width="6" height="4" fill="#E2B055" fillOpacity="0.35" />

            <rect x="348" y="50" width="38" height="66" rx="1.5" stroke="#E2B055" strokeOpacity="0.82" fill="url(#naTowerFill)" />
            <rect x="356" y="60" width="7" height="4" fill="#FAEAAC" fillOpacity="0.7" />
            <rect x="370" y="60" width="7" height="4" fill="#FAEAAC" fillOpacity="0.5" />
            <rect x="356" y="72" width="7" height="4" fill="#E2B055" fillOpacity="0.4" />

            <rect x="414" y="34" width="40" height="82" rx="1.5" stroke="#FAEAAC" strokeOpacity="0.85" fill="url(#naTowerFill)" />
            <rect x="424" y="45" width="7" height="4" fill="#FAEAAC" fillOpacity="0.75" />
            <rect x="437" y="45" width="7" height="4" fill="#E2B055" fillOpacity="0.55" />
            <rect x="424" y="57" width="7" height="4" fill="#E2B055" fillOpacity="0.45" />

            <path d="M480 116V24L500 12L520 24V116Z" stroke="#FAEAAC" strokeOpacity="0.95" fill="url(#naTowerFill)" />
            <line x1="500" y1="4" x2="500" y2="12" stroke="#FAEAAC" strokeWidth="1.5" />
            <rect x="490" y="32" width="8" height="5" fill="#FAEAAC" fillOpacity="0.8" />
            <rect x="502" y="32" width="8" height="5" fill="#FAEAAC" fillOpacity="0.55" />
            <rect x="490" y="44" width="8" height="5" fill="#E2B055" fillOpacity="0.5" />

            {/* Golden Horizon */}
            <line x1="12" y1="116" x2="548" y2="116" stroke="url(#naHorizon)" strokeWidth="1.8" />
          </svg>

          <div className="mt-3 flex items-center justify-center gap-2 text-[11px] font-medium tracking-[0.26em] text-slate-400 uppercase">
            <TrendingUp className="h-3.5 w-3.5 text-[#E2B055]" aria-hidden="true" />
            <span>
              From a single location to a <span className="text-[#FAEAAC]">whole city</span>.
            </span>
          </div>
        </div>
      </motion.section>

      {/* Right: Executive Sign-In Card */}
      <motion.section
        aria-label="Sign in form"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="na-glass-card relative rounded-3xl p-7 sm:p-8 lg:col-span-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#F8F4EA]">Sign in to Workspace</h2>
            <p className="mt-1 text-sm text-slate-400">Beyond Business. Into Intelligence.</p>
          </div>
          <button
            type="button"
            onClick={fillDemoCredentials}
            className="shrink-0 rounded-lg border border-[#E2B055]/30 bg-[#E2B055]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#FAEAAC] transition hover:bg-[#E2B055]/20"
          >
            Fill Demo
          </button>
        </div>

        {error && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            role="alert"
            className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300"
          >
            {error}
          </motion.div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-org-id" className="block text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Organization ID
            </label>
            <div className="relative mt-1.5">
              <Building2
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#E2B055]/75"
                aria-hidden="true"
              />
              <input
                id="login-org-id"
                type="text"
                required
                value={orgId}
                onChange={(e) => setOrgId(e.target.value)}
                placeholder="00000000-0000-0000-0000-000000000000"
                className="w-full rounded-xl border border-slate-700/80 bg-[#040812]/90 py-2.5 pl-10 pr-3.5 text-sm text-[#F8F4EA] placeholder-slate-500 transition focus:border-[#E2B055]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-email" className="block text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Work Email
            </label>
            <div className="relative mt-1.5">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#E2B055]/75"
                aria-hidden="true"
              />
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full rounded-xl border border-slate-700/80 bg-[#040812]/90 py-2.5 pl-10 pr-3.5 text-sm text-[#F8F4EA] placeholder-slate-500 transition focus:border-[#E2B055]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Password
            </label>
            <div className="relative mt-1.5">
              <Lock
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#E2B055]/75"
                aria-hidden="true"
              />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-slate-700/80 bg-[#040812]/90 py-2.5 pl-10 pr-10 text-sm text-[#F8F4EA] placeholder-slate-500 transition focus:border-[#E2B055]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:text-[#FAEAAC]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <motion.button
            type="submit"
            disabled={submitting}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.99 }}
            className="na-btn-gold mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold tracking-wide disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Authenticating...</span>
              </>
            ) : (
              <>
                <span>Enter Workspace</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </motion.button>
        </form>

        <div className="mt-6 flex items-center justify-center gap-2 border-t border-[#E2B055]/10 pt-4 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-[#E2B055]" aria-hidden="true" />
          <span>PostgreSQL RLS • Scrypt Auth • Tenant Isolated</span>
        </div>
      </motion.section>
    </div>
  );
}
