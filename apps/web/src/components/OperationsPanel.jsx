import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Building2, Layers, Loader2, MapPin, Plus } from 'lucide-react';
import { api } from '../lib/api.js';

export function OperationsPanel({ ctx, lang = 'en', onWorkspaceCreated }) {
  const isAr = lang === 'ar';
  const [branches, setBranches] = useState([]);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [city, setCity] = useState('');
  const [wsName, setWsName] = useState('');
  const [wsSlug, setWsSlug] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadBranches = useCallback(async () => {
    try {
      const data = await api.listBranches(ctx);
      setBranches(data || []);
    } catch (err) {
      setError(err.message || 'Failed to load branches');
    }
  }, [ctx]);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  async function handleCreateBranch(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setNotice('');
    try {
      await api.createBranch(ctx, {
        name: name.trim(),
        code: code.trim(),
        city: city.trim() || undefined,
        linkToWorkspace: true
      });
      setName('');
      setCode('');
      setCity('');
      setNotice(isAr ? 'تمت إضافة الفرع وربطه بمساحة العمل بنجاح.' : 'Branch created and linked to workspace.');
      await loadBranches();
    } catch (err) {
      setError(err.message || 'Could not create branch');
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleStatus(branch) {
    const nextStatus = branch.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setError('');
    try {
      await api.updateBranch(ctx, branch.id, { status: nextStatus });
      await loadBranches();
    } catch (err) {
      setError(err.message || 'Could not update branch');
    }
  }

  async function handleCreateWorkspace(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const ws = await api.createWorkspace(ctx, {
        name: wsName.trim(),
        slug: wsSlug.trim().toLowerCase()
      });
      setWsName('');
      setWsSlug('');
      setNotice(isAr ? `تم إنشاء مساحة العمل "${ws.name}"` : `Workspace "${ws.name}" created.`);
      if (onWorkspaceCreated) onWorkspaceCreated(ws);
    } catch (err) {
      setError(err.message || 'Could not create workspace');
    }
  }

  return (
    <section aria-labelledby="ops-heading" className="space-y-6">
      <div>
        <h2 id="ops-heading" className="text-xl font-bold text-[var(--na-text)]">
          {isAr ? 'إدارة الفروع ومساحات العمل' : 'Multi-Branch & Workspace Operations'}
        </h2>
        <p className="text-sm text-[var(--na-muted)]">
          {isAr
            ? 'تحكم في الفروع ومراكز التشغيل المرتبطة بمساحة العمل الحالية.'
            : 'Manage operational branches and workspaces isolated by PostgreSQL RLS.'}
        </p>
      </div>

      {notice && (
        <div role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-500">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-500">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Create Branch Form */}
        <form onSubmit={handleCreateBranch} className="na-glass-card space-y-4 rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--na-text)]">
              {isAr ? 'إضافة فرع جديد' : 'Add Operational Branch'}
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isAr ? 'اسم الفرع' : 'Branch Name'}
              aria-label="Branch name"
              className="na-input rounded-xl px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="RUH-01"
              aria-label="Branch code"
              className="na-input rounded-xl px-3 py-2 text-sm uppercase"
            />
          </div>
          <div className="flex gap-3">
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder={isAr ? 'المدينة (اختياري)' : 'City (optional)'}
              aria-label="Branch city"
              className="na-input flex-1 rounded-xl px-3 py-2 text-sm"
            />
            <motion.button
              type="submit"
              disabled={loading}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
              className="na-btn-gold inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              <span>{isAr ? 'إضافة فرع' : 'Add Branch'}</span>
            </motion.button>
          </div>
        </form>

        {/* Create Workspace Form */}
        <form onSubmit={handleCreateWorkspace} className="na-glass-card space-y-4 rounded-2xl p-5">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[var(--na-gold)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--na-text)]">
              {isAr ? 'إنشاء مساحة عمل جديدة' : 'Create Workspace'}
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              placeholder={isAr ? 'اسم مساحة العمل' : 'Workspace Name'}
              aria-label="Workspace name"
              className="na-input rounded-xl px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              value={wsSlug}
              onChange={(e) => setWsSlug(e.target.value)}
              placeholder="jeddah-ops"
              aria-label="Workspace slug"
              className="na-input rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <motion.button
            type="submit"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            className="na-btn-gold inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold"
          >
            <Plus className="h-4 w-4" />
            <span>{isAr ? 'إنشاء مساحة العمل' : 'Create Workspace'}</span>
          </motion.button>
        </form>
      </div>

      {/* Branches Grid */}
      <div className="na-glass-card rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-[var(--na-text)]">
          {isAr ? `الفروع (${branches.length})` : `Organization Branches (${branches.length})`}
        </h3>
        {branches.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--na-muted)]">
            {isAr ? 'لا توجد فروع مسجلة بعد.' : 'No branches registered yet.'}
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {branches.map((br) => (
              <div
                key={br.id}
                className="flex flex-col justify-between rounded-xl border border-[var(--na-border)] bg-[var(--na-surface-subtle)] p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--na-text)]">{br.name}</span>
                    <span className="rounded bg-[#E2B055]/15 px-2 py-0.5 text-[11px] font-bold text-[var(--na-gold)]">
                      {br.code}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs text-[var(--na-muted)]">
                    <MapPin className="h-3.5 w-3.5 text-[var(--na-gold)]" aria-hidden="true" />
                    <span>{br.city || (isAr ? 'غير محدد' : 'No city')}</span>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[var(--na-border-subtle)] pt-3 text-xs">
                  <span
                    className={
                      br.status === 'ACTIVE' ? 'font-semibold text-emerald-500' : 'text-[var(--na-muted)]'
                    }
                  >
                    {br.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(br)}
                    className="rounded-lg border border-[var(--na-border)] px-2.5 py-1 font-medium text-[var(--na-text)] transition hover:border-[var(--na-gold)]"
                  >
                    {br.status === 'ACTIVE' ? (isAr ? 'تعطيل' : 'Deactivate') : isAr ? 'تفعيل' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
