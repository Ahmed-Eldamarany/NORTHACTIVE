import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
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
  {
    labelEn: 'Connect',
    labelAr: 'ربط',
    icon: Link2,
    detailEn: 'Link existing ERPs, POS, and branch spreadsheets seamlessly.',
    detailAr: 'اربط أنظمة الحسابات ونقاط البيع وملفات الفروع بسهولة.'
  },
  {
    labelEn: 'Collect',
    labelAr: 'تجميع',
    icon: Database,
    detailEn: 'Ingest Excel, CSV, PDF, and invoices into an isolated Data Vault.',
    detailAr: 'اجمع ملفات Excel وCSV وPDF والفواتير داخل خزنة بيانات معزولة.'
  },
  {
    labelEn: 'Understand',
    labelAr: 'فهم',
    icon: BarChart3,
    detailEn: 'Normalize raw files into real-time KPIs and executive charts.',
    detailAr: 'حوّل الملفات الخام إلى مؤشرات أداء ورسوم بيانية لحظية.'
  },
  {
    labelEn: 'Operate',
    labelAr: 'تشغيل',
    icon: Building2,
    detailEn: 'Manage branches, inventory, sales, and teams in one OS.',
    detailAr: 'أدر الفروع والمخزون والمبيعات وفرق العمل في نظام تشغيل واحد.'
  },
  {
    labelEn: 'Decide',
    labelAr: 'قرار',
    icon: Sparkles,
    detailEn: 'Ask NORTHACTIVE AI in Arabic or English for instant answers.',
    detailAr: 'اسأل مساعد NORTHACTIVE الذكي بالعربية أو الإنجليزية لقرارات أسرع.'
  }
];

const DEMO_EMAIL = 'admin@northactive.internal';
const DEMO_PASS = 'Northactive!2026';

export function LoginView({ onAuthenticated, lang = 'en' }) {
  const isAr = lang === 'ar';
  const [mode, setMode] = useState('login');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [activePillar, setActivePillar] = useState(0);
  const [isPillarHovered, setIsPillarHovered] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    if (shouldReduceMotion || isPillarHovered) return;
    const timer = setInterval(() => {
      setActivePillar((prev) => (prev + 1) % PILLARS.length);
    }, 3400);
    return () => clearInterval(timer);
  }, [shouldReduceMotion, isPillarHovered]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const auth =
        mode === 'register'
          ? await api.register({
              firstName: firstName.trim(),
              lastName: lastName.trim(),
              organizationName: organizationName.trim() || undefined,
              email: email.trim(),
              password
            })
          : await api.login(email.trim(), password);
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
      setError(err.message || (mode === 'register' ? 'Sign up failed' : 'Sign in failed'));
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemoCredentials() {
    setMode('login');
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
        className="na-glass-card relative overflow-hidden rounded-3xl p-6 sm:p-7 lg:col-span-7"
      >
        {/* Breathing warm champagne-gold ambient orb */}
        <div
          aria-hidden="true"
          className="na-ambient-orb pointer-events-none absolute -right-20 -top-20 h-80 w-80 rounded-full bg-[#E2B055]/15 blur-3xl"
        />

        {/* Top Eyebrow */}
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.22em] text-[var(--na-gold)] uppercase">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isAr ? '01 / منصة NORTHACTIVE' : '01 / NORTHACTIVE PLATFORM'}</span>
          </div>
          <span className="h-5 w-px bg-[var(--na-border)]" aria-hidden="true" />
        </div>

        {/* Sculpted N Monogram + Wordmark */}
        <div className="mt-4">
          <BrandLogo size={46} showWordmark={false} animated />
          <motion.h1
            dir="ltr"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.12, duration: 0.45 }}
            className="mt-3 w-fit text-3xl font-extrabold tracking-[0.08em] sm:text-4xl"
          >
            <span className="text-[var(--na-text)]">NORTH</span>
            <span className="bg-gradient-to-r from-[#D49B38] via-[#B87D1E] to-[#986210] bg-clip-text text-transparent">
              ACTIVE
            </span>
          </motion.h1>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-[var(--na-muted)]">
            {isAr
              ? 'منصة موحدة لإدارة العمليات وذكاء البيانات لكل شركة — تحوّل ملفات الجداول والتقارير وبيانات الفروع المبعثرة إلى قرارات تنفيذية واضحة.'
              : 'A Unified Business Operations & AI Platform for Every Business — turning fragmented spreadsheets, documents, and branch data into executive intelligence.'}
          </p>
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: 0.25, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            style={{ originX: isAr ? 1 : 0 }}
            className="mt-4 h-0.5 w-16 rounded-full bg-gradient-to-r from-[#E2B055] to-[#9E6A1A]"
          />
        </div>

        {/* Interactive 5 Operational Pillars with smooth gliding highlight */}
        <div
          className="mt-4 space-y-2"
          onMouseEnter={() => setIsPillarHovered(true)}
          onMouseLeave={() => setIsPillarHovered(false)}
        >
          <div className="flex flex-wrap items-center gap-2">
            {PILLARS.map((pillar, idx) => {
              const Icon = pillar.icon;
              const isSelected = idx === activePillar;
              const label = isAr ? pillar.labelAr : pillar.labelEn;
              return (
                <button
                  key={pillar.labelEn}
                  type="button"
                  onMouseEnter={() => setActivePillar(idx)}
                  onFocus={() => {
                    setIsPillarHovered(true);
                    setActivePillar(idx);
                  }}
                  onBlur={() => setIsPillarHovered(false)}
                  onClick={() => setActivePillar(idx)}
                  className={`relative inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors duration-200 ${
                    isSelected
                      ? 'border-transparent text-[var(--na-gold-bright)]'
                      : 'border-[var(--na-border)] bg-[var(--na-surface-subtle)] text-[var(--na-muted)] hover:text-[var(--na-text)]'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="na-pillar-pill"
                      transition={{ type: 'spring', stiffness: 340, damping: 30 }}
                      className="absolute inset-0 rounded-xl border border-[var(--na-gold)] bg-[#E2B055]/15 shadow-[0_0_20px_-4px_rgba(226,176,85,0.45)]"
                      aria-hidden="true"
                    />
                  )}
                  <Icon
                    className={`relative z-10 h-3.5 w-3.5 transition-transform duration-200 ${
                      isSelected ? 'scale-110 text-[var(--na-gold)]' : 'text-[var(--na-gold)]/75'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait">
            <motion.p
              key={`${currentPillar.labelEn}-${lang}`}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="min-h-[22px] text-xs font-medium text-[var(--na-gold)]"
            >
              {isAr ? currentPillar.detailAr : currentPillar.detailEn}
            </motion.p>
          </AnimatePresence>
        </div>

        {/* Rich Animated Architectural Skyline & Golden Trajectory */}
        <div className="mt-3">
          <svg viewBox="0 0 560 148" fill="none" aria-hidden="true" className="max-h-24 w-full">
            <defs>
              <linearGradient id="naHorizonGlow" x1="0" y1="128" x2="560" y2="128" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="var(--na-gold)" stopOpacity="0.06" />
                <stop offset="50%" stopColor="var(--na-arc-highlight)" stopOpacity="0.95" />
                <stop offset="100%" stopColor="var(--na-gold)" stopOpacity="0.08" />
              </linearGradient>
              <radialGradient id="naUnderGlow" cx="50%" cy="100%" r="55%">
                <stop offset="0%" stopColor="var(--na-gold)" stopOpacity="0.18" />
                <stop offset="100%" stopColor="var(--na-gold)" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="naArcPath" x1="28" y1="104" x2="520" y2="14" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="var(--na-gold)" stopOpacity="0.35" />
                <stop offset="55%" stopColor="var(--na-arc-highlight)" stopOpacity="0.95" />
                <stop offset="100%" stopColor="var(--na-gold)" stopOpacity="0.7" />
              </linearGradient>
              <linearGradient id="naBldgFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--na-bldg-top)" />
                <stop offset="100%" stopColor="var(--na-bldg-bottom)" />
              </linearGradient>
            </defs>

            {/* Warm ambient horizon reflection */}
            <ellipse cx="320" cy="128" rx="230" ry="18" fill="url(#naUnderGlow)" />

            {/* 1. Single Retail Shop with Awning */}
            <motion.g
              initial={{ scaleY: 0, opacity: 0 }}
              animate={{ scaleY: 1, opacity: 1 }}
              transition={{ delay: 0.1, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              style={{ originY: '128px' }}
            >
              <rect x="26" y="106" width="28" height="22" rx="1" stroke="var(--na-gold)" strokeOpacity="0.7" fill="url(#naBldgFill)" />
              <path d="M24 106L29 99H51L56 106Z" stroke="var(--na-gold)" strokeOpacity="0.85" fill="var(--na-bldg-cap)" />
              <rect x="35" y="114" width="10" height="8" fill="var(--na-window-lit)" fillOpacity="0.7" />
            </motion.g>

            {/* 2. Clinic / Medical Center with Cross */}
            <motion.g
              initial={{ scaleY: 0, opacity: 0 }}
              animate={{ scaleY: 1, opacity: 1 }}
              transition={{ delay: 0.18, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              style={{ originY: '128px' }}
            >
              <rect x="76" y="96" width="32" height="32" rx="1" stroke="var(--na-gold)" strokeOpacity="0.75" fill="url(#naBldgFill)" />
              <rect x="86" y="88" width="12" height="8" stroke="var(--na-gold)" strokeOpacity="0.8" fill="var(--na-bldg-cap)" />
              <path d="M90 92H94M92 90V94" stroke="var(--na-arc-highlight)" strokeWidth="1.4" />
              <rect x="83" y="104" width="6" height="5" fill="var(--na-window-lit)" fillOpacity="0.65" />
              <rect x="95" y="104" width="6" height="5" fill="var(--na-gold)" fillOpacity="0.45" />
            </motion.g>

            {/* 3. Multi-story Commercial Storefront */}
            <motion.g
              initial={{ scaleY: 0, opacity: 0 }}
              animate={{ scaleY: 1, opacity: 1 }}
              transition={{ delay: 0.26, duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
              style={{ originY: '128px' }}
            >
              <rect x="132" y="86" width="34" height="42" rx="1.5" stroke="var(--na-gold)" strokeOpacity="0.75" fill="url(#naBldgFill)" />
              <rect x="139" y="94" width="7" height="5" fill="var(--na-window-lit)" fillOpacity="0.65" />
              <rect x="152" y="94" width="7" height="5" fill="var(--na-gold)" fillOpacity="0.45" />
              <rect x="139" y="104" width="7" height="5" fill="var(--na-gold)" fillOpacity="0.45" />
              <rect x="152" y="104" width="7" height="5" fill="var(--na-window-lit)" fillOpacity="0.7" />
            </motion.g>

            {/* 4. Sawtooth Industrial Factory + Smokestacks */}
            <motion.g
              initial={{ scaleY: 0, opacity: 0 }}
              animate={{ scaleY: 1, opacity: 1 }}
              transition={{ delay: 0.34, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              style={{ originY: '128px' }}
            >
              <rect x="196" y="70" width="4" height="14" stroke="var(--na-gold)" strokeOpacity="0.75" fill="var(--na-bldg-cap)" />
              <rect x="206" y="68" width="4" height="16" stroke="var(--na-gold)" strokeOpacity="0.75" fill="var(--na-bldg-cap)" />
              <path
                d="M190 128V88L206 78V88L222 78V88L236 80V128Z"
                stroke="var(--na-gold)"
                strokeOpacity="0.8"
                fill="url(#naBldgFill)"
              />
              <rect x="198" y="98" width="12" height="6" fill="var(--na-window-lit)" fillOpacity="0.55" />
              <rect x="216" y="98" width="12" height="6" fill="var(--na-gold)" fillOpacity="0.45" />
            </motion.g>

            {/* 5. Mid-Rise Corporate Office */}
            <motion.g
              initial={{ scaleY: 0, opacity: 0 }}
              animate={{ scaleY: 1, opacity: 1 }}
              transition={{ delay: 0.42, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              style={{ originY: '128px' }}
            >
              <rect x="262" y="68" width="36" height="60" rx="1.5" stroke="var(--na-gold)" strokeOpacity="0.82" fill="url(#naBldgFill)" />
              <rect x="270" y="77" width="7" height="4" fill="var(--na-window-lit)" fillOpacity="0.75" />
              <rect x="283" y="77" width="7" height="4" fill="var(--na-gold)" fillOpacity="0.45" />
              <rect x="270" y="88" width="7" height="4" fill="var(--na-gold)" fillOpacity="0.45" />
              <rect x="283" y="88" width="7" height="4" fill="var(--na-window-lit)" fillOpacity="0.8" />
              <rect x="270" y="99" width="7" height="4" fill="var(--na-window-lit)" fillOpacity="0.6" />
            </motion.g>

            {/* 6. Slanted Modern Tower */}
            <motion.g
              initial={{ scaleY: 0, opacity: 0 }}
              animate={{ scaleY: 1, opacity: 1 }}
              transition={{ delay: 0.5, duration: 0.58, ease: [0.22, 1, 0.36, 1] }}
              style={{ originY: '128px' }}
            >
              <path d="M324 128V58L364 46V128Z" stroke="var(--na-arc-highlight)" strokeOpacity="0.85" fill="url(#naBldgFill)" />
              <rect x="333" y="68" width="8" height="4" fill="var(--na-window-lit)" fillOpacity="0.75" />
              <rect x="347" y="64" width="8" height="4" fill="var(--na-gold)" fillOpacity="0.5" />
              <rect x="333" y="80" width="8" height="4" fill="var(--na-gold)" fillOpacity="0.45" />
              <rect x="347" y="78" width="8" height="4" fill="var(--na-window-lit)" fillOpacity="0.7" />
            </motion.g>

            {/* 7. Stepped Enterprise High-Rise */}
            <motion.g
              initial={{ scaleY: 0, opacity: 0 }}
              animate={{ scaleY: 1, opacity: 1 }}
              transition={{ delay: 0.58, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              style={{ originY: '128px' }}
            >
              <rect x="392" y="40" width="42" height="88" rx="1.5" stroke="var(--na-arc-highlight)" strokeOpacity="0.88" fill="url(#naBldgFill)" />
              <rect x="401" y="32" width="24" height="8" stroke="var(--na-arc-highlight)" strokeOpacity="0.85" fill="var(--na-bldg-cap)" />
              <rect x="401" y="50" width="9" height="4" fill="var(--na-window-lit)" fillOpacity="0.85" />
              <rect x="416" y="50" width="9" height="4" fill="var(--na-gold)" fillOpacity="0.55" />
              <rect x="401" y="62" width="9" height="4" fill="var(--na-gold)" fillOpacity="0.5" />
              <rect x="416" y="62" width="9" height="4" fill="var(--na-window-lit)" fillOpacity="0.8" />
              <rect x="401" y="74" width="9" height="4" fill="var(--na-window-lit)" fillOpacity="0.6" />
            </motion.g>

            {/* 8. Flagship Spire Skyscraper */}
            <motion.g
              initial={{ scaleY: 0, opacity: 0 }}
              animate={{ scaleY: 1, opacity: 1 }}
              transition={{ delay: 0.66, duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              style={{ originY: '128px' }}
            >
              <line x1="484" y1="6" x2="484" y2="18" stroke="var(--na-arc-highlight)" strokeWidth="1.6" />
              <motion.circle
                cx="484"
                cy="6"
                r="2.5"
                fill="var(--na-arc-highlight)"
                animate={{ opacity: [0.4, 1, 0.4], scale: [0.9, 1.25, 0.9] }}
                transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
              />
              <path d="M462 128V30L484 18L506 30V128Z" stroke="var(--na-arc-highlight)" strokeOpacity="0.95" fill="url(#naBldgFill)" />
              <rect x="472" y="38" width="9" height="4" fill="var(--na-window-lit)" fillOpacity="0.85" />
              <rect x="487" y="38" width="9" height="4" fill="var(--na-gold)" fillOpacity="0.6" />
              <rect x="472" y="50" width="9" height="4" fill="var(--na-gold)" fillOpacity="0.55" />
              <rect x="487" y="50" width="9" height="4" fill="var(--na-window-lit)" fillOpacity="0.9" />
              <rect x="472" y="62" width="9" height="4" fill="var(--na-window-lit)" fillOpacity="0.7" />
              <rect x="487" y="62" width="9" height="4" fill="var(--na-gold)" fillOpacity="0.5" />
            </motion.g>

            {/* Animated Golden Growth Curve */}
            <motion.path
              d="M28 102 Q 260 76 520 14"
              stroke="url(#naArcPath)"
              strokeWidth="2.2"
              strokeLinecap="round"
              initial={{ pathLength: 0, opacity: 0.2 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ delay: 0.35, duration: 1.25, ease: [0.22, 1, 0.36, 1] }}
            />

            {/* Sequentially Pulsing Milestone Nodes */}
            {[
              { cx: 149, cy: 84, r: 3, delay: 0.7 },
              { cx: 280, cy: 64, r: 3.5, delay: 0.9 },
              { cx: 413, cy: 38, r: 4, delay: 1.1 }
            ].map((node, i) => (
              <motion.circle
                key={node.cx}
                cx={node.cx}
                cy={node.cy}
                r={node.r}
                fill="var(--na-arc-highlight)"
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: [1, 1.3, 1], opacity: [0.75, 1, 0.75] }}
                transition={{
                  delay: node.delay,
                  duration: 2.8,
                  repeat: Infinity,
                  repeatDelay: i * 0.4,
                  ease: 'easeInOut'
                }}
              />
            ))}

            {/* Glowing Golden Horizon */}
            <line x1="10" y1="128" x2="550" y2="128" stroke="url(#naHorizonGlow)" strokeWidth="2" />
          </svg>

          <div className="mt-2 flex items-center justify-center gap-2 text-[11px] font-medium tracking-[0.18em] text-[var(--na-muted)] uppercase">
            <TrendingUp className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
            {isAr ? (
              <span>
                من موقع واحد إلى <span className="font-semibold text-[var(--na-gold-bright)]">مدينة متكاملة</span>.
              </span>
            ) : (
              <span>
                From a single location to a <span className="font-semibold text-[var(--na-gold-bright)]">whole city</span>.
              </span>
            )}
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
            <h2 className="text-2xl font-bold tracking-tight text-[var(--na-text)]">
              {mode === 'register'
                ? isAr
                  ? 'إنشاء مساحة عمل جديدة'
                  : 'Create New Workspace'
                : isAr
                  ? 'تسجيل الدخول لمساحة العمل'
                  : 'Sign in to Workspace'}
            </h2>
            <p className="mt-1 text-sm text-[var(--na-muted)]">
              {isAr ? 'ما وراء إدارة الأعمال.. نحو الذكاء التنفيذي.' : 'Beyond Business. Into Intelligence.'}
            </p>
          </div>
          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
            onClick={fillDemoCredentials}
            className="shrink-0 rounded-xl border border-[var(--na-border)] bg-[#E2B055]/15 px-3 py-1.5 text-[11px] font-semibold text-[var(--na-gold-bright)] transition hover:bg-[#E2B055]/25"
          >
            {isAr ? 'تعبئة تجريبية' : 'Fill Demo'}
          </motion.button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface)] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              mode === 'login'
                ? 'bg-[#E2B055] text-[#050A14] shadow-sm'
                : 'text-[var(--na-muted)] hover:text-[var(--na-text)]'
            }`}
          >
            {isAr ? 'تسجيل الدخول' : 'Sign In'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              mode === 'register'
                ? 'bg-[#E2B055] text-[#050A14] shadow-sm'
                : 'text-[var(--na-muted)] hover:text-[var(--na-text)]'
            }`}
          >
            {isAr ? 'إنشاء حساب' : 'Create Account'}
          </button>
        </div>

        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4 }}
              role="alert"
              className="mt-4 break-words [overflow-wrap:anywhere] rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-500"
            >
              {error}
            </motion.div>
          )}
        </AnimatePresence>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          {mode === 'register' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="register-first-name" className="block text-xs font-semibold tracking-wider text-[var(--na-muted)] uppercase">
                    {isAr ? 'الاسم الأول' : 'First Name'}
                  </label>
                  <input
                    id="register-first-name"
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder={isAr ? 'أحمد' : 'Ahmed'}
                    className="na-input mt-1.5 w-full rounded-xl px-3.5 py-3 text-sm placeholder-slate-400"
                  />
                </div>
                <div>
                  <label htmlFor="register-last-name" className="block text-xs font-semibold tracking-wider text-[var(--na-muted)] uppercase">
                    {isAr ? 'اسم العائلة' : 'Last Name'}
                  </label>
                  <input
                    id="register-last-name"
                    type="text"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder={isAr ? 'الدمراني' : 'Ali'}
                    className="na-input mt-1.5 w-full rounded-xl px-3.5 py-3 text-sm placeholder-slate-400"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="register-org" className="block text-xs font-semibold tracking-wider text-[var(--na-muted)] uppercase">
                  {isAr ? 'اسم الشركة / النشاط' : 'Organization / Business Name'}
                </label>
                <input
                  id="register-org"
                  type="text"
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder={isAr ? 'مثال: شركة النور للتجارة' : 'e.g. Noor Retail Group'}
                  className="na-input mt-1.5 w-full rounded-xl px-3.5 py-3 text-sm placeholder-slate-400"
                />
              </div>
            </>
          )}
          <div>
            <label htmlFor="login-email" className="block text-xs font-semibold tracking-wider text-[var(--na-muted)] uppercase">
              {isAr ? 'البريد الإلكتروني للعمل' : 'Work Email'}
            </label>
            <div className="relative mt-1.5">
              <Mail
                className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--na-gold)]"
                aria-hidden="true"
              />
              <input
                id="login-email"
                type="email"
                dir="ltr"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="na-input w-full rounded-xl py-3 ps-10 pe-3.5 text-start text-sm placeholder-slate-400"
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold tracking-wider text-[var(--na-muted)] uppercase">
              {isAr ? 'كلمة المرور' : 'Password'}
            </label>
            <div className="relative mt-1.5">
              <Lock
                className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--na-gold)]"
                aria-hidden="true"
              />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                dir="ltr"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="na-input w-full rounded-xl py-3 ps-10 pe-10 text-start text-sm placeholder-slate-400"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[var(--na-muted)] transition hover:text-[var(--na-gold)]"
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
                <span>{isAr ? 'جاري التحقق...' : 'Authenticating...'}</span>
              </>
            ) : (
              <>
                <span>
                  {mode === 'register'
                    ? isAr
                      ? 'إنشاء مساحة العمل'
                      : 'Create Workspace'
                    : isAr
                      ? 'دخول مساحة العمل'
                      : 'Enter Workspace'}
                </span>
                <ArrowRight className={`h-4 w-4 ${isAr ? 'rotate-180' : ''}`} aria-hidden="true" />
              </>
            )}
          </motion.button>
        </form>

        <div className="mt-6 flex items-center justify-center gap-2 border-t border-[var(--na-border)] pt-4 text-xs text-[var(--na-muted)]">
          <ShieldCheck className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
          <span>{isAr ? 'عزل بيانات PostgreSQL RLS • مصادقة Scrypt' : 'PostgreSQL RLS • Scrypt Auth • Tenant Isolated'}</span>
        </div>
      </motion.section>
    </div>
  );
}
