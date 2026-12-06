import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { BarChart3, Building2, CreditCard, FolderLock, Globe, Layers, LogOut, ShieldCheck, ShoppingBag, Sparkles, Webhook } from 'lucide-react';
import { AiAssistantPanel } from './components/AiAssistantPanel.jsx';
import { AnalyticsDashboard } from './components/AnalyticsDashboard.jsx';
import { BillingPanel } from './components/BillingPanel.jsx';
import { BrandLogo } from './components/BrandLogo.jsx';
import { CommercePanel } from './components/CommercePanel.jsx';
import { ConnectPanel } from './components/ConnectPanel.jsx';
import { DataVaultPanel } from './components/DataVaultPanel.jsx';
import { LoginView } from './components/LoginView.jsx';
import { OperationsPanel } from './components/OperationsPanel.jsx';
import { TeamAuditPanel } from './components/TeamAuditPanel.jsx';
import { ThemeToggle } from './components/ThemeToggle.jsx';
import { api } from './lib/api.js';

const TABS = [
  { id: 'analytics', labelEn: 'Analytics', labelAr: 'التحليلات', icon: BarChart3 },
  { id: 'vault', labelEn: 'Data Vault', labelAr: 'خزنة البيانات', icon: FolderLock },
  { id: 'operations', labelEn: 'Operations', labelAr: 'الفروع والتشغيل', icon: Building2 },
  { id: 'commerce', labelEn: 'Commerce', labelAr: 'المبيعات والمخزون', icon: ShoppingBag },
  { id: 'connect', labelEn: 'Connect', labelAr: 'الربط والتكامل', icon: Webhook },
  { id: 'ai', labelEn: 'AI Assistant', labelAr: 'المساعد الذكي', icon: Sparkles },
  { id: 'team', labelEn: 'Team & Audit', labelAr: 'الفريق والتدقيق', icon: ShieldCheck },
  { id: 'billing', labelEn: 'Billing', labelAr: 'الباقات والدفع', icon: CreditCard }
];

const FOOTER_SIGNATURES = [
  'Created By Ahmed Eldamarany',
  'Web Developer',
  'Full Stack Developer'
];

export default function App() {
  const [session, setSession] = useState(null);
  const [workspaceId, setWorkspaceId] = useState('');
  const [activeTab, setActiveTab] = useState('analytics');
  const [lang, setLang] = useState('en');
  const [sigIndex, setSigIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setSigIndex((prev) => (prev + 1) % FOOTER_SIGNATURES.length);
    }, 2800);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  function handleAuthenticated({ token, user, orgId, workspaces }) {
    setSession({ token, user, orgId, workspaces });
    setWorkspaceId(workspaces?.[0]?.id || '');
    setActiveTab('analytics');
  }

  function handleWorkspaceCreated(ws) {
    setSession((prev) =>
      prev ? { ...prev, workspaces: [...(prev.workspaces || []), ws] } : prev
    );
    setWorkspaceId(ws.id);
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

  const isAr = lang === 'ar';

  return (
    <MotionConfig reducedMotion="user">
      <div className="na-luxury-canvas flex min-h-screen flex-col text-[var(--na-text)]">
        <a
          href="#main-content"
          className="skip-link visually-hidden rounded bg-[#E2B055] px-3 py-2 text-sm font-semibold text-[#050A14]"
        >
          Skip to main content
        </a>

        <header
          className="border-b border-[var(--na-border)] px-6 py-3.5 backdrop-blur-md"
          style={{ backgroundColor: 'var(--na-header-bg)' }}
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
            <BrandLogo
              size={38}
              subtitle={isAr ? 'نظام التشغيل وذكاء البيانات' : 'Data Intelligence OS'}
            />

            <div className="flex flex-wrap items-center gap-3">
              {session && (
                <>
                  <div className="flex items-center gap-2 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] px-2.5 py-1">
                    <Layers className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
                    <label
                      htmlFor="workspace-switcher"
                      className="text-[11px] font-semibold tracking-wider text-[var(--na-gold)] uppercase"
                    >
                      {isAr ? 'مساحة العمل' : 'Workspace'}
                    </label>
                    <select
                      id="workspace-switcher"
                      value={workspaceId}
                      onChange={(e) => setWorkspaceId(e.target.value)}
                      className="min-h-[30px] bg-transparent pr-2 text-sm font-medium text-[var(--na-text)] focus:outline-none"
                    >
                      {(session.workspaces || []).map((ws) => (
                        <option
                          key={ws.id}
                          value={ws.id}
                          className="bg-[var(--na-surface)] text-[var(--na-text)]"
                        >
                          {ws.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <span className="hidden text-xs text-[var(--na-muted)] sm:inline">{session.user?.email}</span>
                </>
              )}

              <button
                type="button"
                onClick={() => setLang((l) => (l === 'en' ? 'ar' : 'en'))}
                aria-label="Toggle language and RTL"
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-elevated)] px-3 py-1 text-xs font-semibold text-[var(--na-text)] transition hover:border-[var(--na-gold)]"
              >
                <Globe className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
                <span>{isAr ? 'EN' : 'عربي'}</span>
              </button>

              <ThemeToggle lang={lang} />

              {session && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--na-border-subtle)] bg-[var(--na-surface-elevated)] px-3 py-1 text-xs font-medium text-[var(--na-text)] transition hover:border-[var(--na-gold)]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isAr ? 'خروج' : 'Sign out'}</span>
                </button>
              )}
            </div>
          </div>

          {session && (
            <nav aria-label="Primary" className="mx-auto mt-3.5 flex max-w-6xl flex-wrap gap-2">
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
                        : 'text-[var(--na-muted)] hover:bg-[var(--na-surface-elevated)] hover:text-[var(--na-text)]'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{isAr ? tab.labelAr : tab.labelEn}</span>
                  </button>
                );
              })}
            </nav>
          )}
        </header>

        <main
          id="main-content"
          className={`mx-auto flex w-full max-w-6xl flex-1 items-center px-6 ${
            !session ? 'py-2' : 'py-6'
          }`}
        >
          {!session ? (
            <LoginView onAuthenticated={handleAuthenticated} lang={lang} />
          ) : !tenantCtx ? (
            <div className="na-glass-card mx-auto w-full max-w-lg rounded-2xl p-8 text-center text-sm text-[var(--na-muted)]">
              <h1 className="text-lg font-semibold text-[var(--na-text)]">
                {isAr ? 'لا توجد مساحات عمل متاحة' : 'No Workspaces Available'}
              </h1>
              <p className="mt-1">
                {isAr
                  ? 'حسابك غير مرتبط بأي مساحة عمل في هذه المنظمة بعد.'
                  : 'Your account is not assigned to any workspace in this organization yet.'}
              </p>
            </div>
          ) : (
            <div className="w-full self-start space-y-6">
              <h1 className="visually-hidden">NORTHACTIVE Workspace Console</h1>
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${workspaceId}-${activeTab}-${lang}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                >
                  {activeTab === 'analytics' && <AnalyticsDashboard ctx={tenantCtx} lang={lang} />}
                  {activeTab === 'vault' && <DataVaultPanel ctx={tenantCtx} lang={lang} />}
                  {activeTab === 'operations' && (
                    <OperationsPanel
                      ctx={tenantCtx}
                      lang={lang}
                      onWorkspaceCreated={handleWorkspaceCreated}
                    />
                  )}
                  {activeTab === 'commerce' && <CommercePanel ctx={tenantCtx} lang={lang} />}
                  {activeTab === 'connect' && <ConnectPanel tenantCtx={tenantCtx} lang={lang} />}
                  {activeTab === 'ai' && <AiAssistantPanel ctx={tenantCtx} lang={lang} />}
                  {activeTab === 'team' && <TeamAuditPanel ctx={tenantCtx} lang={lang} />}
                  {activeTab === 'billing' && <BillingPanel ctx={tenantCtx} lang={lang} />}
                </motion.div>
              </AnimatePresence>
            </div>
          )}
        </main>

        <footer className="flex flex-wrap items-center justify-center gap-2 border-t border-[var(--na-border)] bg-[var(--na-bg)] px-6 py-2.5 text-center text-xs tracking-[0.14em] text-[var(--na-muted)] uppercase">
          <span>
            {isAr
              ? 'NORTHACTIVE • ما وراء إدارة الأعمال.. نحو الذكاء التنفيذي'
              : 'NORTHACTIVE • Beyond Business. Into Intelligence.'}
          </span>
          <span className="opacity-40">|</span>
          <a
            href="https://github.com/Ahmed-Eldamarany"
            target="_blank"
            rel="noreferrer"
            dir="ltr"
            className="inline-flex min-w-[235px] items-center justify-center font-semibold text-[var(--na-gold)] transition hover:underline"
          >
            <AnimatePresence mode="wait">
              <motion.span
                key={FOOTER_SIGNATURES[sigIndex]}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.35, ease: 'easeInOut' }}
              >
                {FOOTER_SIGNATURES[sigIndex]}
              </motion.span>
            </AnimatePresence>
          </a>
        </footer>
      </div>
    </MotionConfig>
  );
}
