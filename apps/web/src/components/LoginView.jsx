import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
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
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  TrendingUp
} from 'lucide-react';
import { api } from '../lib/api.js';
import { BrandLogo } from './BrandLogo.jsx';

const PILLARS = [
  {
    label: 'Connect',
    icon: Link2,
    detail: 'Link existing ERPs, POS, and branch spreadsheets seamlessly.'
  },
  {
    label: 'Collect',
    icon: Database,
    detail: 'Ingest Excel, CSV, PDF, and invoices into an isolated Data Vault.'
  },
  {
    label: 'Understand',
    icon: BarChart3,
    detail: 'Normalize raw files into real-time KPIs and executive charts.'
  },
  {
    label: 'Operate',
    icon: Building2,
    detail: 'Manage branches, inventory, sales, and teams in one OS.'
  },
  {
    label: 'Decide',
    icon: Sparkles,
    detail: 'Ask NORTHACTIVE AI in Arabic or English for instant answers.'
  }
];

const SKYLINE_TOWERS = [
  { x: 34, y: 96, w: 24, h: 20, delay: 0.15 },
  { x: 86, y: 88, w: 28, h: 28, delay: 0.22 },
  { x: 148, y: 80, w: 30, h: 36, delay: 0.29 },
  { x: 210, y: 74, w: 32, h: 42, delay: 0.36 },
  { x: 284, y: 64, w: 34, h: 52, delay: 0.43 },
  { x: 348, y: 50, w: 38, h: 66, delay: 0.5 },
  { x: 414, y: 34, w: 40, h: 82, delay: 0.57 },
  { x: 480, y: 20, w: 40, h: 96, delay: 0.64 }
];

const DEMO_EMAIL = 'admin@northactive.internal';
const DEMO_PASS = 'Northactive!2026';

export function LoginView({ onAuthenticated }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [activePillar, setActivePillar] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!autoPlay) return;
    const timer = setInterval(() => {
      setActivePillar((prev) => (prev + 1) % PILLARS.length);
    }, 3600);
    return () => clearInterval(timer);
  }, [autoPlay]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const auth = await api.login(email.trim(), password);
      const primaryOrgId = auth.organizations?.[0]?.id;
      if (!primaryOrgId) {
        throw new Error('No active organization is linked to this account.');
      }
      const workspaces = await api.listWorkspaces(auth.accessToken, primaryOrgId);
      onAuthenticated({
        token: auth.accessToken,
        user: auth.user,
        orgId: primaryOrgId,
        orgName: auth.organizations[0].name,
        workspaces
      });
    } catch (err) {
      setError(err.message || 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemoCredentials() {
    setEmail(DEMO_EMAIL);
    setPassword(DEMO_PASS);
    setError('');
  }

  const currentPillar = PILLARS[activePillar];

  return (
    <div className="grid w-full items-center gap-8 lg:grid-cols-12 lg:gap-10">
      {/* Left: Luxury Brand Showcase */}
      <motion.section
        aria-label="Platform Overview"
        initial={{ opacity: 0, y: 22 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="na-glass-card relative overflow-hidden rounded-3xl p-8 sm:p-10 lg:col-span-7"
      >
        {/* Breathing warm champagne-gold ambient orb */}
        <div
          aria-hidden="true"
          className="na-ambient-orb pointer-events-none absolute -right-20 -top-20 h-80 w-80 rounded-full bg-[#E2B055]/15 blur-3xl"
        />

        {/* Top Eyebrow */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.22em] text-[#E2B055] uppercase">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>01 / NORTHACTIVE PLATFORM</span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            <span>Core OS Active</span>
          </div>
        </div>

        {/* Sculpted N Monogram + Wordmark */}
        <div className="mt-7">
          <BrandLogo size={54} showWordmark={false} animated />
          <motion.h1
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.12, duration: 0.45 }}
            className="mt-5 text-3xl font-extrabold tracking-[0.08em] sm:text-5xl"
          >
            <span className="text-[#F8F4EA]">NORTH</span>
            <span className="bg-gradient-to-r from-[#FFF2B8] via-[#E4B257] to-[#C0882B] bg-clip-text text-transparent">
              ACTIVE
            </span>
          </motion.h1>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-slate-300">
            A Unified Business Operations &amp; AI Platform for Every Business — turning fragmented
            spreadsheets, documents, and branch data into executive intelligence.
          </p>
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: 0.25, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            style={{ originX: 0 }}
            className="mt-4 h-0.5 w-16 rounded-full bg-gradient-to-r from-[#FFF2B8] to-[#B88024]"
          />
        </div>

        {/* Interactive 5 Operational Pillars with Pause/Play control */}
        <div className="mt-6 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {PILLARS.map((pillar, idx) => {
              const Icon = pillar.icon;
              const isSelected = idx === activePillar;
              return (
                <motion.button
                  key={pillar.label}
                  type="button"
                  onClick={() => {
                    setActivePillar(idx);
                    setAutoPlay(false);
                  }}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.97 }}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    isSelected
                      ? 'border-[#E2B055] bg-[#E2B055]/15 text-[#FFF2B8] shadow-[0_0_16px_-4px_rgba(226,176,85,0.45)]'
                      : 'border-[#E2B055]/20 bg-[#050A14]/75 text-slate-300 hover:border-[#E2B055]/45 hover:text-[#F8F4EA]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 text-[#E2B055]" aria-hidden="true" />
                  <span>{pillar.label}</span>
                </motion.button>
              );
            })}

            <button
              type="button"
              onClick={() => setAutoPlay((p) => !p)}
              aria-label={autoPlay ? 'Pause pillar showcase' : 'Play pillar showcase'}
              className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-700/70 bg-[#050A14]/60 px-2 py-1 text-[11px] text-slate-400 transition hover:border-[#E2B055]/40 hover:text-[#FAEAAC]"
            >
              {autoPlay ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              <span>{autoPlay ? 'Pause' : 'Play'}</span>
            </button>
          </div>

          <AnimatePresence mode="wait">
            <motion.p
              key={currentPillar.label}
              initial={{ opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -8 }}
              transition={{ duration: 0.25 }}
              className="min-h-[22px] text-xs text-[#FAEAAC]/90"
            >
              {currentPillar.detail}
            </motion.p>
          </AnimatePresence>
        </div>

        {/* Animated Rising Architectural Skyline & Golden Growth Arc */}
        <div className="mt-6">
          <svg viewBox="0 0 560 132" fill="none" aria-hidden="true" className="w-full">
            <defs>
              <linearGradient id="naHorizon" x1="0" y1="118" x2="560" y2="118" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#E2B055" stopOpacity="0.04" />
                <stop offset="50%" stopColor="#FFF2B8" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#E2B055" stopOpacity="0.08" />
              </linearGradient>
              <linearGradient id="naArc" x1="35" y1="98" x2="515" y2="16" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#E2B055" stopOpacity="0.2" />
                <stop offset="65%" stopColor="#FFF2B8" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#E2B055" stopOpacity="0.55" />
              </linearGradient>
              <linearGradient id="naTowerFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#152647" />
                <stop offset="100%" stopColor="#070E1C" />
              </linearGradient>
            </defs>

            {/* Animated Rising Towers */}
            {SKYLINE_TOWERS.map((t, i) => (
              <motion.g
                key={t.x}
                initial={{ scaleY: 0, opacity: 0 }}
                animate={{ scaleY: 1, opacity: 1 }}
                transition={{ delay: t.delay, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                style={{ originX: '50%', originY: '116px' }}
              >
                <rect
                  x={t.x}
                  y={t.y}
                  width={t.w}
                  height={t.h}
                  rx="1.5"
                  stroke={i >= 6 ? '#FAEAAC' : '#E2B055'}
                  strokeOpacity={0.55 + i * 0.05}
                  fill="url(#naTowerFill)"
                />
                <rect x={t.x + 7} y={t.y + 8} width="6" height="4" fill="#FFF2B8" fillOpacity="0.65" />
                {t.h > 40 && (
                  <rect x={t.x + 18} y={t.y + 18} width="6" height="4" fill="#E2B055" fillOpacity="0.45" />
                )}
              </motion.g>
            ))}

            {/* Animated Golden Growth Curve */}
            <motion.path
              d="M32 96 Q 265 74 515 16"
              stroke="url(#naArc)"
              strokeWidth="2.2"
              strokeLinecap="round"
              initial={{ pathLength: 0, opacity: 0.25 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ delay: 0.3, duration: 1.15, ease: [0.22, 1, 0.36, 1] }}
            />

            {[
              { cx: 155, cy: 81, r: 3, delay: 0.6 },
              { cx: 295, cy: 61, r: 3.5, delay: 0.8 },
              { cx: 430, cy: 34, r: 4, delay: 1.0 }
            ].map((node) => (
              <motion.circle
                key={node.cx}
                cx={node.cx}
                cy={node.cy}
                r={node.r}
                fill="#FFF2B8"
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: node.delay, type: 'spring', stiffness: 260, damping: 16 }}
              />
            ))}

            <line x1="12" y1="116" x2="548" y2="116" stroke="url(#naHorizon)" strokeWidth="1.8" />
          </svg>

          <div className="mt-3 flex items-center justify-center gap-2 text-[11px] font-medium tracking-[0.26em] text-slate-400 uppercase">
            <TrendingUp className="h-3.5 w-3.5 text-[#E2B055]" aria-hidden="true" />
            <span>
              From a single location to a <span className="text-[#FFF2B8]">whole city</span>.
            </span>
          </div>
        </div>
      </motion.section>

      {/* Right: Executive Sign-In Card (Email + Password only) */}
      <motion.section
        aria-label="Sign in form"
        initial={{ opacity: 0, y: 22 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.12, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="na-glass-card relative rounded-3xl p-7 sm:p-8 lg:col-span-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#F8F4EA]">Sign in to Workspace</h2>
            <p className="mt-1 text-sm text-slate-400">Beyond Business. Into Intelligence.</p>
          </div>
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
            onClick={fillDemoCredentials}
            className="shrink-0 rounded-xl border border-[#E2B055]/35 bg-[#E2B055]/10 px-3 py-1.5 text-[11px] font-semibold text-[#FFF2B8] transition hover:bg-[#E2B055]/20"
          >
            Fill Demo
          </motion.button>
        </div>

        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4 }}
              role="alert"
              className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300"
            >
              {error}
            </motion.div>
          )}
        </AnimatePresence>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label htmlFor="login-email" className="block text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Work Email
            </label>
            <div className="relative mt-1.5">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#E2B055]/80"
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
                className="w-full rounded-xl border border-slate-700/80 bg-[#040812]/90 py-3 pl-10 pr-3.5 text-sm text-[#F8F4EA] placeholder-slate-500 transition focus:border-[#E2B055]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold tracking-wider text-slate-300 uppercase">
              Password
            </label>
            <div className="relative mt-1.5">
              <Lock
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#E2B055]/80"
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
                className="w-full rounded-xl border border-slate-700/80 bg-[#040812]/90 py-3 pl-10 pr-10 text-sm text-[#F8F4EA] placeholder-slate-500 transition focus:border-[#E2B055]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition hover:text-[#FFF2B8]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <motion.button
            type="submit"
            disabled={submitting}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.985 }}
            className="na-btn-gold mt-2 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold tracking-wide disabled:opacity-50"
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
