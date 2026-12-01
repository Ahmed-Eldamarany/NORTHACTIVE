import React, { useMemo, useState } from 'react';
import { AiAssistantPanel } from './components/AiAssistantPanel.jsx';
import { AnalyticsDashboard } from './components/AnalyticsDashboard.jsx';
import { BrandLogo } from './components/BrandLogo.jsx';
import { DataVaultPanel } from './components/DataVaultPanel.jsx';
import { LoginView } from './components/LoginView.jsx';
import { api } from './lib/api.js';

const TABS = [
  { id: 'analytics', label: 'Analytics' },
  { id: 'vault', label: 'Data Vault' },
  { id: 'ai', label: 'AI Assistant' }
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
    <div className="na-arch-grid flex min-h-screen flex-col bg-[#050A14] text-[#F8F4EA]">
      <a href="#main-content" className="skip-link visually-hidden rounded bg-[#E2B055] px-3 py-2 text-sm font-semibold text-[#050A14]">
        Skip to main content
      </a>

      <header className="border-b border-[#E2B055]/15 bg-[#080F1E]/90 px-6 py-3.5 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
          <BrandLogo size={36} subtitle="Data Intelligence OS" />

          {session && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="workspace-switcher" className="text-xs font-medium tracking-wider text-[#E2B055] uppercase">
                  Workspace
                </label>
                <select
                  id="workspace-switcher"
                  value={workspaceId}
                  onChange={(e) => setWorkspaceId(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-[#E2B055]/25 bg-[#050A14] px-2.5 py-1 text-sm text-[#F8F4EA]"
                >
                  {(session.workspaces || []).map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name}
                    </option>
                  ))}
                </select>
              </div>

              <span className="text-xs text-slate-400">{session.user?.email}</span>

              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[34px] rounded-lg border border-slate-700 bg-[#0F192D] px-3 py-1 text-xs font-medium text-slate-200 hover:border-[#E2B055]/50 hover:text-[#F8F4EA]"
              >
                Sign out
              </button>
            </div>
          )}
        </div>

        {session && (
          <nav aria-label="Primary" className="mx-auto mt-3 flex max-w-6xl gap-2">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[36px] rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                    active
                      ? 'bg-gradient-to-r from-[#E6BD6A] to-[#C99133] text-[#050A14] shadow-md shadow-[#E2B055]/15'
                      : 'text-slate-300 hover:bg-[#0F192D] hover:text-[#F8F4EA]'
                  }`}
                >
                  {tab.label}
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
          <div className="mx-auto w-full max-w-lg rounded-xl border border-[#E2B055]/20 bg-[#0A1222] p-6 text-center text-sm text-slate-300">
            <h1 className="text-lg font-semibold text-[#F8F4EA]">No Workspaces Available</h1>
            <p className="mt-1 text-slate-400">
              Your account is not assigned to any workspace in this organization yet.
            </p>
          </div>
        ) : (
          <div className="w-full self-start space-y-6">
            <h1 className="visually-hidden">NORTHACTIVE Workspace Console</h1>
            {activeTab === 'analytics' && <AnalyticsDashboard ctx={tenantCtx} />}
            {activeTab === 'vault' && <DataVaultPanel ctx={tenantCtx} />}
            {activeTab === 'ai' && <AiAssistantPanel ctx={tenantCtx} />}
          </div>
        )}
      </main>

      <footer className="border-t border-[#E2B055]/10 bg-[#050A14] px-6 py-4 text-center text-xs tracking-wider text-slate-500">
        NORTHACTIVE • Beyond Business. Into Intelligence.
      </footer>
    </div>
  );
}
