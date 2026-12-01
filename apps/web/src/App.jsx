import React, { useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { BarChart3, FolderLock, Layers, LogOut, Sparkles } from 'lucide-react';
import { AiAssistantPanel } from './components/AiAssistantPanel.jsx';
import { AnalyticsDashboard } from './components/AnalyticsDashboard.jsx';
import { BrandLogo } from './components/BrandLogo.jsx';
import { DataVaultPanel } from './components/DataVaultPanel.jsx';
import { LoginView } from './components/LoginView.jsx';
import { api } from './lib/api.js';

const TABS = [
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'vault', label: 'Data Vault', icon: FolderLock },
  { id: 'ai', label: 'AI Assistant', icon: Sparkles }
];

export default function App() {
  const [session, setSession] = useState(null);
  const [workspaceId, setWorkspaceId] = useState('');
  const [activeTab, setActiveTab] = useState('analytics');

  function handleAuthenticated({ token, user, orgId, workspaces }) {
    setSession({ token, user, orgId, workspaces });
    setWorkspaceId(workspaces?.[0]?.id || '');
    setActiveTab('analytics');
  }

  async function handleLogout() {
    if (session?.token) {
      await api.logout(session.token).catch(() => {});
    }
    setSession(null);
    setWorkspaceId('');
  }

  const tenantCtx = useMemo(() => {
    if (!session || !workspaceId) return null;
    return {
      token: session.token,
      orgId: session.orgId,
      workspaceId
    };
  }, [session, workspaceId]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="na-luxury-canvas flex min-h-screen flex-col text-[#F8F4EA]">
        <a
          href="#main-content"
          className="skip-link visually-hidden rounded bg-[#E2B055] px-3 py-2 text-sm font-semibold text-[#050A14]"
        >
          Skip to main content
        </a>

        <header className="border-b border-[#E2B055]/15 bg-[#060C1A]/85 px-6 py-3.5 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
            <BrandLogo size={38} subtitle="Data Intelligence OS" />

            {session && (
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 rounded-xl border border-[#E2B055]/25 bg-[#040812]/80 px-2.5 py-1">
                  <Layers className="h-3.5 w-3.5 text-[#E2B055]" aria-hidden="true" />
                  <label
                    htmlFor="workspace-switcher"
                    className="text-[11px] font-semibold tracking-wider text-[#E2B055] uppercase"
                  >
                    Workspace
                  </label>
                  <select
                    id="workspace-switcher"
                    value={workspaceId}
                    onChange={(e) => setWorkspaceId(e.target.value)}
                    className="min-h-[30px] bg-transparent pr-2 text-sm font-medium text-[#F8F4EA] focus:outline-none"
                  >
                    {(session.workspaces || []).map((ws) => (
                      <option key={ws.id} value={ws.id} className="bg-[#081020] text-[#F8F4EA]">
                        {ws.name}
                      </option>
                    ))}
                  </select>
                </div>

                <span className="hidden text-xs text-slate-400 sm:inline">{session.user?.email}</span>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#0E182D] px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-[#E2B055]/50 hover:text-[#FAEAAC]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>

          {session && (
            <nav aria-label="Primary" className="mx-auto mt-3.5 flex max-w-6xl gap-2">
              {TABS.map((tab) => {
                const active = activeTab === tab.id;
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl px-4 py-1.5 text-sm font-semibold transition ${
                      active
                        ? 'na-btn-gold'
                        : 'text-slate-300 hover:bg-[#0E182D] hover:text-[#FAEAAC]'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          )}
        </header>

        <main id="main-content" className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-8">
          {!session ? (
            <LoginView onAuthenticated={handleAuthenticated} />
          ) : !tenantCtx ? (
            <div className="na-glass-card mx-auto w-full max-w-lg rounded-2xl p-8 text-center text-sm text-slate-300">
              <h1 className="text-lg font-semibold text-[#F8F4EA]">No Workspaces Available</h1>
              <p className="mt-1 text-slate-400">
                Your account is not assigned to any workspace in this organization yet.
              </p>
            </div>
          ) : (
            <div className="w-full self-start space-y-6">
              <h1 className="visually-hidden">NORTHACTIVE Workspace Console</h1>
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${workspaceId}-${activeTab}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                >
                  {activeTab === 'analytics' && <AnalyticsDashboard ctx={tenantCtx} />}
                  {activeTab === 'vault' && <DataVaultPanel ctx={tenantCtx} />}
                  {activeTab === 'ai' && <AiAssistantPanel ctx={tenantCtx} />}
                </motion.div>
              </AnimatePresence>
            </div>
          )}
        </main>

        <footer className="border-t border-[#E2B055]/10 bg-[#040812]/90 px-6 py-4 text-center text-xs tracking-[0.18em] text-slate-500 uppercase">
          NORTHACTIVE • Beyond Business. Into Intelligence.
        </footer>
      </div>
    </MotionConfig>
  );
}
