import React, { useMemo, useState } from 'react';
import { AiAssistantPanel } from './components/AiAssistantPanel.jsx';
import { AnalyticsDashboard } from './components/AnalyticsDashboard.jsx';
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
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <a href="#main-content" className="skip-link visually-hidden rounded bg-sky-600 px-3 py-2 text-sm text-white">
        Skip to main content
      </a>

      <header className="border-b border-slate-800 bg-slate-900/70 px-6 py-3.5 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-600 font-bold text-white shadow-lg shadow-sky-900/30">
              NA
            </div>
            <div>
              <span className="font-semibold tracking-tight text-white">NORTHACTIVE</span>
              <span className="ml-2 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-xs text-slate-400">
                Data Intelligence OS
              </span>
            </div>
          </div>

          {session && (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label htmlFor="workspace-switcher" className="text-xs font-medium text-slate-400">
                  Workspace
                </label>
                <select
                  id="workspace-switcher"
                  value={workspaceId}
                  onChange={(e) => setWorkspaceId(e.target.value)}
                  className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-sm text-white"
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
                className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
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
                  className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
                    active
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        )}
      </header>

      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        {!session ? (
          <LoginView onAuthenticated={handleAuthenticated} />
        ) : !tenantCtx ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-300">
            <h1 className="text-lg font-semibold text-white">No Workspaces Available</h1>
            <p className="mt-1 text-slate-400">
              Your account is not assigned to any workspace in this organization yet.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <h1 className="visually-hidden">NORTHACTIVE Workspace Console</h1>
            {activeTab === 'analytics' && <AnalyticsDashboard ctx={tenantCtx} />}
            {activeTab === 'vault' && <DataVaultPanel ctx={tenantCtx} />}
            {activeTab === 'ai' && <AiAssistantPanel ctx={tenantCtx} />}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-900 bg-slate-950 px-6 py-4 text-center text-xs text-slate-600">
        NORTHACTIVE • Beyond Business. Into Intelligence.
      </footer>
    </div>
  );
}
