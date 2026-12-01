import React, { useState } from 'react';
import { api } from '../lib/api.js';
import { BrandLogo } from './BrandLogo.jsx';

export function LoginView({ onAuthenticated }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgId, setOrgId] = useState('');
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

  return (
    <div className="grid w-full items-center gap-10 lg:grid-cols-12">
      {/* Left: Brand Direction Showcase */}
      <div className="relative overflow-hidden rounded-2xl border border-[#E2B055]/20 bg-gradient-to-br from-[#0A1326] via-[#070E1C] to-[#050A14] p-8 sm:p-10 lg:col-span-7">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium tracking-[0.22em] text-[#E2B055] uppercase">
            01 / NORTHACTIVE PLATFORM
          </span>
          <span className="h-6 w-px bg-[#E2B055]/60" aria-hidden="true" />
        </div>

        <div className="mt-8">
          <BrandLogo size={46} showWordmark={false} />
          <h1 className="mt-5 text-3xl font-extrabold tracking-[0.06em] sm:text-5xl">
            <span className="text-[#F8F4EA]">NORTH</span>
            <span className="bg-gradient-to-r from-[#F6D992] via-[#E2B055] to-[#C99133] bg-clip-text text-transparent">
              ACTIVE
            </span>
          </h1>
          <p className="mt-3 max-w-lg text-base text-slate-300">
            A Unified Business Operations &amp; AI Platform for Every Business
          </p>
          <div className="mt-4 h-0.5 w-14 bg-gradient-to-r from-[#F6D992] to-[#B88228]" />
        </div>

        {/* Golden Growth Trajectory & Architectural Skyline Motif */}
        <div className="mt-10">
          <svg
            viewBox="0 0 560 120"
            fill="none"
            aria-hidden="true"
            className="w-full opacity-90"
          >
            <defs>
              <linearGradient id="naHorizon" x1="0" y1="108" x2="560" y2="108" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#E2B055" stopOpacity="0.05" />
                <stop offset="50%" stopColor="#F6D992" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#E2B055" stopOpacity="0.1" />
              </linearGradient>
              <linearGradient id="naArc" x1="40" y1="95" x2="510" y2="18" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#E2B055" stopOpacity="0.15" />
                <stop offset="65%" stopColor="#F6D992" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#E2B055" stopOpacity="0.4" />
              </linearGradient>
            </defs>
            {/* Growth curve */}
            <path d="M35 92 Q 260 72 510 18" stroke="url(#naArc)" strokeWidth="1.5" />
            <circle cx="155" cy="79" r="2.5" fill="#F6D992" />
            <circle cx="290" cy="60" r="3" fill="#F6D992" />
            <circle cx="420" cy="36" r="3.5" fill="#F6D992" />
            {/* Minimalist buildings from small shop to enterprise tower */}
            <rect x="34" y="88" width="22" height="18" rx="1" stroke="#E2B055" strokeOpacity="0.5" fill="#0B1324" />
            <rect x="86" y="82" width="26" height="24" rx="1" stroke="#E2B055" strokeOpacity="0.55" fill="#0B1324" />
            <rect x="148" y="74" width="28" height="32" rx="1" stroke="#E2B055" strokeOpacity="0.6" fill="#0B1324" />
            <path d="M210 106V74L226 66V74L242 66V106Z" stroke="#E2B055" strokeOpacity="0.65" fill="#0B1324" />
            <rect x="285" y="58" width="32" height="48" rx="1" stroke="#E2B055" strokeOpacity="0.7" fill="#0B1324" />
            <rect x="345" y="46" width="36" height="60" rx="1" stroke="#E2B055" strokeOpacity="0.75" fill="#0B1324" />
            <rect x="410" y="32" width="38" height="74" rx="1" stroke="#E2B055" strokeOpacity="0.8" fill="#0B1324" />
            <path d="M475 106V22L494 12L513 22V106Z" stroke="#F6D992" strokeOpacity="0.9" fill="#0D172B" />
            {/* Horizon glow */}
            <line x1="10" y1="106" x2="550" y2="106" stroke="url(#naHorizon)" strokeWidth="1.5" />
          </svg>
          <p className="mt-3 text-center text-[11px] tracking-[0.26em] text-slate-400 uppercase">
            From a single location to a <span className="text-[#E2B055]">whole city</span>.
          </p>
        </div>
      </div>

      {/* Right: Executive Sign-in Card */}
      <div className="rounded-2xl border border-[#E2B055]/25 bg-[#0A1222]/90 p-7 shadow-2xl shadow-black/60 backdrop-blur lg:col-span-5">
        <h2 className="text-xl font-semibold text-[#F8F4EA]">Sign in to Workspace</h2>
        <p className="mt-1 text-sm text-slate-400">
          Beyond Business. Into Intelligence.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-org-id" className="block text-xs font-medium tracking-wider text-slate-300 uppercase">
              Organization ID
            </label>
            <input
              id="login-org-id"
              type="text"
              required
              value={orgId}
              onChange={(e) => setOrgId(e.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              className="mt-1.5 w-full rounded-lg border border-slate-700/80 bg-[#050A14] px-3.5 py-2.5 text-sm text-[#F8F4EA] placeholder-slate-500 focus:border-[#E2B055]"
            />
          </div>

          <div>
            <label htmlFor="login-email" className="block text-xs font-medium tracking-wider text-slate-300 uppercase">
              Work Email
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="mt-1.5 w-full rounded-lg border border-slate-700/80 bg-[#050A14] px-3.5 py-2.5 text-sm text-[#F8F4EA] placeholder-slate-500 focus:border-[#E2B055]"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-medium tracking-wider text-slate-300 uppercase">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-700/80 bg-[#050A14] px-3.5 py-2.5 text-sm text-[#F8F4EA] focus:border-[#E2B055]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 min-h-[42px] w-full rounded-lg bg-gradient-to-r from-[#E6BD6A] via-[#D8A348] to-[#C28A2E] px-4 py-2.5 text-sm font-bold tracking-wide text-[#050A14] shadow-lg shadow-[#E2B055]/15 transition hover:brightness-110 disabled:opacity-50"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
